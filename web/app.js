'use strict';
/* PC Remote viewer — zero-build, works from Vercel static hosting or the agent itself. */

const $ = (id) => document.getElementById(id);
const loginEl = $('login'), viewerEl = $('viewer');
const screenEl = $('screen'), overlayEl = $('overlay');

let ws = null;
let connected = false;
let pingTimer = null;
let lastPingTs = 0;

// Remember last agent URL + key (local only — never sent anywhere except your agent)
$('agentUrl').value = localStorage.getItem('pcr_agent') || '';
$('keyInput').value = localStorage.getItem('pcr_key') || '';
$('relayMode').checked = localStorage.getItem('pcr_relay') === '1';

function toWsUrl(raw) {
  raw = (raw || '').trim();
  if (!raw) return `ws://${location.hostname || 'localhost'}:3000`;
  if (/^wss?:\/\//i.test(raw)) return raw.replace(/\/$/, '');
  // Bare host or https URL (tunnel) -> wss
  const clean = raw.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  const isLocal = /^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(clean);
  return `${isLocal ? 'ws' : 'wss'}://${clean}`;
}

function showLogin(msg) {
  viewerEl.classList.add('hidden');
  loginEl.classList.remove('hidden');
  if (msg) $('loginError').textContent = msg;
}

function showViewer() {
  loginEl.classList.add('hidden');
  viewerEl.classList.remove('hidden');
  $('statusDot').className = 'dot on';
  overlayEl.textContent = 'Waiting for first frame…';
  overlayEl.classList.remove('hidden');
}

$('connectBtn').addEventListener('click', connect);
$('keyInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') connect(); });

function connect() {
  const agentRaw = $('agentUrl').value;
  const key = $('keyInput').value.trim();
  if (!key) { $('loginError').textContent = 'Please enter your access key.'; return; }
  localStorage.setItem('pcr_agent', agentRaw);
  localStorage.setItem('pcr_key', key);
  $('loginError').textContent = '';

  const url = toWsUrl(agentRaw);
  overlayEl.textContent = `Connecting to ${url}…`;
  try { ws = new WebSocket(url); } catch (e) { showLogin('Invalid agent address.'); return; }

  ws.onopen = () => {
    ws.send(JSON.stringify({ type: 'auth', key }));
  };

  ws.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch (_) { return; }
    switch (msg.type) {
      case 'hello_ok':
        overlayEl.textContent = msg.agentOnline ? 'Connected to relay — waiting for agent…' : 'Relay connected — waiting for your PC agent to come online…';
        overlayEl.classList.remove('hidden');
        break;
      case 'agent_online':
        overlayEl.textContent = 'Your PC is online — waiting for first frame…';
        break;
      case 'agent_offline':
        overlayEl.textContent = 'Your PC went offline. Waiting for it to reconnect…';
        overlayEl.classList.remove('hidden');
        break;
      case 'auth_ok':
        connected = true;
        showViewer();
        $('modeBadge').textContent = msg.mode === 'demo' ? 'DEMO SCREEN' : 'LIVE SCREEN';
        $('fpsRange').value = msg.fps || 3;
        $('fpsVal').textContent = msg.fps || 3;
        startPing();
        break;
      case 'auth_fail':
        ws.close();
        showLogin('Invalid access key. Check the key printed by the agent.');
        break;
      case 'frame':
        screenEl.src = msg.data;
        overlayEl.classList.add('hidden');
        break;
      case 'pong':
        $('latency').textContent = `${Date.now() - lastPingTs} ms`;
        break;
      case 'control':
        $('controlState').textContent = msg.you ? 'You have control' : (msg.error || 'Watching (someone else has control)');
        break;
      case 'error':
        $('controlState').textContent = msg.error;
        break;
    }
  };

  ws.onerror = () => { /* handled in onclose */ };
  ws.onclose = () => {
    connected = false;
    clearInterval(pingTimer);
    $('statusDot').className = 'dot';
    if (!loginEl.classList.contains('hidden')) return;
    showLogin('Disconnected from agent.');
  };
}

function startPing() {
  clearInterval(pingTimer);
  pingTimer = setInterval(() => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      lastPingTs = Date.now();
      ws.send(JSON.stringify({ type: 'ping', ts: lastPingTs }));
    }
  }, 2000);
}

function send(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}

// ---- Mouse control: normalized 0..1 coords relative to the displayed image ----
function norm(e) {
  const r = screenEl.getBoundingClientRect();
  // The <img> uses object-fit: contain, so the picture may be letterboxed
  // inside the element box. Map against the *picture*, not the box, or
  // clicks land off-target whenever the aspect ratios differ.
  const nw = screenEl.naturalWidth || r.width;
  const nh = screenEl.naturalHeight || r.height;
  const scale = Math.min(r.width / nw, r.height / nh);
  const w = nw * scale;
  const h = nh * scale;
  const offX = r.left + (r.width - w) / 2;
  const offY = r.top + (r.height - h) / 2;
  return {
    x: Math.min(1, Math.max(0, (e.clientX - offX) / w)),
    y: Math.min(1, Math.max(0, (e.clientY - offY) / h)),
  };
}

let dragging = false;
screenEl.addEventListener('mousedown', (e) => {
  dragging = true;
  const p = norm(e);
  send({ type: 'mouse_click', button: e.button === 2 ? 'right' : 'left', ...p });
  screenEl.focus();
});
window.addEventListener('mouseup', () => { dragging = false; });
screenEl.addEventListener('mousemove', (e) => {
  if (!dragging && e.buttons === 0) return;
  send({ type: 'mouse_move', ...norm(e) });
});
screenEl.addEventListener('wheel', (e) => {
  e.preventDefault();
  send({ type: 'mouse_scroll', deltaX: e.deltaX, deltaY: e.deltaY });
}, { passive: false });
screenEl.addEventListener('contextmenu', (e) => e.preventDefault());
screenEl.tabIndex = 0;

// ---- Keyboard capture ----
screenEl.addEventListener('keydown', (e) => {
  if (!connected) return;
  e.preventDefault();
  send({ type: 'key', code: e.code, down: true });
});
screenEl.addEventListener('keyup', (e) => {
  if (!connected) return;
  send({ type: 'key', code: e.code, down: false });
});

// ---- Controls ----
$('fpsRange').addEventListener('input', (e) => {
  $('fpsVal').textContent = e.target.value;
  send({ type: 'config', fps: parseInt(e.target.value, 10) });
});
$('shotBtn').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = screenEl.src;
  a.download = `pc-remote-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
  a.click();
});
$('fsBtn').addEventListener('click', () => {
  const el = $('stage');
  if (document.fullscreenElement) document.exitFullscreen();
  else el.requestFullscreen?.();
});
$('disconnectBtn').addEventListener('click', () => { ws?.close(); });
