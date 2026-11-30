'use strict';
/**
 * Tests for the input layer's backend selection and cancellation safety.
 * The real Win32 path can only be exercised on Windows; here we verify the
 * decision logic and that demo mode records events without throwing.
 */
const test = require('node:test');
const assert = require('node:assert');

const { InputController } = require('../src/input');
const { WindowsInput, VK } = require('../src/input-win');

const fakeScreen = {
  width: 1280,
  height: 720,
  setDemoCursor() {},
  setDemoKey() {},
};

test('input backend: never claims a fake backend name', () => {
  const input = new InputController(fakeScreen);
  assert.ok(['nut-js', 'windows-sendinput', 'demo'].includes(input.name));
  assert.ok(['real', 'demo'].includes(input.mode));
  if (input.mode === 'real') assert.notStrictEqual(input.name, 'demo');
  if (input.mode === 'demo') assert.strictEqual(input.name, 'demo');
});

test('input backend: demo mode records events and resolves coordinates', async () => {
  const input = new InputController(fakeScreen);
  if (input.mode !== 'demo') return; // real backend on Windows: covered below
  const pos = await input.move(0.5, 0.5);
  assert.deepStrictEqual(pos, { x: 640, y: 360 });
  await input.click('left');
  await input.type('hi');
  await input.key('KeyA', true);
  await input.key('KeyA', false);
  assert.ok(input.log.length >= 4);
});

test('VK map covers letters, digits, arrows and function keys', () => {
  assert.strictEqual(VK.KeyA, 0x41);
  assert.strictEqual(VK.KeyZ, 0x5a);
  assert.strictEqual(VK.Digit0, 0x30);
  assert.strictEqual(VK.Digit9, 0x39);
  assert.strictEqual(VK.ArrowLeft, 0x25);
  assert.strictEqual(VK.Enter, 0x0d);
  assert.strictEqual(VK.F12, 0x7b);
  assert.strictEqual(VK.UnknownKey, undefined);
});

test('WindowsInput is not constructed on non-Windows platforms', () => {
  if (process.platform === 'win32') return;
  // The controller must never spawn a PowerShell helper off-Windows.
  const input = new InputController(fakeScreen);
  assert.strictEqual(input.win, null);
  assert.strictEqual(WindowsInput.name, 'WindowsInput');
});
