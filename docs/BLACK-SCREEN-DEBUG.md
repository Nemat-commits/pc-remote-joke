## Message for Antigravity — black screen investigation

Thanks — connection and auth verified. The user says the PC was **not**
asleep/locked, so please help pin down which half is broken: **capture** or
**streaming/rendering**. Work in this order and paste raw output.

### 1. Separate capture from streaming (the decisive test)

These three must be compared, not assumed:

```powershell
# A. raw capture, no WebSocket in the path
curl.exe -s -H "X-Access-Key: <key>" http://localhost:3000/api/screenshot -o shot.png
```

Then read `shot.png` itself — open it, or describe it programmatically
(dimensions + how many distinct colours). Report:
- Is it a real desktop (icons/taskbar/wallpaper), or black?
- Dimensions?

```powershell
# B. what the agent thinks it is doing
curl.exe -s -H "X-Access-Key: <key>" http://localhost:3000/api/status
```

Report exactly these fields from the `screen` object:
`mode`, `captureTarget`, `blackFrames`, `lastFrameBlack`, `frameCount`,
`lastFrameAgeMs`, `lastFrameBytes`, `lastError`, and `display.hint`.

Interpretation you can apply yourself:
- `lastFrameBlack: false` + a good `shot.png` → **capture is fine**, so the
  black frame is in the WS/viewer path. Do not touch the PC's display.
- `lastFrameBlack: true` / `blackFrames` climbing → capture really is empty;
  then the display/session/DRM explanation stands.
- `mode: "demo"` → capture library is dead; different bug, report it.

### 2. Decode an actual streamed frame (not the REST path)

Confirm the bytes on the wire are what the viewer receives:

```powershell
node -e "
const WebSocket = require('ws');
const fs = require('fs');
const ws = new WebSocket('ws://localhost:3000');
ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', key: '<key>' })));
ws.on('message', (m) => {
  const msg = JSON.parse(m);
  if (msg.type === 'auth_ok') console.log('auth_ok, mode=' + msg.mode);
  if (msg.type === 'frame') {
    const b64 = msg.data.split(',')[1];
    fs.writeFileSync('frame.png', Buffer.from(b64, 'base64'));
    console.log('frame bytes', Buffer.from(b64, 'base64').length,
                'declared', msg.width + 'x' + msg.height);
    ws.close();
  }
});
setTimeout(() => { console.log('no frame in 10s'); process.exit(1); }, 10000);
" 
```

Then inspect `frame.png` the same way as `shot.png` (dimensions, distinct
colours, and whether the desktop is visible).

Three outcomes:
1. `frame.png` looks correct but the browser is black → **viewer bug**.
   Tell me the browser name/version and whether it is the tunnel URL or
   localhost, and whether the console shows any errors.
2. `frame.png` is black but `shot.png` is fine → **downscale/broadcast bug**
   (we downscale to 1280px). Try `FRAME_MAX_DIM=2048` and retest.
3. Both black → capture problem after all; re-check the session, not just
   whether the PC "looks on" (e.g. run the agent from the console session,
   not over RDP; check for a UAC prompt; check multi-monitor).

### 3. Only if it is a viewer bug

- Which URL is loaded — `http://localhost:3000` or the
  `https://....trycloudflare.com` link?
- Does `GET <that-url>/api/health` work from the same browser?
- Browser console errors (F12 → Console), and does
  `document.getElementById('screen').naturalWidth` return non-zero?
- Try `?key=` in the URL instead of the form, and a different browser.

### 4. Please also confirm

- `GET /api/status` → `inputBackend` (must be `windows-sendinput`).
- GPU/scale: display scaling (125%/150%) and multi-monitor layout, since the
  cursor position in the stream hints at a coordinate/origin mismatch.
- Whether `screenshot-desktop` is being blocked by antivirus (check for a
  quarantine notification), and the exact `npm ls screenshot-desktop` output.

Do not reinstall or restart blindly — capture these three artifacts first
(`shot.png`, `frame.png`, the `screen` status block) and send them back.
