# 🌍 How to put the relay on the internet (Fly.io) — plain-language guide

This guide is for a normal PC user. No coding needed. It takes about
**10 minutes**, and you only do it **once**. After this, your PC Remote app
works from **anywhere** — not just your home Wi-Fi.

**What is Fly.io?** It's a free website host. We're putting the tiny relay
program there so it has a public address on the internet. Think of it like
renting a small mailbox that your PC and your phone can both use.

---

## What you need

- The `pc-remote-joke` folder on your PC (from `INSTALL.md`)
- A free Fly.io account
- About 10 minutes

## Step 1 — Create a free Fly.io account

1. Go to **https://fly.io**
2. Click **Sign Up** and make a free account (email + password).
3. That's it. No card needed for the free plan.

## Step 2 — Install the Fly tool

Fly needs a small helper program on your PC called `flyctl`. Pick your
system:

### On Windows

1. Open **PowerShell** (click Start, type `powershell`, press Enter).
2. Paste this line and press Enter:
   ```
   powershell -Command "iwr https://fly.io/install.ps1 | iex"
   ```
3. Close PowerShell and open a **new** one (so it finds the new tool).

### On Mac

1. Open **Terminal** (Spotlight → type `Terminal` → Enter).
2. Run:
   ```
   brew install flyctl
   ```
   (No `brew`? Install it first at https://brew.sh — it takes a minute.)

### On Linux

1. Open a Terminal.
2. Run:
   ```
   curl -L https://fly.io/install.sh | sh
   ```
3. Close and reopen the Terminal.

## Step 3 — Log in

In the Terminal/PowerShell, run:

```
fly auth login
```

A browser window opens — log in with the Fly account from Step 1.
When it says you're logged in, you're good.

## Step 4 — Deploy the relay (the magic step)

1. Open a Terminal/PowerShell **inside the `pc-remote-joke` folder**.
   - Windows: open the folder in Explorer, click the address bar, type
     `powershell`, press Enter.
   - Mac/Linux: `cd` into the folder.
2. Go into the relay folder:
   ```
   cd relay
   ```
3. Run:
   ```
   fly launch --no-deploy
   ```
   It will ask a few questions. Just press **Enter** to accept the defaults
   (it will suggest the name `pc-remote-relay` — that's fine).
4. Now run:
   ```
   fly deploy
   ```
5. Wait a minute or two. You'll see lots of text scrolling — that's normal.
   When it finishes, it will print your relay address, something like:

   ```
   https://pc-remote-relay.fly.dev
   ```

   🎉 **Your relay is live!** Write that address down.

## Step 5 — Check it's live (optional, 10 seconds)

Open your browser and go to:

```
https://pc-remote-relay.fly.dev/health
```

You should see:

```
{"ok":true,"rooms":0}
```

If you see that, the relay is alive. ✅

## Step 6 — Connect your PC to the relay

On the PC you want to control, start the agent with the relay address.
(If you already have the agent running, stop it first — close the black
window — then start it again with this.)

### On Windows

1. Open `START.bat` in Notepad (right-click → Edit).
2. Find the line `node src/index.js` and change it to:
   ```
   set RELAY_URL=wss://pc-remote-relay.fly.dev
   node src/index.js
   ```
   (Use **your** relay address from Step 4.)
3. Save, then double-click `START.bat` as usual.
4. The black window should print:
   ```
   [relay] connected to public relay server
   ```

### On Mac / Linux

```
RELAY_URL=wss://pc-remote-relay.fly.dev node agent/src/index.js
```

## Step 7 — Connect from anywhere

1. Open the web viewer (on Vercel, or `http://localhost:3000` on the PC).
2. Agent address: your relay address, e.g. `wss://pc-remote-relay.fly.dev`
3. ✅ Tick **"Connect via public relay server"**
4. Enter your **Access Key** → **Connect**.

That's it — your PC is now reachable from any network. 🎉

---

## How to check if it's live later

- **Quick check:** open `https://<your-relay>.fly.dev/health` in a browser.
  `{"ok":true,...}` = alive. Browser error = relay is asleep or down.
- **Fly check:** run `fly status` in the relay folder. It shows whether
  your app is running.
- **Agent check:** the black window should say
  `[relay] connected to public relay server`.

## If something goes wrong

| What you see | What to do |
|---|---|
| `fly: command not found` | The tool isn't installed or the Terminal is old — close and reopen the Terminal, or redo Step 2 |
| `fly auth login` won't open a browser | Copy the link it prints, paste it into your browser manually |
| `fly deploy` fails with a Docker error | Make sure you're in the `relay` folder (`cd relay`) and that `Dockerfile` is there |
| Deploy says the name is taken | Pick a different name when it asks (e.g. `pc-remote-relay-2`) — then use that new address everywhere |
| `/health` shows a browser error | The relay may be starting up (first visit can take ~30 seconds). Wait and retry. Or run `fly status` to check |
| Agent says `[relay] disconnected` | Check the relay address is correct (must start with `wss://`), and that `/health` works in your browser |
| Viewer says "waiting for your PC agent" | The agent isn't running or isn't connected to the relay — check the black window on the PC |
| Still stuck | Take a screenshot of the Terminal/black window and ask for help |

## Don't want Fly? Alternatives

- **Render.com** — same idea, free web service. Build: `cd relay && npm install`,
  Start: `node relay/src/index.js`. See `docs/RELAY.md`.
- **Cloudflare Tunnel** — exposes your PC directly, no relay server.
  See `docs/DEPLOY.md`.

## Remember 🔑

The relay only pairs devices with the **same Access Key**, and your PC
re-checks the key before showing anything. Keep the key secret — it's still
the only thing protecting your PC.
