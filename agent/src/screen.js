'use strict';
/**
 * Screen capture.
 *
 * Real mode: uses `screenshot-desktop` (optional native dep) to grab the
 * actual desktop. If that package is missing or fails (e.g. headless CI /
 * sandbox with no display), we fall back to a synthetic "demo desktop"
 * rendered with pure-JS pngjs so the whole pipeline still works end-to-end.
 *
 * The demo desktop draws windows, a clock-ish pattern, and — importantly —
 * a virtual cursor that moves in response to input events, so you can see
 * remote control working even without a real display.
 */
const { PNG } = require('pngjs');

let screenshotDesktop = null;
try {
  // eslint-disable-next-line global-require
  screenshotDesktop = require('screenshot-desktop');
} catch (_) {
  screenshotDesktop = null;
}

const DEMO_W = 1280;
const DEMO_H = 720;

function setPx(png, x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height) return;
  const i = (y * png.width + x) * 4;
  png.data[i] = r; png.data[i + 1] = g; png.data[i + 2] = b; png.data[i + 3] = a;
}

function fillRect(png, x0, y0, w, h, r, g, b) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) setPx(png, x, y, r, g, b);
}

function drawCursor(png, cx, cy) {
  // Simple arrow cursor (white with black outline)
  const pts = [
    [0, 0], [0, 18], [5, 13], [8, 20], [11, 18], [8, 11], [14, 11],
  ];
  for (const [dx, dy] of pts) {
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) setPx(png, cx + dx + x, cy + dy + y, 10, 10, 10);
  }
  for (const [dx, dy] of pts) {
    setPx(png, cx + dx + 1, cy + dy + 1, 255, 255, 255);
    setPx(png, cx + dx + 2, cy + dy + 1, 255, 255, 255);
    setPx(png, cx + dx + 1, cy + dy + 2, 255, 255, 255);
  }
}

function renderDemoScreen(state) {
  const png = new PNG({ width: DEMO_W, height: DEMO_H });
  // Wallpaper gradient
  for (let y = 0; y < DEMO_H; y++) {
    const t = y / DEMO_H;
    for (let x = 0; x < DEMO_W; x++) {
      setPx(png, x, y, Math.round(30 + 40 * t), Math.round(60 + 30 * (1 - t)), Math.round(120 - 40 * t));
    }
  }
  // Fake windows
  fillRect(png, 80, 60, 520, 340, 24, 24, 32);
  fillRect(png, 80, 60, 520, 30, 52, 52, 68);
  fillRect(png, 96, 110, 488, 270, 240, 240, 245);
  fillRect(png, 700, 180, 460, 300, 24, 24, 32);
  fillRect(png, 700, 180, 460, 30, 52, 52, 68);
  fillRect(png, 716, 230, 428, 230, 235, 245, 255);
  // Taskbar
  fillRect(png, 0, DEMO_H - 48, DEMO_W, 48, 18, 18, 24);
  fillRect(png, 12, DEMO_H - 38, 28, 28, 90, 160, 255);
  // "DEMO MODE" badge blocks (no font engine — use a high-contrast stripe)
  fillRect(png, DEMO_W - 260, 14, 246, 34, 220, 60, 60);
  // Virtual cursor + last-key flash
  drawCursor(png, Math.round(state.cursor.x * DEMO_W), Math.round(state.cursor.y * DEMO_H));
  if (state.lastKey && Date.now() - state.lastKey.at < 1200) {
    fillRect(png, 20, DEMO_H - 110, 300, 44, 10, 10, 14);
    // encode key length as blocks so you can see *something* changed
    const n = Math.min(24, state.lastKey.text.length);
    for (let i = 0; i < n; i++) fillRect(png, 30 + i * 11, DEMO_H - 96, 8, 16, 120, 220, 255);
  }
  return PNG.sync.write(png);
}

class ScreenCapture {
  constructor() {
    this.mode = screenshotDesktop ? 'real' : 'demo';
    this.width = DEMO_W;
    this.height = DEMO_H;
    this._demoState = { cursor: { x: 0.5, y: 0.5 }, lastKey: null };
  }

  /** Update demo-mode virtual cursor (no-op in real mode). */
  setDemoCursor(x, y) {
    this._demoState.cursor = { x, y };
  }
  setDemoKey(text) {
    this._demoState.lastKey = { text: String(text), at: Date.now() };
  }

  async capture() {
    if (this.mode === 'real') {
      try {
        const buf = await screenshotDesktop();
        // screenshot-desktop returns PNG; parse size cheaply from IHDR
        if (buf && buf.length > 24 && buf.readUInt32BE(16)) {
          this.width = buf.readUInt32BE(16);
          this.height = buf.readUInt32BE(20);
        }
        return buf;
      } catch (err) {
        console.warn('[screen] screenshot-desktop failed, falling back to demo mode:', err.message);
        this.mode = 'demo';
      }
    }
    this.width = DEMO_W;
    this.height = DEMO_H;
    return renderDemoScreen(this._demoState);
  }

  /** Nearest-neighbour downscale of a PNG buffer to max dimension. */
  downscale(pngBuffer, maxDim) {
    let png;
    try { png = PNG.sync.read(pngBuffer); } catch (_) { return pngBuffer; }
    const scale = Math.min(1, maxDim / Math.max(png.width, png.height));
    if (scale >= 1) return pngBuffer;
    const w = Math.max(2, Math.round(png.width * scale));
    const h = Math.max(2, Math.round(png.height * scale));
    const out = new PNG({ width: w, height: h });
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const sx = Math.min(png.width - 1, Math.floor(x / scale));
        const sy = Math.min(png.height - 1, Math.floor(y / scale));
        const si = (sy * png.width + sx) * 4;
        const di = (y * w + x) * 4;
        out.data[di] = png.data[si]; out.data[di + 1] = png.data[si + 1];
        out.data[di + 2] = png.data[si + 2]; out.data[di + 3] = png.data[si + 3];
      }
    }
    return PNG.sync.write(out);
  }
}

module.exports = { ScreenCapture, DEMO_W, DEMO_H };
