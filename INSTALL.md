# 🖥️ How to install PC Remote (plain-language guide)

> 💡 **Want to use it from outside your home Wi-Fi?**
> Easiest way, no server needed: [docs/TUNNEL-GUIDE.md](docs/TUNNEL-GUIDE.md)
> (Cloudflare Tunnel, 5 minutes, one command).
> Server-based alternative: [docs/FLY-GUIDE.md](docs/FLY-GUIDE.md).

This guide is for a normal PC user. No coding needed. It takes about
**5 minutes**. You only do it **once** — after that, starting the app is a
double-click.

---

## What you need

- A Windows, Mac, or Linux computer (the one you want to control)
- About 5 minutes
- Internet (only for the first install)

## Step 0 — Get the files onto your PC

1. Go to the project's page on GitHub.
2. Click the green **<> Code** button → **Download ZIP**.
3. Find the downloaded file (usually in your **Downloads** folder) and
   **double-click** it, then click **Extract all** → **Extract**.
   (On Mac: just double-click the ZIP, it unzips itself.)
4. You'll now have a folder called `pc-remote-joke`. Keep it somewhere
   easy, like your **Desktop**.

## Step 1 — Install (one time only)

### On Windows

1. Open the `pc-remote-joke` folder.
2. **Double-click `INSTALL.bat`**.
3. If it says Node.js is missing, don't panic — it will tell you exactly
   what to do:
   - Go to **https://nodejs.org**
   - Click the big green **LTS** button
   - Run the downloaded file, keep clicking **Next**, then **Finish**
   - Then double-click `INSTALL.bat` again
4. Wait until it says **"Installation complete!"**. (Takes about a minute.
   You'll see lots of text scrolling — that's normal.)

### On Mac / Linux

1. Open the `pc-remote-joke` folder.
2. Open a Terminal in that folder, then run:
   ```
   chmod +x install.sh start.sh
   ./install.sh
   ```
3. Wait for **"Installation complete!"**.

## Step 2 — Start the app (every time you want to use it)

### On Windows

**Double-click `START.bat`**. A black window opens and stays open while
the app is running. It will print something like:

```
PC Remote Agent running
Screen mode : real  (input: real)
Local URL   : http://localhost:3000
Access key  : xK9f...your-secret-key...
```

### On Mac / Linux

```
./start.sh
```

## Step 3 — Open it in your browser

1. Open Chrome/Edge/Firefox.
2. Go to **http://localhost:3000**
3. Type in the **Access Key** from the black window.
4. Click **Connect**. You'll see your PC's screen. Click on it to control
   the mouse, and type to use the keyboard.

**That's it!** 🎉

## Using it from another device (phone / another PC)

- **Same Wi-Fi:** the black window also prints a **LAN URL** like
  `http://192.168.1.5:3000`. Open that on the other device (same Wi-Fi)
  and enter the same key.
- **From anywhere (outside your home):** deploy the free **public relay
  server** (`relay/` folder) once — then your PC connects to it and you
  connect from anywhere with your key. Step-by-step: `docs/RELAY.md`.

## Stopping the app

Just **close the black window** (or press `Ctrl+C` on Mac/Linux).

## Important — keep your key secret! 🔑

Anyone who knows the Access Key can see your screen **and control your PC**
(move the mouse, type, open files). Treat it like your password:

- Don't share it with people you don't trust
- Don't post it anywhere
- If you think someone else has it, stop the app and start it again —
  (ask for help to set your own fixed key in `.env`)

## If something goes wrong

| What you see | What to do |
|---|---|
| "Node.js is not installed" | Follow the steps in Step 1 — install it from nodejs.org, then run the installer again |
| `Cannot find module 'express'` | The libraries aren't installed yet. Double-click `INSTALL.bat` once (or just `START.bat` — it now installs them automatically on first run) |
| `npm install` fails | Usually no internet. Check your connection and try `START.bat` again |
| Browser says "can't reach this site" | Make sure the black window is still open and says "PC Remote Agent running" |
| "Invalid access key" | Copy the key exactly from the black window (no spaces) and try again |
| App shows a fake "DEMO SCREEN" | You're on a computer without a real screen (like a server). On a normal desktop PC it shows your real screen |
| Still stuck | Take a screenshot of the black window and ask for help |

## For your AI assistant

Your AI can also use the app (take screenshots, move the mouse, type) —
see `docs/AI-AGENT.md`. It just needs the same Access Key.
