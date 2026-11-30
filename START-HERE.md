# 🚀 START-HERE — one page, start to finish

Forget everything else in this repo for a minute. This is the whole thing.

---

## Part 1 — Install and run on your PC (3 steps)

You need **Node.js 18+** (double-click check: `node -v` in PowerShell).
If you don't have it: https://nodejs.org → LTS → install with default options.

Then, **one command** (PowerShell in this folder):

```
npm install
```

That's it. It installs everything, creates your private access key, and prints
it at the end. It's safe to run again any time.

Then start it — any one of these:

| How | Command |
|---|---|
| Windows | double-click `START.bat` |
| Mac / Linux | `./start.sh` |
| Any terminal | `npm start` |

Check the banner: `Input mode : real  (windows-sendinput)` means mouse and
keyboard are really driving the PC. If it says `demo`, see
**`docs/INPUT.md`** (it's a one-line fix on Windows nowadays).

Open **http://localhost:3000**, paste your access key, and you'll see your
own screen with working mouse and keyboard. 🎉

> Your key is saved in `agent/.access-key`. To pick your own, set
> `ACCESS_KEY=my-secret` before starting. See `.env.example`.

---

## Part 2 — Use it from outside your house (pick one)

### Option A — Cloudflare Tunnel (easiest, no server, 5 min) ✅ recommended

**Double-click `TUNNEL.bat`.** It downloads the helper on first run, starts
the agent, opens the tunnel and prints your public address. Then open that
address on any device and enter your key.

By hand, that's just:

```
curl.exe -L -o cloudflared.exe https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe
.\cloudflared.exe tunnel --url http://localhost:3000
```

Full guide: **`docs/TUNNEL-GUIDE.md`**

### Option B — Your own relay server (Fly.io, ~10 min, permanent URL)

```
cd relay
fly deploy
```

Then put your address in `relay-url.txt` (one line, e.g.
`wss://pc-remote-joke.fly.dev`) and restart the app. In the viewer, tick
**"Connect via public relay server"**.

Full guide: **`docs/FLY-GUIDE.md`** · connect-your-PC guide:
**`docs/RELAY-CONNECT.md`**

> ⚠️ Learn from our scars: Fly's **Docker** builds stall on slow/satellite
> links (it uploads a ~180 MB base image). `relay/fly.toml` now uses
> **buildpacks** — do not add a `Dockerfile`, or you're back to 10-minute
> stalls.

---

## Part 2.5 — Sharing with another person (or 3)

**You send them the link + a key — but never your own key.** Give each person
their own, up to 3:

```
npm run key new brother     # prints a key for that person
npm run key                 # list keys
npm run key remove 2        # revoke just one person
```

Restart the agent after changing keys. Then send that person the tunnel link
plus *their* key. Full explanation: **`docs/SHARING.md`**

## Part 3 — Let your AI agent drive it

**Over the web, with nothing installed:** give the agent the URL and the key.
It can read the API itself at `<url>/openapi.json` (or `<url>/api/docs`).

The whole prompt can be:

> PC Remote API is at `<url>`. Read `<url>/openapi.json`. Authenticate with
> `X-Access-Key: <KEY>`. Show me the screen, then click things for me.

⚠️ **One rule that matters:** the agent must *not* be the one that starts the
app. If a background tool launches it, Windows puts it on a non-interactive
desktop and every screenshot is black. **You** double-click `START.bat`; the
agent only talks to the URL. `/api/status` → `session.interactive: true`
confirms it's healthy.

Every feature is a plain HTTP endpoint, and there's an MCP server too.

**REST** (same key, header `X-Access-Key`):

```
curl http://localhost:3000/api/status      -H "X-Access-Key: YOUR_KEY"
curl http://localhost:3000/api/screenshot  -H "X-Access-Key: YOUR_KEY" -o screen.png
curl -X POST http://localhost:3000/api/mouse/click -H "X-Access-Key: YOUR_KEY" -H "Content-Type: application/json" -d "{\"x\":400,\"y\":300}"
curl -X POST http://localhost:3000/api/type -H "X-Access-Key: YOUR_KEY" -H "Content-Type: application/json" -d "{\"text\":\"hello\"}"
```

**MCP** (for Claude/Cursor/Antigravity-style clients):

```
npm run mcp
```

Tools: `get_status`, `screenshot`, `move_mouse`, `click`, `scroll`,
`press_key`, `type_text`, `wait`.

Full guide: **`docs/AI-AGENT.md`**

---

## Where everything lives

```
START.bat / start.sh    the launcher (auto-installs on first run)
scripts/setup.js        the one-command installer
agent/                  the program on your PC (screen + input + API)
web/                    the browser viewer (also deployable to Vercel)
relay/                  optional public relay server (Fly.io/Render)
docs/                   all the plain-language guides
```

Stuck?

- Black screen after connecting → **`docs/BLACK-SCREEN.md`**
- Clicks do nothing / `Input mode : demo` → **`docs/INPUT.md`**
- Login/key problems, install problems → **`INSTALL.md`** troubleshooting table

Every guide has a troubleshooting table.
