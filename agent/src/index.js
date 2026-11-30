'use strict';
/**
 * PC Remote Agent — runs on the PC you want to control.
 *
 * Serves:
 *   - The web viewer UI (same files deployed to Vercel) at /
 *   - A WebSocket stream: JPEG/PNG screen frames + mouse/keyboard events
 *   - A REST API for AI agents: /api/status, /api/screenshot, /api/mouse/*,
 *     /api/key, /api/type  (all protected by your secret key)
 *
 * Env:
 *   PORT        (default 3000)
 *   HOST        (default 0.0.0.0 — needed for LAN access)
 *   ACCESS_KEY  (single secret) or ACCESS_KEYS (comma list, max 3)
 *   MAX_CLIENTS (default 3)
 *   FPS         (default 3, max 10)
 *   FRAME_MAX_DIM (default 1280 — downscale frames to this max dimension)
 */
const path = require('path');
const http = require('http');
const express = require('express');
const WebSocket = require('ws');
const { validKeys, isValidKey, keyFromRequest, RateLimiter } = require('./auth');
const { ScreenCapture } = require('./screen');
const { InputController } = require('./input');

const PORT = parseInt(process.env.PORT || '3000', 10);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_CLIENTS = parseInt(process.env.MAX_CLIENTS || '3', 10);
const FRAME_MAX_DIM = parseInt(process.env.FRAME_MAX_DIM || '1280', 10);

const screen = new ScreenCapture();
const input = new InputController(screen);
const limiter = new RateLimiter({ maxFails: 10, windowMs: 60_000 });

const startedAt = Date.now();
let fps = Math.min(10, Math.max(1, parseInt(process.env.FPS || '3', 10)));
let controller = null; // ws client holding control lock (one-to-one)

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// ---- auth middleware (REST) ----
function requireKey(req, res, next) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const { allowed } = limiter.check(ip);
  if (!allowed) return res.status(429).json({ error: 'Too many failed attempts. Try again later.' });
  const key = keyFromRequest(req);
  if (!isValidKey(key)) {
    limiter.recordFail(ip);
    return res.status(401).json({ error: 'Invalid or missing access key. Send X-Access-Key header.' });
  }
  limiter.recordSuccess(ip);
  next();
}

// ---- REST API (for AI agents) ----
app.get('/api/health', (_req, res) => res.json({ ok: true, uptimeMs: Date.now() - startedAt }));

app.get('/api/status', requireKey, (_req, res) => {
  res.json({
    ok: true,
    mode: screen.mode,
    inputMode: input.mode,
    screen: { width: screen.width, height: screen.height },
    fps,
    clients: wss.clients.size,
    maxClients: MAX_CLIENTS,
    controllerActive: !!controller,
    uptimeMs: Date.now() - startedAt,
    recentInput: input.log.slice(-10),
  });
});

app.get('/api/screenshot', requireKey, async (_req, res) => {
  try {
    const buf = await screen.capture();
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'no-store');
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/mouse/move', requireKey, async (req, res) => {
  const { x, y, absolute } = req.body || {};
  if (typeof x !== 'number' || typeof y !== 'number') return res.status(400).json({ error: 'x and y (numbers) required' });
  const pos = await input.move(x, y, !!absolute);
  res.json({ ok: true, ...pos });
});

app.post('/api/mouse/click', requireKey, async (req, res) => {
  const { button = 'left', x, y, absolute } = req.body || {};
  await input.click(button, x, y, !!absolute);
  res.json({ ok: true });
});

app.post('/api/mouse/scroll', requireKey, async (req, res) => {
  const { deltaX = 0, deltaY = 0 } = req.body || {};
  await input.scroll(Number(deltaX) || 0, Number(deltaY) || 0);
  res.json({ ok: true });
});

app.post('/api/key', requireKey, async (req, res) => {
  const { code, down = true } = req.body || {};
  if (!code) return res.status(400).json({ error: 'code required (e.g. "KeyA", "Enter")' });
  await input.key(code, !!down);
  res.json({ ok: true });
});

app.post('/api/type', requireKey, async (req, res) => {
  const { text } = req.body || {};
  if (typeof text !== 'string') return res.status(400).json({ error: 'text required' });
  await input.type(text);
  res.json({ ok: true });
});

app.post('/api/config', requireKey, (req, res) => {
  const { fps: f } = req.body || {};
  if (f !== undefined) fps = Math.min(10, Math.max(1, parseInt(f, 10) || fps));
  res.json({ ok: true, fps });
});

// ---- static web UI (same files as Vercel deploy) ----
const WEB_DIR = path.join(__dirname, '..', '..', 'web');
app.use(express.static(WEB_DIR, { index: 'index.html' }));

// ---- HTTP + WebSocket server ----
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

function send(ws, obj) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}

wss.on('connection', (ws, req) => {
  const ip = req.socket.remoteAddress || 'unknown';
  ws.isAlive = true;
  ws.authed = false;
  ws.on('pong', () => { ws.isAlive = true; });

  // Allow key via query string for browser clients: ws://host:3000/?key=...
  const url = new URL(req.url, 'http://localhost');
  const qKey = url.searchParams.get('key');
  if (qKey && isValidKey(qKey)) {
    ws.authed = true;
    onAuthed(ws);
  } else if (wss.clients.size > MAX_CLIENTS) {
    send(ws, { type: 'error', error: `Server full (max ${MAX_CLIENTS} viewers)` });
    ws.close(1013, 'full');
    return;
  }

  ws.on('message', async (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch (_) { return; }

    if (!ws.authed) {
      if (msg.type === 'auth' && isValidKey(msg.key)) {
        const { allowed } = limiter.check(ip);
        if (!allowed) { send(ws, { type: 'auth_fail', error: 'Too many attempts' }); return; }
        ws.authed = true;
        limiter.recordSuccess(ip);
        onAuthed(ws);
      } else {
        limiter.recordFail(ip);
        send(ws, { type: 'auth_fail', error: 'Invalid key' });
      }
      return;
    }

    try {
      switch (msg.type) {
        case 'ping': send(ws, { type: 'pong', ts: msg.ts }); break;
        case 'config':
          if (msg.fps) fps = Math.min(10, Math.max(1, parseInt(msg.fps, 10) || fps));
          send(ws, { type: 'config_ok', fps });
          break;
        case 'mouse_move': await input.move(msg.x, msg.y, !!msg.absolute); break;
        case 'mouse_click': await input.click(msg.button || 'left', msg.x, msg.y, !!msg.absolute); break;
        case 'mouse_scroll': await input.scroll(msg.deltaX || 0, msg.deltaY || 0); break;
        case 'key': await input.key(msg.code, msg.down !== false); break;
        case 'type': await input.type(msg.text || ''); break;
        case 'screenshot': await pushFrame(ws); break;
        case 'take_control':
          if (!controller || controller === ws) { controller = ws; send(ws, { type: 'control', you: true }); }
          else send(ws, { type: 'control', you: false, error: 'Another viewer has control' });
          break;
        case 'release_control':
          if (controller === ws) controller = null;
          send(ws, { type: 'control', you: false });
          break;
      }
    } catch (err) {
      send(ws, { type: 'error', error: err.message });
    }
  });

  ws.on('close', () => {
    if (controller === ws) controller = null;
    input.releaseAll().catch(() => {});
  });
});

function onAuthed(ws) {
  send(ws, {
    type: 'auth_ok',
    screen: { width: screen.width, height: screen.height },
    mode: screen.mode,
    fps,
    maxClients: MAX_CLIENTS,
  });
  pushFrame(ws).catch(() => {});
}

async function pushFrame(ws) {
  try {
    const buf = await screen.capture();
    const small = screen.downscale(buf, FRAME_MAX_DIM);
    send(ws, {
      type: 'frame',
      data: 'data:image/png;base64,' + small.toString('base64'),
      width: screen.width, height: screen.height,
      ts: Date.now(),
    });
  } catch (_) { /* client gone */ }
}

// Keepalive
setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 30_000);

// Dynamic FPS changes need interval reset — simple approach: rebuild timer
let frameTimer = setInterval(frameLoop, Math.round(1000 / fps));
function frameLoop() {
  if (wss.clients.size === 0) return;
  wss.clients.forEach((ws) => { if (ws.authed) pushFrame(ws); });
}
setInterval(() => {
  const want = Math.round(1000 / fps);
  if (frameTimer && want !== frameTimer._ms) {
    clearInterval(frameTimer);
    frameTimer = setInterval(frameLoop, want);
    frameTimer._ms = want;
  }
}, 1000);
frameTimer._ms = Math.round(1000 / fps);

server.listen(PORT, HOST, () => {
  const os = require('os');
  console.log('');
  console.log('  PC Remote Agent running');
  console.log('  ───────────────────────');
  console.log(`  Screen mode : ${screen.mode}  (input: ${input.mode})`);
  console.log(`  Local URL   : http://localhost:${PORT}`);
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const n of nets[name] || []) {
      if (n.family === 'IPv4' && !n.internal) console.log(`  LAN URL     : http://${n.address}:${PORT}`);
    }
  }
  console.log(`  Access key  : ${validKeys.join(' , ')}`);
  console.log('  (Keep this key secret — anyone with it can control this PC)');
  console.log('');
});
