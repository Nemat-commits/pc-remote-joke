# 🌐 Reach your PC from anywhere — no server, no waiting (Cloudflare Tunnel)

Plain-language guide, same style as `INSTALL.md`. Takes **5 minutes**. No
account, no credit card, no deploying anything.

---

## Why this beats the Fly.io relay

With the relay, you had to upload a 180 MB "box" (Node.js) to Fly's servers
first. On a slow or throttled connection that takes forever — or never
finishes.

Cloudflare Tunnel skips all of that. You download **one small file** and run
**one command**. Cloudflare gives you a public web address that points
straight at your PC. Nothing to build, nothing to upload.

It's also **faster** in daily use, because your phone talks to Cloudflare's
nearest server (usually in Pakistan or nearby), which talks to your PC
directly — instead of bouncing through a server abroad.

**And it's still private:** the address is random and your Access Key still
guards the door.

---

## What you need

- The `pc-remote-joke` folder, with the app installed (see `INSTALL.md`)
- A working internet connection (even a slow one is fine)

## Step 1 — Start the app on your PC

Double-click **`START.bat`**. A black window opens and shows something like:

```
PC Remote Agent running
Local URL  : http://localhost:3000
Access key : a1b2c3d4-...
```

**Leave that window open.** Copy the access key — you'll need it in Step 4.

## Shortcut — double-click `TUNNEL.bat`

If you'd rather not type anything: double-click **`TUNNEL.bat`** in the
`pc-remote-joke` folder. It downloads the helper on first run, starts the
agent if needed, opens the tunnel, and prints your public address. Then jump
to **Step 4**. (Steps 1–3 below are the same thing by hand, if you want to
see what it does.)

## Step 2 — Download Cloudflare's little helper

1. Go to **https://github.com/cloudflare/cloudflared/releases/latest**
2. Find the file named **`cloudflared-windows-amd64.exe`** and download it.
3. Move it into your `pc-remote-joke` folder.
4. **Rename it to `cloudflared.exe`** (right-click → Rename). Simpler to type.

   Or in PowerShell, one line that does steps 2–3 for you:
   ```
   curl.exe -L -o cloudflared.exe https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe
   ```

> That's all it is — one single file, about 30 MB. Nothing installs itself.

## Step 3 — Open the tunnel

1. Open the `pc-remote-joke` folder in File Explorer.
2. Click the **address bar**, type `powershell`, press **Enter**.
3. Run this one command:
   ```
   .\cloudflared.exe tunnel --url http://localhost:3000
   ```
4. Wait ~10 seconds. You'll see a box of text, and inside it a line like:

   ```
   https://random-three-words-here.trycloudflare.com
   ```

   🎉 **That's your public address.** Copy it.

> Leave this window open too. If you close it, the tunnel closes.

## Step 4 — Connect from anywhere

1. On your phone (or any other computer, on any network), open **that
   `https://....trycloudflare.com` address in a browser**.
2. You'll see the PC Remote login page.
3. Paste your **Access Key** from Step 1.
4. Click **Connect**.

Your PC's screen appears. Mouse and keyboard work. Done. 🎉

> ⚠️ Do **not** tick "Connect via public relay server" here. That's for the
> Fly relay. Cloudflare Tunnel connects directly.

---

## Using it day to day

Every time you want remote access:

1. Double-click **`START.bat`** (the app).
2. Run the tunnel command from Step 3.
3. Open the `…trycloudflare.com` address it prints.

The random address **changes each time** you start the tunnel (free tunnels
work this way). That's actually a small security bonus — but it means you
can't bookmark it permanently.

## Want a fixed address you can bookmark?

Free Cloudflare Tunnel addresses are temporary. For a permanent one:

1. Make a free Cloudflare account and add a domain (cheap, ~$10/year).
2. Run `cloudflared tunnel login`, then `cloudflared tunnel create pc-remote`.
3. Point a subdomain (e.g. `pc.yourdomain.com`) at it.

That's optional and only worth it if you'll use this often.

---

## If something goes wrong

| What you see | What to do |
|---|---|
| `cloudflared` is not recognised | You're in the wrong folder, or the file wasn't renamed. Make sure `cloudflared.exe` sits in the `pc-remote-joke` folder and open PowerShell there |
| "failed to connect to localhost:3000" | The app isn't running — double-click `START.bat` first, and check the black window says `Local URL : http://localhost:3000` |
| The address opens but login fails | Wrong Access Key. Copy it fresh from the black window |
| Screen shows but is frozen | Slow connection. In the viewer set FPS to 2–3 |
| "This site can't be reached" later | You closed the tunnel window. Re-run Step 3 — it gives a new address |
| Windows Firewall asks for permission | Click **Allow** (private networks) |

## Is it safe?

Yes, with normal care:

- The address is random and hard to guess, and disappears when you close it.
- Your Access Key is still required — that's the real lock.
- Traffic is encrypted end-to-end (Cloudflare handles the HTTPS).
- Anyone with the key **and** the current address can control your PC, so keep
  both private and close the black windows when you're done.
