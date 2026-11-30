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
 *
 * All-black frames: a capture can "succeed" and still return an empty
 * desktop. That happens when the screen is locked, the session is an RDP
 * session that disconnects on lock, the display sleeps, or Windows is on a
 * secure desktop (UAC/login). We keep a handful of candidate capture
 * commands, and if every frame we get is black we switch to the next one.
 * `GET /api/status` reports `screen.blackFrames` and `screen.lastError` so
 * this is diagnosable instead of a mystery.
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

/**
 * Image format helpers.
 *
 * `screenshot-desktop` returns **JPEG** by default on Windows and PNG
 * elsewhere. Reading PNG header offsets unconditionally (as an earlier version
 * did) produced nonsense dimensions like 6291456x4292542531, which then fed
 * the viewer's coordinate mapping and broke mouse targeting. Always sniff the
 * container instead of assuming.
 */
function parsePngSize(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 24) return null;
  const sig = buf.readUInt32BE(0);
  if (sig !== 0x89504e47) return null;
  if (buf.toString('ascii', 12, 16) !== 'IHDR') return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (!width || !height || width > 100000 || height > 100000) return null;
  return { format: 'png', width, height };
}

/** Walk JPEG segments to the first SOFn marker and read its dimensions. */
function parseJpegSize(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return null;
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i < buf.length - 9) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    const isSof = marker >= 0xc0 && marker <= 0xcf &&
      marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      const height = buf.readUInt16BE(i + 5);
      const width = buf.readUInt16BE(i + 7);
      if (!width || !height) return null;
      return { format: 'jpeg', width, height };
    }
    if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}

/** Sniff an image buffer: { format, width, height } or null. */
function imageInfo(buf) {
  return parsePngSize(buf) || parseJpegSize(buf);
}

/**
 * Capture commands to try, in order (screenshot-desktop's `screen` option).
 * `undefined` = let the library pick its default.
 */
const CAPTURE_SCREENS = [undefined, '0', '1', '\\.\\DISPLAY1', '\\.\\DISPLAY2'];

/** Sample the decoded frame: is it (essentially) all one dark colour? */
function looksBlack(pngBuffer) {
  let png;
  try {
    png = PNG.sync.read(pngBuffer, { skipRescale: true });
  } catch (_) {
    return false; // undecodable: let the caller deal with it
  }
  const { data, width, height } = png;
  if (!data || !width || !height) return false;
  // Sample a grid of ~400 points, ignoring the alpha channel.
  const stepX = Math.max(1, Math.floor(width / 20));
  const stepY = Math.max(1, Math.floor(height / 20));
  let dark = 0;
  let total = 0;
  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      const i = (y * width + x) * 4;
      const lum = (data[i] + data[i + 1] + data[i + 2]) / 3;
      if (lum < 8) dark++;
      total++;
    }
  }
  return total > 0 && dark / total > 0.98;
}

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
    this._screenIdx = 0;          // which capture command we're on
    this._blackStreak = 0;        // consecutive all-black frames
    this.blackFrames = 0;         // cumulative, for diagnostics
    this.lastError = null;        // last capture error message
    this.frameCount = 0;          // frames captured
    this.lastFrameTs = 0;         // when the last frame was produced
    this.lastFrameBytes = 0;      // PNG size of the last frame
    this.lastFrameBlack = false;  // was the last frame all-black? (null = unknown)
    this.lastFormat = null;       // 'png' | 'jpeg' | 'unknown'
  }

  /** Human-readable description of what we're capturing with. */
  describeTarget() {
    const target = CAPTURE_SCREENS[this._screenIdx];
    return target === undefined ? 'default display' : `display ${target}`;
  }

  /** Update demo-mode virtual cursor (no-op in real mode). */
  setDemoCursor(x, y) {
    this._demoState.cursor = { x, y };
  }
  setDemoKey(text) {
    this._demoState.lastKey = { text: String(text), at: Date.now() };
  }

  async capture() {
    const out = await this._capture();
    if (Buffer.isBuffer(out)) {
      this.frameCount++;
      this.lastFrameTs = Date.now();
      this.lastFrameBytes = out.length;
    }
    return out;
  }

  async _capture() {
    if (this.mode === 'real') {
      try {
        const target = CAPTURE_SCREENS[this._screenIdx];
        // Always ask for PNG; JPEG is the Windows default and we decode PNG
        // for black-frame detection and downscaling.
        const opts = { format: 'png' };
        if (target !== undefined) opts.screen = target;
        const buf = await screenshotDesktop(opts);
        const info = imageInfo(buf);
        this.lastFormat = info ? info.format : 'unknown';
        if (info) {
          this.width = info.width;
          this.height = info.height;
        } else {
          // Never invent dimensions: keep the last known good size.
          console.warn('[screen] could not read image dimensions; keeping previous size');
        }
        this.lastError = null;
        this._checkBlack(buf);
        return buf;
      } catch (err) {
        this.lastError = err.message;
        console.warn('[screen] capture failed, falling back to demo mode:', err.message);
        this.mode = 'demo';
      }
    }
    this.width = DEMO_W;
    this.height = DEMO_H;
    return renderDemoScreen(this._demoState);
  }

  /**
   * Track all-black frames and try the next capture target when we're clearly
   * grabbing an empty desktop. Deliberately conservative: a black lock screen
   * or full-screen game is legitimate, so we only rotate after several
   * consecutive black frames and only a bounded number of times.
   */
  _checkBlack(buf) {
    // looksBlack decodes PNG; for JPEG it returns false (unknown). Rather than
    // guess, treat non-PNG as "unknown" and let the doctor tool investigate.
    const info = imageInfo(buf);
    if (!info) { this.lastFrameBlack = null; this._blackStreak = 0; return; }
    if (info.format !== 'png') { this.lastFrameBlack = null; return; }
    const black = looksBlack(buf);
    this.lastFrameBlack = black;
    if (!black) {
      this._blackStreak = 0;
      return;
    }
    this._blackStreak++;
    this.blackFrames++;
    if (this._blackStreak === 1) {
      console.warn(
        '[screen] captured an all-black frame. The display may be off, the ' +
        'session locked, or you are on a secure desktop (UAC/login).'
      );
    }
    if (this._blackStreak > 0 && this._blackStreak % 10 === 0 && this._screenIdx < CAPTURE_SCREENS.length - 1) {
      this._screenIdx++;
      console.warn(`[screen] still black — trying capture target: ${this.describeTarget()}`);
      this._blackStreak = 0;
    }
  }

  /** Diagnostics for /api/status. */
  report() {
    return {
      mode: this.mode,
      width: this.width,
      height: this.height,
      captureTarget: this.mode === 'real' ? this.describeTarget() : 'demo',
      format: this.lastFormat || null,
      blackFrames: this.blackFrames,
      lastFrameBlack: this.lastFrameBlack,
      frameCount: this.frameCount,
      lastFrameAgeMs: this.lastFrameTs ? Date.now() - this.lastFrameTs : null,
      lastFrameBytes: this.lastFrameBytes,
      lastError: this.lastError,
    };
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

module.exports = {
  ScreenCapture,
  DEMO_W,
  DEMO_H,
  looksBlack,
  imageInfo,
  parsePngSize,
  parseJpegSize,
  CAPTURE_SCREENS,
};
