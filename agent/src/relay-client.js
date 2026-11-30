'use strict';
/**
 * Outbound connection from the agent to the public relay server.
 * Lets viewers reach this PC from anywhere (no LAN / tunnel needed).
 * Auto-reconnects with backoff.
 */
const WebSocket = require('ws');

class RelayClient {
  constructor({ url, key, onViewerMessage, onViewerLeft, onStatus }) {
    this.url = url;
    this.key = key;
    this.onViewerMessage = onViewerMessage;
    this.onViewerLeft = onViewerLeft;
    this.onStatus = onStatus;
    this.ws = null;
    this.connected = false;
    this.reconnectMs = 2000;
  }

  connect() {
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'hello', role: 'agent', key: this.key }));
    });
    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch (_) { return; }
      if (msg.type === 'hello_ok') {
        this.connected = true;
        this.reconnectMs = 2000;
        this.onStatus && this.onStatus(true);
      } else if (msg.type === 'relay_msg') {
        this.onViewerMessage(msg.from, msg.msg);
      } else if (msg.type === 'viewer_left') {
        this.onViewerLeft && this.onViewerLeft(msg.id);
      } else if (msg.type === 'error') {
        console.warn('[relay]', msg.error);
      }
    });
    ws.on('close', () => {
      if (this.connected) this.onStatus && this.onStatus(false);
      this.connected = false;
      this.scheduleReconnect();
    });
    ws.on('error', (e) => console.warn('[relay] connection error:', e.message));
  }

  scheduleReconnect() {
    setTimeout(() => this.connect(), this.reconnectMs);
    this.reconnectMs = Math.min(15000, this.reconnectMs * 2);
  }

  send(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
    }
  }

  sendTo(viewerId, obj) {
    this.send({ type: 'relay_msg', to: viewerId, msg: obj });
  }
}

module.exports = { RelayClient };
