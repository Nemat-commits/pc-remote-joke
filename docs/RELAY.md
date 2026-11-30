# 🌍 Public relay server — reach your PC from anywhere

> 👉 **New here?** Follow the plain-language walkthrough:
> [docs/FLY-GUIDE.md](FLY-GUIDE.md) — step by step, no coding needed.

Your PC is usually **not** on the same network as your phone/other devices,
so the LAN URL won't work. The fix: a tiny **public relay server** that both
your PC agent and your viewers connect to. It just forwards screen frames
one way and mouse/keyboard the other way. It's protected by your **private
key** — the relay pairs agent + viewer automatically when they present the
same key (it only ever sees a hash of it).

```
Your PC (agent) ──wss──▶  Relay (public, free)  ◀──wss── Viewer (browser/AI)
```

## Deploy the relay (free, ~10 minutes, one time)

Pick **one** of these:

### Option 1 — Fly.io (recommended)

1. Install the Fly CLI: https://fly.io/docs/flyctl/install/ (or `brew install flyctl`)
2. Sign up free at https://fly.io
3. Deploy:
   ```bash
   cd relay
   fly launch --no-deploy        # choose a name, e.g. pc-remote-relay
   fly deploy
   ```
4. You'll get a URL like `wss://pc-remote-relay.fly.dev`

### Option 2 — Render.com

1. Sign up free at https://render.com
2. **New → Web Service** → connect this repo
3. Build: `cd relay && npm install` · Start: `node relay/src/index.js`
   (or use the included `render.yaml` Blueprint)
4. You'll get a URL like `https://pc-remote-relay.onrender.com`

### Option 3 — Railway / any VPS

Run `relay/` with `npm install && npm start` (set `PORT` if needed) behind
any HTTPS reverse proxy. The relay only needs a public `wss://` address.

## Connect your PC agent to the relay

On the PC, set `RELAY_URL` to your relay address and start the agent:

```bash
# Windows (PowerShell)
$env:RELAY_URL="wss://pc-remote-relay.fly.dev"; node agent/src/index.js

# Mac/Linux
RELAY_URL=wss://pc-remote-relay.fly.dev node agent/src/index.js
```

Or put `RELAY_URL=...` in a `.env` file / set it in `START.bat`.
The agent prints `[relay] connected to public relay server` when it's linked.

## Connect from anywhere

1. Open the web viewer (Vercel deploy or `http://localhost:3000` on the PC).
2. Agent address: your relay URL (e.g. `wss://pc-remote-relay.fly.dev`)
3. ✅ Tick **"Connect via public relay server"**
4. Enter your **Access Key** → Connect.

That's it — you can now reach your PC from any network. The key is still
required: the relay only pairs devices presenting the same key, and the
agent re-validates the real key before showing anything.

## Security notes

- The relay sees only a **hash** of your key (for pairing) plus the screen
  frames/input while connected — same trust level as any tunnel provider.
- Your key is still the only way in. Keep it secret.
- Free tiers may sleep when idle (Render free sleeps after 15 min) — the
  agent auto-reconnects when the relay wakes up. Fly.io's config here
  keeps one machine running.
