# 🤖 Handing this off to Antigravity (or any coding agent)

Copy the block below into Antigravity, Cursor, Claude Code, or whatever agent
you're using. It tells the agent exactly what to do, in order, including the
mistakes to avoid.

---

## Copy-paste brief

```
You are setting up the project in this folder ("PC Remote"): a private
web-based remote desktop. A small Node.js agent runs on this Windows PC and
serves a browser viewer (screen stream + mouse + keyboard + REST/MCP API for
AI agents). All access is protected by a secret access key.

GOAL: get it running locally, then reachable from other networks.

DO THIS IN ORDER, and stop and report if a step fails:

1. VERIFY TOOLING
   - `node -v` must be v18 or newer. If missing/old, install Node.js LTS from
     https://nodejs.org and re-open the terminal.
   - `npm -v` must work.

2. INSTALL (one command, from the repo root)
   - `npm install`
   - This runs `scripts/setup.js`, which installs `agent/`'s dependencies
     (express, ws, pngjs) and creates the access key at `<repo>/.access-key`
     (one file, one place — `agent/src/auth.js` reads the same path).
   - Expected output ends with "Everything is ready!" and prints the key.
   - Do NOT run `npm install` inside `agent/` instead of the root; use the
     root command. It is safe to re-run.

3. START AND VERIFY LOCALLY
   - Windows: run `START.bat` (or `npm start`).
   - Agent listens on http://localhost:3000 (host 0.0.0.0, port 3000).
   - Verify: `curl http://localhost:3000/api/health` -> {"ok":true,...}
   - Verify auth: `curl http://localhost:3000/api/status` must return 401.
   - Verify with key: `curl http://localhost:3000/api/status -H "X-Access-Key: <key>"`
     must return JSON with screen info.
   - Open http://localhost:3000 in a browser, enter the key, confirm the
     screen appears and the mouse moves.

4. VERIFY REAL INPUT (important on Windows)
   - Look at the startup banner: `Input mode : real  (windows-sendinput)` is
     what you want. `Input mode : demo` means clicks/keyboard are fake.
   - Confirm from the API:
       curl http://localhost:3000/api/status -H "X-Access-Key: <key>"
     -> "inputMode":"real","inputBackend":"windows-sendinput"
   - If it says demo on Windows, the PowerShell helper failed. Test it:
       powershell -NoProfile -ExecutionPolicy Bypass -File agent\src\win-input.ps1
     It must print `ready` and wait. Full guide: docs/INPUT.md
   - @nut-tree/nut-js being absent is NORMAL and no longer a problem: the
     PowerShell/SendInput backend covers Windows without a compiler.

5. OPTIONAL: PUBLIC ACCESS (pick ONE, ask the user which)
   (a) Cloudflare Tunnel - no account, ~5 min, temporary URL:
       - Download cloudflared-windows-amd64.exe from
         https://github.com/cloudflare/cloudflared/releases/latest
       - Save as `cloudflared.exe` in the repo root.
       - Run: `.\cloudflared.exe tunnel --url http://localhost:3000`
       - It prints https://<random>.trycloudflare.com - that is the public URL.
       - In the viewer, do NOT tick "Connect via public relay server".
   (b) Self-hosted relay on Fly.io - permanent wss:// URL:
       - Requires `flyctl` (https://fly.io/docs/flyctl/install/) and
         `fly auth login`.
       - Run from `relay/`: `fly deploy`
       - relay/fly.toml uses BUILDPACKS on purpose. There is intentionally no
         Dockerfile. Do NOT add one, and do NOT run `fly launch` from the repo
         root: that generated a Dockerfile + root fly.toml that made Fly upload
         a ~180 MB node base image, which stalled for 10+ minutes on this
         connection and never finished.
       - Verify: `curl https://<app>.fly.dev/health` -> {"ok":true,"rooms":0}
       - Then create `relay-url.txt` in the repo root containing one line:
         wss://<app>.fly.dev   (no trailing slash)
       - Restart the agent. Its banner must show
         `[relay] connected to public relay server`.
       - In the viewer: address = the relay URL, tick
         "Connect via public relay server".

6. AI / MCP ACCESS (optional)
   - REST: header `X-Access-Key: <key>` on /api/*.
   - MCP server: `npm run mcp` (stdio). Tools: get_status, screenshot,
     move_mouse, click, scroll, press_key, type_text, wait.

7. TESTS
   - `npm test` must pass (7/7: 3 auth + 4 input backend tests).

RULES
- Keep the access key secret; never commit `agent/.access-key` or `.env`.
- Never expose port 3000 directly to the internet without a tunnel.
- On Windows, real input comes from the PowerShell SendInput helper
  (`agent/src/win-input.ps1`), so a missing `@nut-tree/nut-js` is fine.
  Always report `inputMode`/`inputBackend` from /api/status.
- If screen capture falls back to "demo mode" on a headless/RDP session,
  that is expected; run it on a normal desktop session for real capture.

USEFUL FILES
- START-HERE.md        one-page overview + all entry points
- INSTALL.md           plain-language install + troubleshooting table
- docs/TUNNEL-GUIDE.md Cloudflare Tunnel walkthrough
- docs/FLY-GUIDE.md    Fly.io relay deployment walkthrough
- docs/RELAY-CONNECT.md  point the PC agent at the relay
- docs/AI-AGENT.md     REST/MCP details for agents
- docs/INPUT.md        input backends, verification, troubleshooting
- docs/RELAY.md        relay protocol + alternatives (Render, VPS)
- docs/DEPLOY.md       LAN, Vercel viewer, security notes
```

---

## Notes for you (the human)

- **One command is `npm install`.** Everything else is a double-click.
- The repo's scripts are designed so an agent can't get lost: `npm start`
  always means "run the agent", `npm run mcp` means "start the MCP server",
  `npm test` means "run the tests".
- If the agent asks to `fly launch`, tell it **no** — say "deploy from
  `relay/` with `fly deploy`" (see the warning in the brief above).
