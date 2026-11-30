# 🤖 Letting an AI agent use this PC — over the web

An AI agent (Claude, GPT, Cursor, Antigravity, a custom script, a phone
assistant…) can drive this PC **entirely over HTTP**. It needs two things:

1. the **base URL** (the `http://localhost:3000` on the PC, or the public
   `https://....trycloudflare.com` link), and
2. an **access key**.

Nothing else. No SDK, no local install, no MCP server needed. The API
describes itself:

| URL | What it is |
|---|---|
| `GET /api` | JSON index: every endpoint + where the docs live |
| `GET /api/docs` | Human/agent-readable page (no key needed) |
| `GET /openapi.json` | OpenAPI 3.1 spec — paste into any tool, or let the agent read it |

So the whole instruction you give an agent can be:

> "PC Remote API is at `<URL>`. Read `<URL>/openapi.json`. Authenticate with
> `X-Access-Key: <KEY>`. Show me the screen, then click things for me."

### `session.interactive` — read this first

On Windows, `GET /api/status` includes:

```json
"session": { "platform": "win32", "station": "WinSta0", "sessionId": 1, "interactive": true }
```

If `interactive` is `false`, the agent cannot capture the screen or control the
mouse/keyboard — the screen will be black, with no error. That happens when
the agent was started by a background tool (an AI command runner, a service, a
scheduled task) instead of from the normal desktop. The fix is for the **human**
to double-click `START.bat` in File Explorer. No amount of API calls fixes it.

An AI agent should therefore check `session.interactive` and `screen.mode`
before concluding "the screen is black".

---

## 1. REST API (simplest — works with curl / any HTTP client)

Base URL: `http://localhost:3000` (or your tunnel URL).
Auth: header `X-Access-Key: <key>` on every request.

```bash
KEY=your-secret-key
BASE=http://localhost:3000

# Status
curl -H "X-Access-Key: $KEY" $BASE/api/status

# Screenshot (returns PNG image)
curl -H "X-Access-Key: $KEY" $BASE/api/screenshot -o shot.png

# Move mouse (normalized 0..1) then click
curl -X POST -H "X-Access-Key: $KEY" -H 'Content-Type: application/json' \
  -d '{"x":0.5,"y":0.5}' $BASE/api/mouse/move
curl -X POST -H "X-Access-Key: $KEY" -H 'Content-Type: application/json' \
  -d '{"button":"left"}' $BASE/api/mouse/click

# Type text / press keys (browser key codes)
curl -X POST -H "X-Access-Key: $KEY" -H 'Content-Type: application/json' \
  -d '{"text":"hello world"}' $BASE/api/type
curl -X POST -H "X-Access-Key: $KEY" -H 'Content-Type: application/json' \
  -d '{"code":"Enter","down":true}' $BASE/api/key

# Scroll
curl -X POST -H "X-Access-Key: $KEY" -H 'Content-Type: application/json' \
  -d '{"deltaY":-300}' $BASE/api/mouse/scroll
```

Typical AI loop: `screenshot` → look at image → `move_mouse`/`click`/`type`
→ `screenshot` again. Keep coordinates normalized (0..1) so resolution
doesn't matter.

## 2. MCP server (Claude Desktop / Cursor / any MCP client)

```bash
ACCESS_KEY=your-secret-key npm run mcp
```

Add to your MCP client config (e.g. Claude Desktop `claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "pc-remote": {
      "command": "node",
      "args": ["/absolute/path/to/pc-remote-joke/agent/src/mcp-server.js"],
      "env": { "ACCESS_KEY": "your-secret-key" }
    }
  }
}
```

Tools exposed: `get_status`, `screenshot`, `move_mouse`, `click`, `scroll`,
`press_key`, `type_text`, `wait`.

## 3. Browser automation

The web UI is a normal page — Playwright/Puppeteer can open it, type the key,
and drive the screen. Useful when the AI already has browser tooling.

## Key codes

Use browser `KeyboardEvent.code` values: `KeyA`–`KeyZ`, `Digit0`–`Digit9`,
`Enter`, `Escape`, `Space`, `Backspace`, `Tab`, `ArrowUp/Down/Left/Right`,
`ShiftLeft`, `ControlLeft`, `AltLeft`, `MetaLeft`, `F1`–`F12`, etc.
