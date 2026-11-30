'use strict';
/**
 * Mouse + keyboard injection.
 *
 * Backend priority:
 *   1. `@nut-tree/nut-js`  — cross-platform native module, if it installed.
 *   2. Windows PowerShell helper (`input-win.js`) — Win32 SendInput through
 *      P/Invoke. No compiler, no native module. This is what most Windows
 *      users end up with, since nut.js needs a build toolchain.
 *   3. Demo mode — no OS control at all: input is logged and mirrored into
 *      the synthetic demo screen (headless sandboxes, CI).
 *
 * `mode` is 'real' for backends 1–2 and 'demo' for 3. `/api/status` and the
 * startup banner report it, so it is always obvious whether input is live.
 *
 * Coordinates: the wire protocol uses normalized 0..1 (relative to the screen)
 * so it works across resolutions. `absolute: true` switches to pixels.
 */
let nut = null;
try {
  // eslint-disable-next-line global-require
  nut = require('@nut-tree/nut-js');
} catch (_) {
  nut = null;
}

const { WindowsInput } = require('./input-win');

// Map browser KeyboardEvent.code -> nut.js Key name
const CODE_TO_KEY = {};
for (let i = 0; i < 26; i++) {
  const c = String.fromCharCode(65 + i);
  CODE_TO_KEY[`Key${c}`] = c;
}
for (let d = 0; d <= 9; d++) CODE_TO_KEY[`Digit${d}`] = `Num${d}`;
Object.assign(CODE_TO_KEY, {
  Space: 'Space', Enter: 'Enter', Escape: 'Escape', Backspace: 'Backspace',
  Tab: 'Tab', Delete: 'Delete', Insert: 'Insert',
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
  Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
  CapsLock: 'CapsLock', ShiftLeft: 'LeftShift', ShiftRight: 'RightShift',
  ControlLeft: 'LeftControl', ControlRight: 'RightControl',
  AltLeft: 'LeftAlt', AltRight: 'RightAlt',
  MetaLeft: 'LeftMeta', MetaRight: 'RightMeta',
  Minus: 'Minus', Equal: 'Equal', BracketLeft: 'LeftBracket', BracketRight: 'RightBracket',
  Backslash: 'Backslash', Semicolon: 'Semicolon', Quote: 'Apostrophe',
  Comma: 'Comma', Period: 'Period', Slash: 'Slash', Backquote: 'Backquote',
});
for (let f = 1; f <= 12; f++) CODE_TO_KEY[`F${f}`] = `F${f}`;

/** Try to construct the Windows fallback; null when unavailable. */
function makeWindowsBackend(screen) {
  if (process.platform !== 'win32') return null;
  if (process.env.PC_REMOTE_INPUT === 'demo') return null;
  if (process.env.PC_REMOTE_INPUT === 'powershell' || !nut) {
    try {
      const be = new WindowsInput();
      be.setScreenSize(screen.width, screen.height);
      return be;
    } catch (err) {
      console.warn('[input] Windows helper unavailable:', err.message);
      return null;
    }
  }
  return null;
}

class InputController {
  constructor(screen) {
    this.screen = screen;
    this._pressed = new Set();
    this.log = []; // recent events (for /api/status debugging)
    this.win = makeWindowsBackend(screen);

    if (nut && !process.env.PC_REMOTE_INPUT) {
      this.backend = 'nut';
      this.mode = 'real';
      this.name = 'nut-js';
    } else if (this.win) {
      this.backend = 'windows';
      this.mode = 'real';
      this.name = 'windows-sendinput';
    } else {
      this.backend = 'demo';
      this.mode = 'demo';
      this.name = 'demo';
    }
  }

  /** True once a real backend is confirmed working (Windows helper boots async). */
  async ready() {
    if (this.backend !== 'windows') return this.mode === 'real';
    const ok = await this.win.ready();
    if (!ok) {
      this.backend = 'demo';
      this.mode = 'demo';
      this.name = 'demo';
      console.warn('[input] Windows input helper failed to start; falling back to demo input');
    }
    return ok;
  }

  _record(ev) {
    this.log.push({ ...ev, at: Date.now() });
    if (this.log.length > 50) this.log.shift();
  }

  async _size() {
    if (this.backend === 'nut' && nut) {
      try {
        const s = await nut.screen.size();
        return { w: s.width, h: s.height };
      } catch (_) { /* fall through */ }
    }
    return { w: this.screen.width, h: this.screen.height };
  }

  async move(x, y, absolute = false) {
    const { w, h } = await this._size();
    const px = absolute ? Math.round(x) : Math.round(x * w);
    const py = absolute ? Math.round(y) : Math.round(y * h);
    this._record({ type: 'mouse_move', x: px, y: py });
    if (this.backend === 'nut' && nut) {
      await nut.mouse.setPosition({ x: px, y: py });
    } else if (this.backend === 'windows') {
      if (this.win._screenSize === undefined) this.win.setScreenSize(w, h);
      await this.win.move(px, py, true);
    } else {
      this.screen.setDemoCursor(px / w, py / h);
    }
    return { x: px, y: py };
  }

  async click(button = 'left', x, y, absolute = false) {
    if (x !== undefined && y !== undefined) await this.move(x, y, absolute);
    this._record({ type: 'mouse_click', button });
    if (this.backend === 'nut' && nut) {
      const btn = { left: nut.Button.LEFT, right: nut.Button.RIGHT, middle: nut.Button.MIDDLE }[button] || nut.Button.LEFT;
      if (btn === nut.Button.LEFT) await nut.mouse.leftClick();
      else await nut.mouse.click(btn);
    } else if (this.backend === 'windows') {
      await this.win.click(button);
    } else {
      this.screen.setDemoKey(`click:${button}`);
    }
  }

  async scroll(deltaX = 0, deltaY = 0) {
    this._record({ type: 'mouse_scroll', deltaX, deltaY });
    if (this.backend === 'nut' && nut) {
      const dir = deltaY < 0 ? nut.MouseButtonDirection.UP : nut.MouseButtonDirection.DOWN;
      await nut.mouse.scroll(dir, Math.max(1, Math.round(Math.abs(deltaY) / 10)));
    } else if (this.backend === 'windows') {
      await this.win.scroll(deltaX, deltaY);
    } else {
      this.screen.setDemoKey(`scroll:${deltaY}`);
    }
  }

  async key(code, down = true) {
    this._record({ type: 'key', code, down });
    if (this.backend === 'nut' && nut) {
      const keyName = CODE_TO_KEY[code];
      if (keyName && nut.Key[keyName]) {
        const k = nut.Key[keyName];
        if (down) { await nut.keyboard.down(k); this._pressed.add(code); }
        else { await nut.keyboard.up(k); this._pressed.delete(code); }
      }
    } else if (this.backend === 'windows') {
      await this.win.key(code, down);
    } else {
      this.screen.setDemoKey(code);
    }
  }

  async press(code) {
    await this.key(code, true);
    await this.key(code, false);
  }

  async type(text) {
    const s = String(text || '');
    this._record({ type: 'type', text: s.slice(0, 80) });
    if (this.backend === 'nut' && nut) {
      await nut.keyboard.type(s);
    } else if (this.backend === 'windows') {
      await this.win.type(s);
    } else {
      this.screen.setDemoKey(s);
    }
  }

  async releaseAll() {
    if (this.backend === 'nut' && nut) {
      for (const code of this._pressed) {
        const keyName = CODE_TO_KEY[code];
        if (keyName && nut.Key[keyName]) await nut.keyboard.up(nut.Key[keyName]).catch(() => {});
      }
    } else if (this.backend === 'windows') {
      await this.win.releaseAll().catch(() => {});
    }
    this._pressed.clear();
  }

  close() {
    if (this.win) {
      try { this.win.close(); } catch (_) {}
    }
  }
}

module.exports = { InputController, CODE_TO_KEY };
