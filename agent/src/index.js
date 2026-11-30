'use strict';
/**
 * PC Remote Agent — runs on the PC you want to control.
 *
 * Serves:
 *   - The web viewer UI (same files deployed to Vercel) at /
 *   - A local WebSocket stream: screen frames + mouse/keyboard events
 *   - A REST API for AI agents: /api/status, /api/screenshot, /api/mouse/*,
 *     /api/key, /api/type  (all protected by your secret key)
 *   - Optional outbound connection to the public relay server
 *     (RELAY_URL) so viewers can reach you from anywhere — no LAN needed.
 *
 * Env:
 *   PORT        (default 3000)
 *   HOST        (default 0.0.0.0 — needed for LAN access)
 *   ACCESS_KEY  (single secret) or ACCESS_KEYS (comma list, max 3)
 *   RELAY_URL   (e.g. wss://pc-remote-relay.fly.dev — public relay)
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
const { describeSession, sessionWarning, DESKTOP_HINT } = require('./win-session');
const { spec, docsHtml } = require('./openapi');
const { InputController } = require('./input');
const { RelayClient } = require('./relay-client');

const PORT = parseInt(process.env.PORT || '3000', 10);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_CLIENTS = parseInt(process.env.MAX_CLIENTS || '3', 10);
const FRAME_MAX_DIM = parseInt(process.env.FRAME_MAX_DIM || '1280', 10);
const RELAY_URL = (process.env.RELAY_URL || '').trim();

const screen = new ScreenCapture();

// Filled in once at startup; surfaced by /api/status and the banner. On
// Windows this tells us whether capture/input can work at all.
let sessionInfo = { platform: process.platform, interactive: null, station: null, sessionId: null };
const input = new InputController(screen);
const limiter = new RateLimiter({ maxFails: 10, windowMs: 60_000 });

const startedAt = Date.now();
let fps = Math.min(10, Math.max(1, parseInt(process.env.FPS || '3', 10)));
let controller = null; // client object holding control lock (one-to-one)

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

// ---- Self-describing API, so an AI agent needs nothing but the base URL ----
function publicBase(req) {
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

app.get('/openapi.json', (req, res) => {
  res.json(spec(publicBase(req)));
});

// Public (no key): describes the API only — never leaks the access key.
app.get('/api/docs', (req, res) => {
  res.type('html').send(docsHtml(publicBase(req)));
});
app.get('/api', (req, res) => {
  const base = publicBase(req);
  res.json({
    ok: true,
    docs: `${base}/api/docs`,
    openapi: `${base}/openapi.json`,
    auth: 'Send X-Access-Key: <key> (or Authorization: Bearer <key>, or ?key=)',
    endpoints: [
      'GET /api/health',
      'GET /api/status',
      'GET /api/screenshot',
      'POST /api/mouse/move',
      'POST /api/mouse/click',
      'POST /api/mouse/scroll',
      'POST /api/key',
      'POST /api/type',
      'POST /api/config',
    ],
    mcp: 'npm run mcp (stdio) exposes the same actions as MCP tools',
  });
});

app.get('/api/status', requireKey, (_req, res) => {
  res.json({
    ok: true,
    mode: screen.mode,
    inputMode: input.mode,
    inputBackend: input.name,
    screen: screen.report(),
    session: sessionInfo,
    display: {
      hint:
        screen.blackFrames > 5
          ? 'All-black frames are being captured: the display is off, the session is locked, or you are on a secure/UAC desktop. Unlock the PC and keep the monitor awake.'
          : undefined,
    },
    fps,
    clients: wss.clients.size + relayViewers.size,
    maxClients: MAX_CLIENTS,
    controllerActive: !!controller,
    relayConnected: !!relayClient && relayClient.connected,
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

// ---- shared client handling (local WS + relay viewers) ----
// A "client" is { send(obj), authed, id?, ip? }. Both transports use it.
async function handleClientMessage(client, msg) {
  if (!client.authed) {
    if (msg.type === 'auth' && isValidKey(msg.key)) {
      client.authed = true;
      client.send({
        type: 'auth_ok',
        screen: { width: screen.width, height: screen.height },
        mode: screen.mode,
        fps,
        maxClients: MAX_CLIENTS,
      });
      broadcastFrame(client).catch(() => {});
    } else {
      client.send({ type: 'auth_fail', error: 'Invalid key' });
    }
    return;
  }

  try {
    switch (msg.type) {
      case 'ping': client.send({ type: 'pong', ts: msg.ts }); break;
      case 'config':
        if (msg.fps) fps = Math.min(10, Math.max(1, parseInt(msg.fps, 10) || fps));
        client.send({ type: 'config_ok', fps });
        break;
      case 'mouse_move': await input.move(msg.x, msg.y, !!msg.absolute); break;
      case 'mouse_click': await input.click(msg.button || 'left', msg.x, msg.y, !!msg.absolute); break;
      case 'mouse_scroll': await input.scroll(msg.deltaX || 0, msg.deltaY || 0); break;
      case 'key': await input.key(msg.code, msg.down !== false); break;
      case 'type': await input.type(msg.text || ''); break;
      case 'screenshot': broadcastFrame(client).catch(() => {}); break;
      case 'take_control':
        if (!controller || controller === client) { controller = client; client.send({ type: 'control', you: true }); }
        else client.send({ type: 'control', you: false, error: 'Another viewer has control' });
        break;
      case 'release_control':
        if (controller === client) controller = null;
        client.send({ type: 'control', you: false });
        break;
    }
  } catch (err) {
    client.send({ type: 'error', error: err.message });
  }
}

function onClientGone(client) {
  if (controller === client) controller = null;
  input.releaseAll().catch(() => {});
}

// ---- local WebSocket server ----
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

wss.on('connection', (ws, req) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  const client = {
    authed: false,
    send: (obj) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj)); },
  };
  ws._client = client;

  const url = new URL(req.url, 'http://localhost');
  const qKey = url.searchParams.get('key');
  if (qKey && isValidKey(qKey)) {
    client.authed = true;
    client.send({ type: 'auth_ok', screen: { width: screen.width, height: screen.height }, mode: screen.mode, fps, maxClients: MAX_CLIENTS });
    broadcastFrame(client).catch(() => {});
  } else if (wss.clients.size > MAX_CLIENTS) {
    client.send({ type: 'error', error: `Server full (max ${MAX_CLIENTS} viewers)` });
    ws.close(1013, 'full');
    return;
  }

  ws.on('message', async (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch (_) { return; }
    await handleClientMessage(client, msg);
  });
  ws.on('close', () => onClientGone(client));
});

// ---- relay (public server) connection ----
const relayViewers = new Map(); // viewerId -> client
let relayClient = null;

if (RELAY_URL) {
  relayClient = new RelayClient({
    url: RELAY_URL,
    key: validKeys[0],
    onViewerMessage: (viewerId, msg) => {
      let client = relayViewers.get(viewerId);
      if (!client) {
        client = {
          authed: false,
          id: viewerId,
          send: (obj) => relayClient.sendTo(viewerId, obj),
        };
        relayViewers.set(viewerId, client);
      }
      handleClientMessage(client, msg).catch(() => {});
    },
    onViewerLeft: (viewerId) => {
      const client = relayViewers.get(viewerId);
      if (client) { onClientGone(client); relayViewers.delete(viewerId); }
    },
    onStatus: (up) => console.log(up ? '[relay] connected to public relay server' : '[relay] disconnected from relay (will retry)'),
  });
  relayClient.connect();
}

// ---- frame broadcast (capture once, send to local clients + relay) ----
async function broadcastFrame(onlyClient) {
  try {
    const buf = await screen.capture();
    const small = screen.downscale(buf, FRAME_MAX_DIM);
    const frame = {
      type: 'frame',
      data: 'data:image/png;base64,' + small.toString('base64'),
      width: screen.width, height: screen.height,
      ts: Date.now(),
    };
    if (onlyClient) {
      onlyClient.send(frame);
      return;
    }
    wss.clients.forEach((ws) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(frame));
    });
    if (relayClient && relayClient.connected) relayClient.send(frame);
  } catch (_) { /* no clients / capture failed */ }
}

// Frame loop with dynamic FPS
let frameTimer = null;
let frameMs = 0;
function frameLoop() {
  const hasLocal = [...wss.clients].some((ws) => ws.readyState === WebSocket.OPEN);
  const hasRelay = relayClient && relayClient.connected && relayViewers.size > 0;
  if (hasLocal || hasRelay) broadcastFrame();
}
function resetFrameTimer() {
  frameMs = Math.round(1000 / fps);
  if (frameTimer) clearInterval(frameTimer);
  frameTimer = setInterval(frameLoop, frameMs);
}
resetFrameTimer();
setInterval(() => { if (Math.round(1000 / fps) !== frameMs) resetFrameTimer(); }, 1000);

// Keepalive for local sockets
setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 30_000);

describeSession().then((info) => {
  sessionInfo = info;
  if (process.env.PC_REMOTE_DEBUG_SESSION) console.log('[session]', JSON.stringify(info));

server.listen(PORT, HOST, () => {
  const os = require('os');
  console.log('');
  console.log('  PC Remote Agent running');
  console.log('  ───────────────────────');
  console.log(`  Screen mode : ${screen.mode}  (${screen.describeTarget ? screen.describeTarget() : 'n/a'})`);
  console.log(`  Input mode  : ${input.mode}  (${input.name})`);
  if (screen.mode === 'demo') {
    console.log('  [screen] WARNING: no real screen capture. On Windows this usually');
    console.log('           means the capture tool is missing or blocked by antivirus.');
  }
  console.log(`  Local URL   : http://localhost:${PORT}`);
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const n of nets[name] || []) {
      if (n.family === 'IPv4' && !n.internal) console.log(`  LAN URL     : http://${n.address}:${PORT}`);
    }
  }
  if (RELAY_URL) console.log(`  Relay URL   : ${RELAY_URL}  (reachable from anywhere)`);
  const warn = sessionWarning(sessionInfo);
  if (warn) {
    console.log('');
    console.log('  !! WARNING');
    console.log('           ' + warn);
  }
  console.log(`  Access key  : ${validKeys.join(' , ')}`);
  console.log('  (Keep this key secret — anyone with it can control this PC)');
  if (typeof input.ready === 'function') {
    input.ready().then((ok) => {
      if (ok) console.log(`  [input] real mouse/keyboard control active (${input.name})`);
      else console.log('  [input] WARNING: no real input backend — clicks/keyboard only move a demo cursor. See docs/INPUT.md');
    });
  }
  if (sessionWarning(sessionInfo)) {
    console.log('');
    console.log('  [desktop] ' + DESKTOP_HINT);
  }
  console.log('');
});
});
