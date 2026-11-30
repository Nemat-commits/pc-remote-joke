'use strict';
/**
 * Image container sniffing. Regression tests for the bug where JPEG frames
 * (the Windows default from screenshot-desktop) were parsed as PNG, producing
 * absurd dimensions like 6291456x4292542531.
 */
const test = require('node:test');
const assert = require('node:assert');
const { PNG } = require('pngjs');
const { imageInfo, parsePngSize, parseJpegSize } = require('../src/screen');

function pngOf(width, height) {
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = 30; png.data[i + 1] = 60; png.data[i + 2] = 120; png.data[i + 3] = 255;
  }
  return PNG.sync.write(png);
}

/** Hand-built JPEG: SOI, APP0(JFIF), SOF0 with the given size, EOI. */
function jpegOf(width, height) {
  return Buffer.from([
    0xff, 0xd8,                                     // SOI
    0xff, 0xe0, 0x00, 0x10,                         // APP0, len 16
    0x4a, 0x46, 0x49, 0x46, 0x00,                   // "JFIF\0"
    0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08,                   // SOF0, len 17, precision 8
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
    0xff, 0xd9,                                     // EOI
  ]);
}

test('PNG dimensions are read from IHDR', () => {
  const info = imageInfo(pngOf(1920, 1080));
  assert.deepStrictEqual(info, { format: 'png', width: 1920, height: 1080 });
});

test('JPEG dimensions are read from SOF0 (the Windows default format)', () => {
  const info = imageInfo(jpegOf(1920, 1080));
  assert.deepStrictEqual(info, { format: 'jpeg', width: 1920, height: 1080 });
});

test('JPEG frames are never parsed as PNG (regression)', () => {
  const buf = jpegOf(1920, 1080);
  assert.strictEqual(parsePngSize(buf), null);
  assert.notDeepStrictEqual(parsePngSize(buf), { format: 'png', width: 6291456, height: 4292542531 });
});

test('absurd dimensions are rejected rather than trusted', () => {
  const bogus = Buffer.alloc(64);
  bogus.writeUInt32BE(0x89504e47, 0);      // PNG signature
  bogus.write('IHDR', 12, 'ascii');
  bogus.writeUInt32BE(6291456, 16);
  bogus.writeUInt32BE(4292542531 % 2 ** 32, 20);
  assert.strictEqual(parsePngSize(bogus), null);
});

test('garbage and short buffers return null, not throw', () => {
  assert.strictEqual(imageInfo(Buffer.from('nope')), null);
  assert.strictEqual(imageInfo(Buffer.alloc(0)), null);
  assert.strictEqual(imageInfo(null), null);
  assert.strictEqual(parseJpegSize(Buffer.from([0xff, 0xd8])), null);
});

test('JPEG with a comment segment before SOF is still parsed', () => {
  const base = jpegOf(800, 600);
  const comment = Buffer.from([0xff, 0xfe, 0x00, 0x08, 0x61, 0x62, 0x63, 0x64, 0x65, 0x66]);
  const jpeg = Buffer.concat([base.subarray(0, 2), comment, base.subarray(2)]);
  assert.deepStrictEqual(imageInfo(jpeg), { format: 'jpeg', width: 800, height: 600 });
});

test('sessionWarning flags a non-interactive window station', () => {
  const { sessionWarning, describeSession } = require('../src/win-session');
  assert.match(
    sessionWarning({ platform: 'win32', interactive: false, station: 'Service-0x0-1234$' }),
    /NOT on the interactive desktop/
  );
  assert.strictEqual(sessionWarning({ platform: 'win32', interactive: true, station: 'WinSta0' }), null);
  assert.strictEqual(sessionWarning({ platform: 'win32', interactive: null }), null);
  assert.strictEqual(sessionWarning({ platform: 'linux', interactive: false }), null);
  assert.strictEqual(typeof describeSession, 'function');
});
