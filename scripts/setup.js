#!/usr/bin/env node
/**
 * One-command setup for PC Remote.
 *
 *   node scripts/setup.js      (or: npm install at the repo root — runs
 *                               automatically as a postinstall step)
 *
 * Installs the agent's dependencies, and hands back a ready-to-use access
 * key. Safe to run repeatedly: it skips work that's already done.
 */
'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..');
const agentDir = path.join(root, 'agent');

const green = (s) => `\x1b[32m${s}\x1b[0m`;
const yellow = (s) => `\x1b[33m${s}\x1b[0m`;
const dim = (s) => `\x1b[2m${s}\x1b[0m`;

function line() {
  console.log('────────────────────────────────────────────');
}

function checkNode() {
  const major = parseInt(process.versions.node.split('.')[0], 10);
  if (major < 18) {
    console.error(`\n${yellow('Node.js is too old')} (found v${process.versions.node}).`);
    console.error('Install Node.js 18 or newer from https://nodejs.org and run this again.\n');
    process.exit(1);
  }
  console.log(`Node.js v${process.versions.node} ${green('ok')}`);
}

function depsInstalled() {
  return (
    fs.existsSync(path.join(agentDir, 'node_modules', 'express')) &&
    fs.existsSync(path.join(agentDir, 'node_modules', 'ws')) &&
    fs.existsSync(path.join(agentDir, 'node_modules', 'pngjs'))
  );
}

function installDeps() {
  if (depsInstalled()) {
    console.log('Agent libraries already installed ' + green('ok'));
    return;
  }
  console.log('Installing agent libraries (about a minute)...');
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const res = spawnSync(npm, ['install', '--no-audit', '--no-fund'], {
    cwd: agentDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) {
    console.error(`\n${yellow('Library install failed.')} Check your internet connection and run this again.\n`);
    process.exit(res.status || 1);
  }
  console.log('Agent libraries installed ' + green('ok'));
}

function ensureKey() {
  // Mirrors agent/src/auth.js: ACCESS_KEY env wins, else .access-key file.
  if (process.env.ACCESS_KEY || process.env.ACCESS_KEYS) {
    return process.env.ACCESS_KEY || process.env.ACCESS_KEYS.split(',')[0];
  }
  // Must match agent/src/auth.js exactly: <repo>/.access-key
  const keyFile = path.join(root, '.access-key');
  const legacyFile = path.join(agentDir, '.access-key');
  let key = null;
  for (const file of [keyFile, legacyFile]) {
    try {
      key = fs.readFileSync(file, 'utf8').trim();
      if (key) break;
    } catch (_) {
      /* try the next location */
    }
  }
  if (!key) {
    key = crypto.randomBytes(18).toString('base64url');
    fs.writeFileSync(keyFile, key + '\n', { mode: 0o600 });
    console.log('Created a private access key ' + green('ok'));
  } else {
    console.log('Using your existing access key ' + green('ok'));
  }
  return key;
}

function main() {
  console.log('');
  line();
  console.log('   PC Remote - setup');
  line();
  console.log('');
  checkNode();
  installDeps();
  const key = ensureKey();
  console.log('');
  line();
  console.log('   ' + green('Everything is ready!'));
  line();
  console.log('');
  console.log('   Start the app:');
  console.log('     Windows        double-click START.bat');
  console.log('     Mac/Linux      ./start.sh');
  console.log('     Any terminal   npm start');
  console.log('');
  console.log('   Then open http://localhost:3000 in your browser.');
  console.log('');
  console.log('   Your access key:');
  console.log('     ' + yellow(key));
  console.log('');
  console.log(dim('   Keep it secret - anyone with it can control this PC.'));
  console.log(dim('   To use it from outside your Wi-Fi, see docs/TUNNEL-GUIDE.md'));
  console.log('');
}

main();
