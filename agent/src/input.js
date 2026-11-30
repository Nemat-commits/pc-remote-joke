'use strict';
/**
 * Mouse + keyboard injection.
 *
 * Real mode: `@nut-tree/nut-js` (optional native dep) drives the actual OS
 * cursor/keyboard. If unavailable (headless sandbox, missing display), we
 * run in demo mode: input is logged and mirrored into the synthetic demo
 * screen's virtual cursor so the pipeline is still fully testable.
 *
 * Coordinates: the wire protocol uses normalized 0..1 (relative to screen)
 * so it works across resolutions. `absolute: true` switches to pixels.
 */
let nut = null;
try {
  // eslint-disable-next-line global-require
  nut = require('@nut-tree/nut-js');
} catch (_) {
  nut = null;
}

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

class InputController {
  constructor(screen) {
    this.screen = screen;
    this.mode = nut ? 'real' : 'demo';
    this._pressed = new Set();
    this.log = []; // recent demo-mode events (for /api/status debugging)
  }

  _record(ev) {
    this.log.push({ ...ev, at: Date.now() });
    if (this.log.length > 50) this.log.shift();
  }

  async _size() {
    if (this.mode === 'real' && nut) {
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
    if (this.mode === 'real' && nut) {
      await nut.mouse.setPosition({ x: px, y: py });
    } else {
      this.screen.setDemoCursor(px / w, py / h);
    }
    return { x: px, y: py };
  }

  async click(button = 'left', x, y, absolute = false) {
    if (x !== undefined && y !== undefined) await this.move(x, y, absolute);
    this._record({ type: 'mouse_click', button });
    if (this.mode === 'real' && nut) {
      const btn = { left: nut.Button.LEFT, right: nut.Button.RIGHT, middle: nut.Button.MIDDLE }[button] || nut.Button.LEFT;
      await nut.mouse.leftClick(btn === nut.Button.LEFT ? undefined : btn).catch(() => nut.mouse.click(btn));
    } else {
      this.screen.setDemoKey(`click:${button}`);
    }
  }

  async scroll(deltaX = 0, deltaY = 0) {
    this._record({ type: 'mouse_scroll', deltaX, deltaY });
    if (this.mode === 'real' && nut) {
      const dir = deltaY < 0 ? nut.MouseButtonDirection.UP : nut.MouseButtonDirection.DOWN;
      await nut.mouse.scroll(dir, Math.max(1, Math.round(Math.abs(deltaY) / 10)));
    } else {
      this.screen.setDemoKey(`scroll:${deltaY}`);
    }
  }

  async key(code, down = true) {
    const keyName = CODE_TO_KEY[code];
    this._record({ type: 'key', code, down });
    this.screen.setDemoKey(code);
    if (this.mode === 'real' && nut && keyName && nut.Key[keyName]) {
      const k = nut.Key[keyName];
      if (down) { await nut.keyboard.down(k); this._pressed.add(code); }
      else { await nut.keyboard.up(k); this._pressed.delete(code); }
    }
  }

  async press(code) {
    await this.key(code, true);
    await this.key(code, false);
  }

  async type(text) {
    const s = String(text || '');
    this._record({ type: 'type', text: s.slice(0, 80) });
    this.screen.setDemoKey(s);
    if (this.mode === 'real' && nut) {
      await nut.keyboard.type(s);
    }
  }

  async releaseAll() {
    if (this.mode === 'real' && nut) {
      for (const code of this._pressed) {
        const keyName = CODE_TO_KEY[code];
        if (keyName && nut.Key[keyName]) await nut.keyboard.up(nut.Key[keyName]).catch(() => {});
      }
    }
    this._pressed.clear();
  }
}

module.exports = { InputController, CODE_TO_KEY };
