'use strict';
/**
 * Minimal MCP (Model Context Protocol) server over stdio.
 *
 * Lets any MCP-compatible AI client (Claude Desktop, Cursor, etc.) control
 * this PC with tools: get_status, screenshot, move_mouse, click, scroll,
 * press_key, type_text, wait.
 *
 * Usage:  node src/mcp-server.js
 * Env:    ACCESS_KEY (required) — same key as the agent.
 *
 * NOTE: This is a dependency-free implementation of the MCP JSON-RPC
 * subset (initialize / tools/list / tools/call / ping). It speaks the
 * same protocol the official SDK uses, so standard clients can connect.
 */
const readline = require('readline');
const { isValidKey } = require('./auth');
const { ScreenCapture } = require('./screen');
const { InputController } = require('./input');

const screen = new ScreenCapture();
const input = new InputController(screen);

const TOOLS = [
  { name: 'get_status', description: 'Get screen size, mode and agent status.', inputSchema: { type: 'object', properties: {} } },
  { name: 'screenshot', description: 'Take a screenshot of the PC screen. Returns an image.', inputSchema: { type: 'object', properties: {} } },
  { name: 'move_mouse', description: 'Move mouse to normalized 0..1 coordinates.', inputSchema: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x', 'y'] } },
  { name: 'click', description: 'Click mouse button (left/right/middle), optionally moving first.', inputSchema: { type: 'object', properties: { button: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' } } } },
  { name: 'scroll', description: 'Scroll mouse wheel.', inputSchema: { type: 'object', properties: { deltaX: { type: 'number' }, deltaY: { type: 'number' } } } },
  { name: 'press_key', description: 'Press and release a key by browser code (e.g. Enter, KeyA, Escape).', inputSchema: { type: 'object', properties: { code: { type: 'string' } }, required: ['code'] } },
  { name: 'type_text', description: 'Type text into the focused window.', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
  { name: 'wait', description: 'Wait N milliseconds.', inputSchema: { type: 'object', properties: { ms: { type: 'number' } }, required: ['ms'] } },
];

function resultText(text) {
  return { content: [{ type: 'text', text }] };
}

async function callTool(name, args = {}) {
  switch (name) {
    case 'get_status':
      return resultText(JSON.stringify({
        mode: screen.mode, inputMode: input.mode,
        screen: { width: screen.width, height: screen.height },
      }, null, 2));
    case 'screenshot': {
      const buf = await screen.capture();
      return { content: [{ type: 'image', data: buf.toString('base64'), mimeType: 'image/png' }] };
    }
    case 'move_mouse': {
      const p = await input.move(args.x, args.y);
      return resultText(`Moved to ${p.x},${p.y}`);
    }
    case 'click':
      await input.click(args.button || 'left', args.x, args.y);
      return resultText('Clicked');
    case 'scroll':
      await input.scroll(args.deltaX || 0, args.deltaY || 0);
      return resultText('Scrolled');
    case 'press_key':
      await input.press(args.code);
      return resultText(`Pressed ${args.code}`);
    case 'type_text':
      await input.type(args.text || '');
      return resultText('Typed');
    case 'wait':
      await new Promise((r) => setTimeout(r, Math.min(10000, args.ms || 500)));
      return resultText('Waited');
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on('line', async (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch (_) { return; }
  const { id, method, params } = msg;
  try {
    if (method === 'initialize') {
      send({
        jsonrpc: '2.0', id,
        result: {
          protocolVersion: params?.protocolVersion || '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'pc-remote-agent', version: '1.0.0' },
        },
      });
    } else if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
      // no response
    } else if (method === 'ping') {
      send({ jsonrpc: '2.0', id, result: {} });
    } else if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    } else if (method === 'tools/call') {
      const out = await callTool(params.name, params.arguments || {});
      send({ jsonrpc: '2.0', id, result: out });
    } else if (id !== undefined) {
      send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  } catch (err) {
    if (id !== undefined) send({ jsonrpc: '2.0', id, error: { code: -32603, message: err.message } });
  }
});

// Startup banner goes to stderr so it doesn't corrupt the JSON-RPC stream.
console.error(`[mcp] pc-remote MCP server ready (screen:${screen.mode} input:${input.mode})`);
if (!isValidKey(process.env.ACCESS_KEY || '')) {
  console.error('[mcp] WARNING: ACCESS_KEY env not set or invalid — tools still run locally, but set it to match the agent.');
}
