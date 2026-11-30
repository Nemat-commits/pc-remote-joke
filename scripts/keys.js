#!/usr/bin/env node
/**
 * Manage access keys — one per person, up to 3.
 *
 *   npm run key              list keys and who could be using them
 *   npm run key new [name]   add a key for a person (e.g. "brother")
 *   npm run key remove <n>   delete the Nth key (1-based, as shown)
 *
 * Keys live in <repo>/.access-keys, one per line, git-ignored. Restart the
 * agent after changing them.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { generateKey, KEY_LIST_FILE, MAX_KEYS, readKeyList } = require('../agent/src/auth');

const c = {
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
};

function readRaw() {
  try {
    return fs
      .readFileSync(KEY_LIST_FILE, 'utf8')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
  } catch (_) {
    return null; // file doesn't exist yet
  }
}

function writeRaw(lines) {
  const body = lines.length ? lines.join('\n') + '\n' : '';
  fs.writeFileSync(KEY_LIST_FILE, body, { mode: 0o600 });
}

function list() {
  const keys = readKeyList();
  if (!keys.length) {
    const single = path.join(__dirname, '..', '.access-key');
    if (fs.existsSync(single)) {
      console.log('');
      console.log(`You are using one shared key from ${c.dim('.access-key')}:`);
      console.log(`  1. ${c.yellow(fs.readFileSync(single, 'utf8').trim())}`);
      console.log('');
      console.log(`Give each person their own key instead:`);
      console.log(`  ${c.green('npm run key new alice')}`);
      console.log('');
      return;
    }
    console.log(`No keys yet. Run ${c.green('npm install')} or ${c.green('npm run key new')}.`);
    return;
  }
  console.log('');
  console.log(`${keys.length} of ${MAX_KEYS} key slots used:`);
  keys.forEach((k, i) => console.log(`  ${i + 1}. ${c.yellow(k)}`));
  if (keys.length < MAX_KEYS) {
    console.log('');
    console.log(`Add another: ${c.green('npm run key new <name>')}`);
  } else {
    console.log('');
    console.log(c.dim('All 3 slots used. Remove one with: npm run key remove <n>'));
  }
  console.log('');
  console.log(c.dim('Restart the agent (close START.bat, open it again) after changes.'));
  console.log('');
}

function add(name) {
  const existing = readKeyList();
  const userKeys = path.join(__dirname, '..', '.access-key');
  // Migrate the single shared key into the list the first time you add one,
  // so the person already using it keeps working.
  let keys = existing;
  if (!keys.length && fs.existsSync(userKeys)) {
    keys = [fs.readFileSync(userKeys, 'utf8').trim()].filter(Boolean);
  }
  if (keys.length >= MAX_KEYS) {
    console.error(`\n${c.red('All 3 key slots are in use.')} Remove one first: npm run key remove <n>\n`);
    process.exit(1);
  }
  const key = generateKey();
  keys.push(key);
  writeRaw(keys);

  console.log('');
  console.log(`Created key${name ? ` for ${c.green(name)}` : ''}:`);
  console.log(`  ${c.yellow(key)}`);
  console.log('');
  console.log(`${keys.length} of ${MAX_KEYS} slots used.`);
  console.log('');
  console.log('Send that person:');
  console.log('  1. the link your tunnel prints (e.g. https://....trycloudflare.com)');
  console.log('  2. this key');
  console.log('');
  console.log(c.dim('Restart the agent for the new key to take effect.'));
  console.log('');
}

function remove(n) {
  const idx = parseInt(n, 10) - 1;
  const keys = readKeyList();
  if (!keys.length) {
    console.error(`\nNo keys in ${KEY_LIST_FILE}.\n`);
    process.exit(1);
  }
  if (!Number.isInteger(idx) || idx < 0 || idx >= keys.length) {
    console.error(`\nPick a number from 1 to ${keys.length} (see: npm run key).\n`);
    process.exit(1);
  }
  const [gone] = keys.splice(idx, 1);
  writeRaw(keys);
  console.log('');
  console.log(`Removed key ${idx + 1}: ${c.dim(gone)}`);
  console.log(`${keys.length} of ${MAX_KEYS} slots used.`);
  console.log('');
  console.log(c.dim('Restart the agent so the removal takes effect.'));
  console.log('');
}

const [cmd, arg] = process.argv.slice(2);
switch (cmd) {
  case undefined:
  case 'list':
    list();
    break;
  case 'new':
  case 'add':
    add(arg);
    break;
  case 'remove':
  case 'rm':
    remove(arg);
    break;
  default:
    console.log('Usage:');
    console.log('  npm run key              list keys');
    console.log('  npm run key new <name>   create a key for a person');
    console.log('  npm run key remove <n>   delete the Nth key');
}
