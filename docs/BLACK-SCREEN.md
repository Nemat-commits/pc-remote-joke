# 🖤 The screen is black (but the cursor moves)

You are connected, the key works, the stream is flowing — and the picture is
black with just a cursor. Here's what that means and the fix, in order.

## What it means

The agent is **capturing a frame successfully**, but that frame is an empty
desktop. Your cursor is drawn separately, which is why you can still see it.

The usual causes, most common first:

1. **The screen is locked** (Windows lock screen / Ctrl+Alt+Del screen).
   Synthetic input and capture are both restricted there — by design.
2. **The display is asleep / monitor off.** Windows blanks the framebuffer;
   capture returns black.
3. **You're on a secure desktop** — a UAC "Do you want to allow this app…"
   prompt. Windows isolates those from normal capture.
4. **RDP session disconnected.** If you start the agent inside a Remote
   Desktop session and then close RDP, that session stops rendering. Run the
   agent on the console session instead, or keep the RDP window open.
5. **Wrong display being captured** (multi-monitor). The agent now rotates
   through displays automatically after repeated black frames.
6. **DRM-protected content** (Netflix, some banking apps) renders black to all
   capture tools. Nothing to fix; that's the protection working.

## Fixes, in order

### 1. Unlock and wake the PC
Press a key on the physical keyboard / move the physical mouse. The desktop
must be unlocked and showing for capture to work.

### 2. Stop the display from sleeping
Windows Settings → System → Power → **Screen and sleep** →
set *When plugged in, turn off my screen after* to **Never**.

Or run, in PowerShell:
```
powercfg /change monitor-timeout-ac 0
```

### 3. First, rule out the simple thing: a white screenshot
```
curl http://localhost:3000/api/screenshot -H "X-Access-Key: YOUR_KEY" -o shot.png
```
Open `shot.png`. If it plainly shows your desktop, **capture is fine** and the
problem is in the viewer/streaming path — not your PC. Tell your AI agent
that, because the next steps are then completely different.

If `shot.png` is black too, keep reading.

### 4. Check what the agent thinks is happening
```
curl http://localhost:3000/api/status -H "X-Access-Key: YOUR_KEY"
```

Look at:
```json
"screen": {
  "mode": "real",
  "captureTarget": "default display",
  "blackFrames": 42,
  "lastError": null
}
"display": { "hint": "All-black frames are being captured: ..." }
```

- `"frameCount"` climbing and `"lastFrameAgeMs"` small → frames really are
  being produced. If `/api/screenshot` is a good picture, the bug is in the
  streaming/viewer path, not capture.
- `"lastFrameBlack": false` → the decoded frame had real content.
- `"blackFrames": 0` → capture is fine; the black frame is real (locked /
  asleep / DRM).
- `"blackFrames"` climbing → the agent is capturing an empty desktop. Unlock
  the PC.
- `"mode": "demo"` → capture is not working at all (different problem — see
  below).

### 5. Watch the agent's black window
It prints hints as this happens:
```
[screen] captured an all-black frame. The display may be off, the session
         locked, or you are on a secure desktop (UAC/login).
[screen] still black — trying capture target: display 1
```

### 6. Multi-monitor
The agent tries the default display, then display 0, 1, and named displays,
switching after 10 consecutive black frames. If none work, set it explicitly:

```
set PC_REMOTE_DISPLAY=0
```
(0 = first monitor, 1 = second, etc.) — then restart the agent.

### 7. If `"mode": "demo"`
That means the capture library isn't working at all (antivirus quarantine,
missing tool, or a headless session). You'll see a *synthetic* desktop with a
red badge instead of your real screen. Fix:

```
cd agent
npm install screenshot-desktop --no-save
node -e "require('screenshot-desktop')().then(b=>console.log('captured', b.length, 'bytes')).catch(e=>console.log('failed:', e.message))"
```

If that prints `captured … bytes`, capture works — restart the agent. If it
prints `failed: …`, the message tells you why (usually antivirus blocking the
helper, or no interactive session).

## UAC prompts

Windows will **not** let synthetic input touch a UAC prompt. That's a security
boundary, not a bug. Either click it yourself, or run the agent as
administrator (right-click `START.bat` → Run as administrator) — which helps
for some, but UAC's own prompt stays protected on purpose.

## Quick checklist

- [ ] PC unlocked, desktop visible
- [ ] Monitor awake (power setting set to Never)
- [ ] Agent window open and printing nothing scary
- [ ] `/api/status` shows `"mode": "real"` and `blackFrames` not climbing
- [ ] Not on a disconnected RDP session
- [ ] Not viewing DRM content
