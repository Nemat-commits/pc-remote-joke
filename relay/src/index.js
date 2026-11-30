'use strict';
/**
 * PC Remote Relay — a tiny public WebSocket bridge.
 *
 * Your PC agent connects OUT to this relay, and viewers connect IN.
 * The relay pairs them into a "room" keyed by a SHA-256 hash of your
 * secret key — so agent + viewer find each other automatically when
 * they present the same key. The relay never stores keys, only hashes,
 * and it does no auth itself: the agent still validates every viewer
 * with the real key (defense in depth).
 *
 * Deploy free on Fly.io / Render / Railway — see docs/RELAY.md.
 * Env: PORT (default 3001)
 */
const http = require('http');
const crypto = require('crypto');
const WebSocket = require('ws');

const PORT = parseInt(process.env.PORT || '3001', 10);
const MAX_VIEWERS = 3;

const rooms = new Map(); // roomHash -> { agent: ws|null, viewers: Map<id, ws> }

function roomHash(key) {
  return crypto.createHash('sha256').update(String(key)).digest('hex');
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
  } else {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('PC Remote Relay OK');
  }
});
const wss = new WebSocket.Server({ server });

wss.on('connection', (ws) => {
  ws.role = null;
  ws.room = null;
  ws.viewerId = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch (_) { return; }

    // --- handshake: first message must be hello ---
    if (!ws.role) {
      if (msg.type !== 'hello' || !msg.key || !['agent', 'viewer'].includes(msg.role)) {
        ws.send(JSON.stringify({ type: 'error', error: 'Expected hello with role and key' }));
        ws.close();
        return;
      }
      const hash = roomHash(msg.key);
      let room = rooms.get(hash);
      if (!room) { room = { agent: null, viewers: new Map() }; rooms.set(hash, room); }

      if (msg.role === 'agent') {
        if (room.agent && room.agent.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'error', error: 'An agent is already connected for this key' }));
          ws.close();
          return;
        }
        room.agent = ws;
        ws.role = 'agent';
        ws.room = hash;
        ws.send(JSON.stringify({ type: 'hello_ok', role: 'agent', viewers: room.viewers.size }));
        room.viewers.forEach((v) => v.send(JSON.stringify({ type: 'agent_online' })));
      } else {
        if (room.viewers.size >= MAX_VIEWERS) {
          ws.send(JSON.stringify({ type: 'error', error: 'Room full (max 3 viewers)' }));
          ws.close();
          return;
        }
        const id = 'v' + crypto.randomBytes(4).toString('hex');
        room.viewers.set(id, ws);
        ws.role = 'viewer';
        ws.room = hash;
        ws.viewerId = id;
        ws.send(JSON.stringify({ type: 'hello_ok', role: 'viewer', id, agentOnline: !!room.agent }));
        if (room.agent && room.agent.readyState === WebSocket.OPEN) {
          room.agent.send(JSON.stringify({ type: 'viewer_joined', id }));
        }
      }
      return;
    }

    const room = rooms.get(ws.room);
    if (!room) return;

    if (ws.role === 'viewer') {
      // viewer -> agent (enveloped so the agent knows who sent it)
      if (room.agent && room.agent.readyState === WebSocket.OPEN) {
        room.agent.send(JSON.stringify({ type: 'relay_msg', from: ws.viewerId, msg }));
      }
    } else {
      // agent -> viewers
      if (msg.type === 'relay_msg' && msg.to) {
        const v = room.viewers.get(msg.to);
        if (v && v.readyState === WebSocket.OPEN) v.send(JSON.stringify(msg.msg));
      } else {
        // broadcast (screen frames etc.) to everyone in the room
        const payload = JSON.stringify(msg);
        room.viewers.forEach((v) => { if (v.readyState === WebSocket.OPEN) v.send(payload); });
      }
    }
  });

  ws.on('close', () => {
    const room = rooms.get(ws.room);
    if (!room) return;
    if (ws.role === 'agent' && room.agent === ws) {
      room.agent = null;
      room.viewers.forEach((v) => v.send(JSON.stringify({ type: 'agent_offline' })));
    }
    if (ws.role === 'viewer') {
      room.viewers.delete(ws.viewerId);
      if (room.agent && room.agent.readyState === WebSocket.OPEN) {
        room.agent.send(JSON.stringify({ type: 'viewer_left', id: ws.viewerId }));
      }
    }
    if (!room.agent && room.viewers.size === 0) rooms.delete(ws.room);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[relay] PC Remote Relay listening on :${PORT}`);
});
