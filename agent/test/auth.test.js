'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isValidKey, validKeys, RateLimiter } = require('../src/auth');

test('generated key validates', () => {
  assert.ok(validKeys.length >= 1);
  assert.ok(isValidKey(validKeys[0]));
});

test('wrong key rejected', () => {
  assert.equal(isValidKey('definitely-wrong'), false);
  assert.equal(isValidKey(''), false);
  assert.equal(isValidKey(null), false);
  assert.equal(isValidKey(undefined), false);
});

test('rate limiter blocks after max fails', () => {
  const rl = new RateLimiter({ maxFails: 3, windowMs: 60_000 });
  assert.equal(rl.check('1.2.3.4').allowed, true);
  rl.recordFail('1.2.3.4'); rl.recordFail('1.2.3.4'); rl.recordFail('1.2.3.4');
  assert.equal(rl.check('1.2.3.4').allowed, false);
  rl.recordSuccess('1.2.3.4');
  assert.equal(rl.check('1.2.3.4').allowed, true);
});
