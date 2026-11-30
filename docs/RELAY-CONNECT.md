# 🔑 Connecting this PC to the public relay (after Fly deploy)

Once your relay is live (see `docs/FLY-GUIDE.md`), your PC needs its address.

## The easy way (no editing)

1. In this folder, right-click → **New → Text Document**.
2. Name it exactly **`relay-url.txt`** (delete the `.txt` if Windows hides
   extensions — the file must be called `relay-url.txt`).
3. Open it in Notepad and put **one line**:

   ```
   wss://pc-remote-joke.fly.dev
   ```

   (use **your** address, with `wss://` — no trailing slash)
4. Save and close.
5. Double-click **`START.bat`** as usual.

The black window should now also show:

```
Relay URL   : wss://pc-remote-joke.fly.dev  (reachable from anywhere)
[relay] connected to public relay server
```

## The manual way

`START.bat`:

```
set RELAY_URL=wss://pc-remote-joke.fly.dev
node src/index.js
```

Mac/Linux:

```
RELAY_URL=wss://pc-remote-joke.fly.dev node agent/src/index.js
```

## Then, from any network

1. Open the viewer page.
2. Agent address: `wss://pc-remote-joke.fly.dev`
3. ✅ Tick **"Connect via public relay server"**
4. Enter your Access Key → **Connect**.

## Not working?

| What you see | What to do |
|---|---|
| No "Relay URL" line in the black window | `relay-url.txt` isn't where `START.bat` is. It must sit **next to START.bat**, not inside `agent\` |
| `[relay] disconnected, retrying` | Wrong address. It must start with `wss://` (not `https://`), and `/health` must open in your browser |
| Viewer says "waiting for your PC agent" | The agent isn't running, or isn't connected to the relay |
| Everything connects but screen is black | First frame takes a second; also check the PC isn't asleep/locked |
