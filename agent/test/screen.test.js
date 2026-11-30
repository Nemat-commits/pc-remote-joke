'use strict';
/**
 * Screen capture tests: black-frame detection and the capture fallback chain.
 * The real Windows capture path can't run here, so we test the detector, the
 * reporting shape, and that the demo renderer still produces visible frames.
 */
const test = require('node:test');
const assert = require('node:assert');
const { PNG } = require('pngjs');
const { ScreenCapture, looksBlack, CAPTURE_SCREENS } = require('../src/screen');

function solid(r, g, b) {
  const png = new PNG({ width: 64, height: 64 });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = r; png.data[i + 1] = g; png.data[i + 2] = b; png.data[i + 3] = 255;
  }
  return PNG.sync.write(png);
}

test('looksBlack: pure black is black', () => {
  assert.strictEqual(looksBlack(solid(0, 0, 0)), true);
});

test('looksBlack: ordinary content is not black', () => {
  assert.strictEqual(looksBlack(solid(255, 255, 255)), false);
  assert.strictEqual(looksBlack(solid(56, 110, 180)), false);
  assert.strictEqual(looksBlack(solid(20, 24, 30)), false);
});

test('looksBlack: undecodable input is not reported as black', () => {
  assert.strictEqual(looksBlack(Buffer.from('not a png')), false);
});

test('capture targets are a bounded, ordered list starting with the default', () => {
  assert.strictEqual(CAPTURE_SCREENS[0], undefined);
  assert.ok(CAPTURE_SCREENS.length >= 2);
});

test('report() exposes diagnostics for /api/status', async () => {
  const screen = new ScreenCapture();
  const buf = await screen.capture();
  assert.ok(buf.length > 100, 'capture returns data');
  const r = screen.report();
  assert.ok(['real', 'demo'].includes(r.mode));
  assert.strictEqual(typeof r.width, 'number');
  assert.strictEqual(typeof r.blackFrames, 'number');
  assert.ok('captureTarget' in r);
  assert.ok('lastError' in r);
});

test('demo fallback frames are never all-black (cursor overlay is visible)', async () => {
  process.env.PC_REMOTE_INPUT = process.env.PC_REMOTE_INPUT || '';
  const screen = new ScreenCapture();
  if (screen.mode === 'real') return; // real display available: not our case
  const buf = await screen.capture();
  assert.strictEqual(looksBlack(buf), false);
});
