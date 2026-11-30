# 🖤 Windows captures a solid-black 1920×1080 JPEG

Measured facts from a real machine (thanks Antigravity):

```
screenshot-desktop@1.15.8
/api/screenshot  -> 33267 bytes, magic ffd8ffe0 (JPEG), solid black
/  (WS frame)    -> same 33267 bytes, solid black
Win32 report     -> \\.\DISPLAY1  1920x1080+0+0  primary, 32bpp, DPI 96
/  status        -> mode "real", inputBackend "windows-sendinput"
```

Conclusion: **the capture library runs without error and returns a valid
1920×1080 JPEG that happens to be entirely black.** That is not a rendering
or viewer problem — capture itself produces an empty frame on that session.

## ✅ CONFIRMED ROOT CAUSE: not on the interactive desktop

The doctor test on the affected machine settled it:

```
Input powershell 14260 SessionId 1
explorer         8040  SessionId 1     <- same session, console, Active
CopyFromScreen  -> "The handle is invalid"
ps-capture.png  -> 8167 bytes, solid black
```

Same session, console seat, no UAC prompt — and yet `CopyFromScreen` throws
"​The handle is invalid". That error is the signature of a process sitting on
a **non-interactive window station**, which is what happens when a program is
launched by a tool that runs commands in the background: an AI coding agent's
command runner, a service, a scheduled task set to "run whether user is logged
on or not".

On such a station:

- capture *succeeds* and returns a valid image that is entirely black,
- synthetic input never reaches the real desktop,
- and `CopyFromScreen` fails with "The handle is invalid".

**Fix: launch the agent from your own desktop.**

1. Close the black window (and any agent/background runner that started it).
2. Open the `pc-remote-joke` folder in **File Explorer**.
3. Double-click **`START.bat`**.
4. Confirm the banner says
   `Input mode : real  (windows-sendinput)` and does **not** print the
   `!! WARNING ... NOT on the interactive desktop` block.
5. Reconnect from the viewer.

The agent now detects this at startup, prints the warning in the window, and
reports it in `/api/status` as `session.interactive: false` — so this can never
be a silent mystery again.

## What it means when capture is valid-but-black

`33267` bytes for a flat black 1080p JPEG is the expected size of an *empty*
frame. So `screenshot-desktop` is invoking its Windows helper, the helper
returns a bitmap, and that bitmap is black. The display exists and is 1920×1080;
the **session compositor is not giving the helper real pixels.**

The four things that cause exactly this while the PC "looks on" to a person:

### 1. You are not in an interactive console session
If the agent was started inside an **RDP session** and the RDP window was
closed, that session stops compositing. Windows also never composites on the
logon/secure desktop.

Check:
```powershell
query session
```
Look at the row marked `>` (current) and for `Active` console seats.
- If you see `rdp-tcp#…  Active` and no console session matching where you're
  sitting, you're driving the wrong session.

Fix: log in physically at the machine (or via RDP with the window **open**),
open a normal desktop, and start `START.bat` **from that session**.

### 2. A UAC or secure-desktop prompt is open
`Consent.exe` / `LogonUI.exe` running means everything rendered is black to
capture tools — by design.

```powershell
Get-Process Consent, LogonUI, Winlogon -ErrorAction SilentlyContinue |
  Select-Object Name, Id, SessionId
```
Any `Consent` row → dismiss the prompt on the machine, then retry.

### 3. The capture helper is running in a different session
screenshot-desktop shells out to a helper exe. If the agent runs elevated but
in session 0, or via Task Scheduler "whether user is logged on or not", the
helper gets a non-interactive desktop → black.

Check which session your node process is in:
```powershell
(Get-Process -Id $PID).SessionId
```
That must match the session of `explorer.exe`:
```powershell
(Get-Process explorer).SessionId
```
Different numbers → that's the bug.

### 4. Antivirus blocks the helper's screen access
Some AV configurations allow the exe to run but deny its screen-capture calls
or hook it. Symptom: silent black frames, no error. Remedy: allow the
`screenshot-desktop` helper and its child process, or test with AV paused
briefly to confirm.

## Run the doctor

```powershell
cd pc-remote-joke
npm run doctor
```

It writes every variant to `doctor-captures\` and prints OK/EMPTY per attempt,
plus Win32 screen info and the process session id. Read the images: if any is
a real desktop, capture works in that configuration and we know what to change
in the agent.

## Fallback capture backends (Windows)

If `screenshot-desktop` stays black, the agent can be taught to use another
backend. Quickest manual proof that the API closes isn't the problem:

```powershell
# PowerShell-only capture: writes the current desktop to a PNG
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$bmp.Save("$PWD\ps-capture.png", [System.Drawing.Imaging.ImageFormat]::Png)
```

- `ps-capture.png` shows the desktop → tell the agent to add a
  `powershell-capture` backend (same pattern as the input backend).
- `ps-capture.png` is black too → the session genuinely has nothing to
  capture; go back to the four causes above.

## Already fixed in the code (so this can't confuse anyone again)

- Dimensions are now sniffed from the container (PNG IHDR **or** JPEG SOF),
  so a JPEG frame can never be reported as `6291456x4292542531` again.
- Frames are requested as PNG explicitly (`{ format: 'png' }`), because black
  detection and downscaling decode PNG.
- `lastFrameBlack` is `null` (unknown) for non-PNG instead of a false "fine".
- `/api/status` reports `format`, `frameCount`, `lastFrameAgeMs`,
  `lastFrameBytes`.
- The viewer maps clicks against the painted picture, not the element box
  (fixed a separate letterboxing bug that made every click land off-target).
