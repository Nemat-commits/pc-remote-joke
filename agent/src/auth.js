'use strict';
/**
 * Secret-key auth for the agent.
 *
 * Keys come from (in order):
 *   1. ACCESS_KEYS env (comma-separated, up to 3 users - one key per person)
 *   2. ACCESS_KEY env (single key)
 *   3. Keys in <repo>/.access-keys (one per line, up to 3 - see
 *      `npm run key new`, git-ignored) or a legacy <repo>/.access-key
 *   4. A newly generated key, persisted to <repo>/.access-key
 *
 * Every REST request and WebSocket connection must present a valid key.
 * Comparison is timing-safe. Failed attempts are rate-limited per IP.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Single source of truth for the key file: <repo>/.access-key (git-ignored).
// `scripts/setup.js` writes the same path, so the key it prints always works.
const KEY_FILE = path.join(__dirname, '..', '..', '.access-key');
// Multi-user key list, one key per line (max MAX_KEYS). This is the file
// `npm run key new` appends to, so you can hand each person their own key.
const KEY_LIST_FILE = path.join(__dirname, '..', '..', '.access-keys');
// Older builds wrote agent/.access-key; honour it if it exists so nobody is
// locked out after upgrading, but never create new keys there.
const LEGACY_KEY_FILE = path.join(__dirname, '..', '.access-key');
const MAX_KEYS = 3;
const KEY_FILES = [KEY_FILE, LEGACY_KEY_FILE];

function generateKey() {
  return crypto.randomBytes(18).toString('base64url');
}

/** Read the multi-key file, if present (one key per line, # comments ok). */
function readKeyList() {
  try {
    if (!fs.existsSync(KEY_LIST_FILE)) return [];
    return fs
      .readFileSync(KEY_LIST_FILE, 'utf8')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .slice(0, MAX_KEYS);
  } catch (_) {
    return [];
  }
}

function loadKeys() {
  const envList = (process.env.ACCESS_KEYS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (envList.length) return envList.slice(0, MAX_KEYS);

  if (process.env.ACCESS_KEY && process.env.ACCESS_KEY.trim()) {
    return [process.env.ACCESS_KEY.trim()];
  }

  const list = readKeyList();
  if (list.length) return list;

  for (const file of KEY_FILES) {
    try {
      if (fs.existsSync(file)) {
        const k = fs.readFileSync(file, 'utf8').trim();
        if (k) return [k];
      }
    } catch (_) { /* try the next location */ }
  }

  const k = generateKey();
  try {
    fs.writeFileSync(KEY_FILE, k + '\n', { mode: 0o600 });
  } catch (err) {
    console.warn('[auth] Could not persist generated key:', err.message);
  }
  return [k];
}

const validKeys = loadKeys();

function isValidKey(candidate) {
  if (typeof candidate !== 'string' || !candidate) return false;
  const a = Buffer.from(candidate);
  return validKeys.some((k) => {
    const b = Buffer.from(k);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}

/** Extract a key from an Express request: header, Bearer, or ?key= */
function keyFromRequest(req) {
  const h = req.headers['x-access-key'] || req.headers['x-api-key'];
  if (typeof h === 'string' && h) return h;
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  if (req.query && typeof req.query.key === 'string') return req.query.key;
  return null;
}

/** Simple per-IP failure rate limiter (in-memory). */
class RateLimiter {
  constructor({ maxFails = 10, windowMs = 60_000 } = {}) {
    this.maxFails = maxFails;
    this.windowMs = windowMs;
    this.hits = new Map(); // ip -> {count, resetAt}
  }
  check(ip) {
    const now = Date.now();
    const rec = this.hits.get(ip);
    if (!rec || now > rec.resetAt) {
      this.hits.set(ip, { count: 0, resetAt: now + this.windowMs });
      return { allowed: true, remaining: this.maxFails };
    }
    return { allowed: rec.count < this.maxFails, remaining: Math.max(0, this.maxFails - rec.count) };
  }
  recordFail(ip) {
    const rec = this.hits.get(ip) || { count: 0, resetAt: Date.now() + this.windowMs };
    rec.count += 1;
    this.hits.set(ip, rec);
  }
  recordSuccess(ip) {
    this.hits.delete(ip);
  }
}

module.exports = {
  validKeys,
  isValidKey,
  keyFromRequest,
  RateLimiter,
  generateKey,
  readKeyList,
  KEY_FILE,
  KEY_LIST_FILE,
  LEGACY_KEY_FILE,
  MAX_KEYS,
};
