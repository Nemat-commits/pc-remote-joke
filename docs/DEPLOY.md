# Deploy guide

## Can Vercel do the whole thing?

**No — and that's fine.** Vercel is serverless: it can serve the web UI
perfectly, but it cannot hold persistent WebSocket connections, capture your
PC's screen, or inject mouse/keyboard input. Those jobs need a small program
running **on the PC itself** (the *agent*). The architecture is:

```
┌─────────────────┐        ┌──────────────────┐        ┌──────────────┐
│  Viewer (browser)│ ────▶ │  Vercel (web UI) │        │  Your PC     │
│  or AI agent     │  ws   │  static hosting  │        │  Agent       │
│                  │ ◀──── │  + tunnel URL    │ ◀────▶ │  (this repo) │
└─────────────────┘        └──────────────────┘  wss   └──────────────┘
```

- **Vercel** hosts `web/` — the viewer page. Zero build step.
- **Your PC** runs `agent/` — captures the screen, injects input, serves the
  REST API for AI agents.
- **The bridge** between them is a secure tunnel (Cloudflare Tunnel, free) or
  your LAN. The viewer connects straight to the agent over `wss://`.

## Option A — Same PC / LAN (no internet needed)

1. On the PC: `cd agent && npm install && npm start`
2. Note the printed **Access key** and LAN URL.
3. Open `http://localhost:3000` (same PC) or `http://<LAN-IP>:3000` (other
   device on same Wi-Fi). Enter the key.

## Option B — From anywhere (recommended)

1. Start the agent as above.
2. Expose it with a free tunnel:
   ```bash
   # macOS/Linux
   brew install cloudflared        # or download from cloudflare.com
   cloudflared tunnel --url http://localhost:3000
   # Windows: download cloudflared.exe from the same page, then run it
   ```
   You'll get a URL like `https://random-words.trycloudflare.com`.
3. Deploy the viewer to Vercel (below) **or** just open the tunnel URL
   directly — the agent serves the same UI.
4. On the viewer page, paste the tunnel URL as the agent address and enter
   your key. The page automatically upgrades it to `wss://`.

## Deploy the viewer to Vercel

```bash
npm i -g vercel
vercel deploy --prod   # uses vercel.json -> serves web/
```

Or import the repo at vercel.com — framework preset **Other**, output
directory `web`. No environment variables needed; the agent address is typed
in by the user on the login screen.

## Supabase (optional)

You don't need Supabase for v1. If you want a fixed public URL without a
tunnel, the next step is a tiny relay server (e.g. on Fly.io/Render free
tier) that forwards WebSocket frames between viewer and agent. The agent's
REST API already works over any HTTPS tunnel, so Supabase Realtime can also
be used just for *discovery* (agent publishes its tunnel URL; viewer reads
it). Ask for that upgrade if you want it.

## Security checklist

- [ ] Set your own `ACCESS_KEY` (don't rely on the generated one for public use)
- [ ] Never commit `.access-key` or `.env` (already git-ignored)
- [ ] Only expose the agent via HTTPS tunnels (Cloudflare does this by default)
- [ ] Anyone with the key has **full control** of the PC — treat it like a password
