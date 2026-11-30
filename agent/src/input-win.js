'use strict';
/**
 * Windows input backend — no native modules, no build tools.
 *
 * Spawns one long-lived PowerShell helper (`win-input.ps1`) and pipes JSON
 * commands to it. The helper calls Win32 `SendInput` / `SetCursorPos` via
 * Add-Type P/Invoke, so real mouse/keyboard control works on any stock
 * Windows install (Windows PowerShell 5.1 or PowerShell 7).
 *
 * Used as a fallback when `@nut-tree/nut-js` is missing, which on Windows is
 * the normal case (nut.js needs a compile toolchain on install).
 */
const { spawn } = require('child_process');
const path = require('path');

/** Browser KeyboardEvent.code -> Windows virtual-key code. */
const VK = {
  Backspace: 0x08, Tab: 0x09, Enter: 0x0d, ShiftLeft: 0x10, ShiftRight: 0x10,
  ControlLeft: 0x11, ControlRight: 0x11, AltLeft: 0x12, AltRight: 0x12,
  Pause: 0x13, CapsLock: 0x14, Escape: 0x1b, Space: 0x20,
  PageUp: 0x21, PageDown: 0x22, End: 0x23, Home: 0x24,
  ArrowLeft: 0x25, ArrowUp: 0x26, ArrowRight: 0x27, ArrowDown: 0x28,
  PrintScreen: 0x2c, Insert: 0x2d, Delete: 0x2e,
  MetaLeft: 0x5b, MetaRight: 0x5c, ContextMenu: 0x5d,
  Num0: 0x60, Num1: 0x61, Num2: 0x62, Num3: 0x63, Num4: 0x64,
  Num5: 0x65, Num6: 0x66, Num7: 0x67, Num8: 0x68, Num9: 0x69,
  NumpadMultiply: 0x6a, NumpadAdd: 0x6b, NumpadSubtract: 0x6d,
  NumpadDecimal: 0x6e, NumpadDivide: 0x6f,
  Semicolon: 0xba, Equal: 0xbb, Comma: 0xbc, Minus: 0xbd,
  Period: 0xbe, Slash: 0xbf, Backquote: 0xc0,
  BracketLeft: 0xdb, Backslash: 0xdc, BracketRight: 0xdd, Quote: 0xde,
};
for (let i = 0; i < 26; i++) VK[`Key${String.fromCharCode(65 + i)}`] = 0x41 + i;
for (let d = 0; d <= 9; d++) VK[`Digit${d}`] = 0x30 + d;
for (let f = 1; f <= 24; f++) VK[`F${f}`] = 0x6f + f;

class WindowsInput {
  constructor() {
    this.mode = 'real';
    this.name = 'windows-sendinput';
    this._proc = null;
    this._buf = '';
    this._waiters = [];
    this._ready = false;
    this._dead = false;
    this._pressed = new Set();
    this._spawn();
  }

  _spawn() {
    const script = path.join(__dirname, 'win-input.ps1');
    const exe = process.env.PC_REMOTE_PS || 'powershell.exe';
    const args = [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', script,
    ];
    const proc = spawn(exe, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this._proc = proc;

    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => {
      this._buf += chunk;
      let idx;
      while ((idx = this._buf.indexOf('\n')) >= 0) {
        const line = this._buf.slice(0, idx).replace(/\r$/, '');
        this._buf = this._buf.slice(idx + 1);
        if (!line) continue;
        if (line === 'ready') { this._ready = true; continue; }
        const w = this._waiters.shift();
        if (w) w(line.startsWith('err') ? new Error(line.slice(4)) : null);
      }
    });
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (d) => {
      const msg = String(d).trim();
      if (msg) console.warn(`[input] powershell: ${msg.slice(0, 300)}`);
    });
    proc.on('exit', () => {
      this._ready = false;
      this._dead = true;
      const waiters = this._waiters;
      this._waiters = [];
      for (const w of waiters) w(new Error('input helper exited'));
    });
  }

  _send(cmd) {
    if (this._dead || !this._proc || !this._proc.stdin.writable) {
      return Promise.reject(new Error('input helper not running'));
    }
    return new Promise((resolve, reject) => {
      this._waiters.push((err) => (err ? reject(err) : resolve()));
      this._proc.stdin.write(JSON.stringify(cmd) + '\n');
    });
  }

  async move(x, y, absolute = false) {
    const { w, h } = this._size();
    const px = absolute ? Math.round(x) : Math.round(x * w);
    const py = absolute ? Math.round(y) : Math.round(y * h);
    await this._send({ op: 'move', x: px, y: py });
    return { x: px, y: py };
  }

  async click(button = 'left', x, y, absolute = false) {
    const cmd = { op: 'click', button };
    if (x !== undefined && y !== undefined) {
      const { w, h } = this._size();
      cmd.x = absolute ? Math.round(x) : Math.round(x * w);
      cmd.y = absolute ? Math.round(y) : Math.round(y * h);
    }
    await this._send(cmd);
  }

  async scroll(deltaX = 0, deltaY = 0) {
    if (deltaY) await this._send({ op: 'scroll', delta: -Math.round(deltaY) * 3, horizontal: false });
    if (deltaX) await this._send({ op: 'scroll', delta: Math.round(deltaX) * 3, horizontal: true });
  }

  async key(code, down = true) {
    const vk = VK[code];
    if (!vk) return;
    await this._send({ op: down ? 'keydown' : 'keyup', vk });
    if (down) this._pressed.add(code);
    else this._pressed.delete(code);
  }

  async press(code) {
    await this.key(code, true);
    await this.key(code, false);
  }

  async type(text) {
    const s = String(text || '');
    if (s) await this._send({ op: 'type', text: s });
  }

  async releaseAll() {
    for (const code of this._pressed) {
      await this.key(code, false).catch(() => {});
    }
    this._pressed.clear();
  }

  close() {
    this._dead = true;
    try { this._proc && this._proc.stdin.end(); } catch (_) {}
    try { this._proc && this._proc.kill(); } catch (_) {}
  }

  _size() {
    const s = this._screenSize || { w: 1920, h: 1080 };
    return s;
  }

  setScreenSize(w, h) {
    if (w > 0 && h > 0) this._screenSize = { w, h };
  }

  /** Resolves true once the PowerShell helper has finished Add-Type. */
  ready(timeoutMs = 8000) {
    if (this._ready) return Promise.resolve(true);
    return new Promise((resolve) => {
      const started = Date.now();
      const tick = setInterval(() => {
        if (this._ready) { clearInterval(tick); resolve(true); }
        else if (this._dead || Date.now() - started > timeoutMs) { clearInterval(tick); resolve(false); }
      }, 100);
    });
  }
}

module.exports = { WindowsInput, VK };
