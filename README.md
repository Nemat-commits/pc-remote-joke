# 🖥️ PC Remote — private screenshare + mouse/keyboard for you & your AI

A web-based remote desktop you run on **your own PC**, protected by a
**private secret key**. Watch the screen, move the mouse, and type — from any
browser. Your **AI agents can use it too** via a REST API or MCP server.

Built for **up to 3 users, one-to-one** (one viewer controls at a time).

## How it works

```
Viewer (browser / AI) ──wss──▶ Agent on your PC ──▶ your screen + input
                              (this repo: agent/)
Web UI hosted on Vercel (web/) or served by the agent itself
```

- **Agent** (`agent/`) — runs on the PC. Captures the screen, injects
  mouse/keyboard, serves the viewer UI + an AI-friendly REST API.
- **Web viewer** (`web/`) — zero-build static page. Deploy to **Vercel** in
  one click, or just open it from the agent (`http://localhost:3000`).
- **Bridge** — same-PC/LAN works with zero config. From anywhere, deploy the
  included **public relay server** (`relay/`, free on Fly.io/Render) — your
  PC connects out to it and viewers connect to it from any network, still
  protected by your private key. Plain-language walkthrough:
  [docs/FLY-GUIDE.md](docs/FLY-GUIDE.md) · technical details:
  [docs/RELAY.md](docs/RELAY.md).
  (Cloudflare Tunnel is an alternative — see [docs/DEPLOY.md](docs/DEPLOY.md).)

## 👉 New here? Read [START-HERE.md](START-HERE.md) — one page, start to finish.

Handing this to an AI coding agent? Paste
[docs/ANTIGRAVITY.md](docs/ANTIGRAVITY.md) into it.

## Quick start (on the PC you want to control)

```bash
git clone <this-repo> && cd pc-remote-joke
npm install      # installs agent deps + creates your access key
npm start        # then open http://localhost:3000
```

The agent prints your **access key** and URLs. Open the URL in a browser,
enter the key, and you're in. (First run generates a key and saves it to
`.access-key` — set `ACCESS_KEY` in `.env` to use your own.)

> **Real screen vs demo:** on a normal desktop (Windows/macOS/Linux with a
> display) the agent shows your **real screen** and drives the **real
> cursor**. In headless environments (CI, servers without a display) it
> automatically falls back to a synthetic demo desktop so the pipeline still
> works — you'll see a `DEMO SCREEN` badge.

## For your AI agents

See [docs/AI-AGENT.md](docs/AI-AGENT.md). In short:

```bash
curl -H "X-Access-Key: YOUR_KEY" http://localhost:3000/api/status
curl -H "X-Access-Key: YOUR_KEY" http://localhost:3000/api/screenshot -o shot.png
curl -X POST -H "X-Access-Key: YOUR_KEY" -H 'Content-Type: application/json' \
  -d '{"x":0.5,"y":0.5}' http://localhost:3000/api/mouse/move
```

Or connect an MCP client: `ACCESS_KEY=YOUR_KEY npm run mcp`.

## Configuration

| Env var | Default | Meaning |
|---|---|---|
| `ACCESS_KEY` / `ACCESS_KEYS` | generated | Secret key(s), max 3 users |
| `PORT` | `3000` | Agent port |
| `HOST` | `0.0.0.0` | Bind address |
| `MAX_CLIENTS` | `3` | Max simultaneous viewers |
| `FPS` | `3` | Screen refresh rate (1–10) |
| `FRAME_MAX_DIM` | `1280` | Downscale frames to this size |

## Security

- Every connection needs the key (timing-safe check + rate limiting).
- **Anyone with the key controls the PC fully.** Keep it secret, use HTTPS
  tunnels only, and never commit `.access-key` / `.env` (git-ignored).
- This is a personal tool, not a hardened enterprise remote-desktop.

## Tests

```bash
npm test
```
