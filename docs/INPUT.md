# 🖱️ Mouse & keyboard control — how it works, and how to know it's real

PC Remote has three input backends. The agent picks the best one that works
and tells you which, so you're never guessing.

## The three backends

| Backend | Mode | What it means |
|---|---|---|
| `nut-js` | **real** | `@nut-tree/nut-js` native module (cross-platform) |
| `windows-sendinput` | **real** | Windows helper using Win32 `SendInput` — no compiler needed |
| `demo` | **demo** | No OS control. Clicks move a *virtual* cursor on the demo screen |

You'll see it in two places:

**Startup banner**
```
  Screen mode : real
  Input mode  : real  (windows-sendinput)
  ...
  [input] real mouse/keyboard control active (windows-sendinput)
```

**`GET /api/status`**
```json
{ "inputMode": "real", "inputBackend": "windows-sendinput", ... }
```

If you see `Input mode : demo`, the app cannot drive your mouse/keyboard —
everything else (screenshare, API, MCP) still works.

## Why Windows users used to get demo mode

`@nut-tree/nut-js` is a **native** module. On Windows, `npm install` needs
Visual Studio build tools and a Python install, and when that's missing npm
silently skips it (it's an *optional* dependency). Result: real screen, fake
clicks.

Fixed: there is now a **pure-PowerShell backend**. It calls `SendInput` via
`Add-Type` P/Invoke — available on every stock Windows install. No compiler,
no extra downloads. Windows PowerShell 5.1 and PowerShell 7 both work.

Files: `agent/src/input-win.js` (JS side) and `agent/src/win-input.ps1`
(the helper it spawns).

## Verify it really works (10 seconds)

1. Start the agent, check the banner says `Input mode : real`.
2. Open http://localhost:3000 in a **second device** (phone on the same Wi-Fi,
   or the tunnel URL) — don't use the PC itself, or you'll be fighting your
   own mouse.
3. Click around on the phone → the PC cursor should move and click.
4. Type on the phone → text should appear in whatever window is focused.

The demo cursor is drawn **inside** the streamed frame. If the little cursor
moves on the *viewer* but the *real* PC cursor doesn't, you're in demo mode.

## Forcing a backend

```bat
set PC_REMOTE_INPUT=demo          :: force demo mode (testing)
set PC_REMOTE_INPUT=powershell    :: force the Windows helper
set PC_REMOTE_PS=C:\Program Files\PowerShell\7\pwsh.exe
                                  :: use PowerShell 7 instead of 5.1
```

## Troubleshooting

| What you see | What to do |
|---|---|
| `Input mode : demo` on Windows | Make sure `agent/src/win-input.ps1` exists, then run `powershell -NoProfile -ExecutionPolicy Bypass -File agent\src\win-input.ps1` by hand — it should print `ready` and wait for input |
| `[input] powershell: ...` warnings | An execution policy or antivirus block. Running the file above by hand shows the real error |
| `[input] Windows input helper failed to start` | PowerShell is missing or blocked, or `PC_REMOTE_PS` points at a bad path |
| Clicks land slightly off | Resolution changed since startup. Restart the agent; coordinates are mapped to the current screen size |
| Keys type wrong characters | Non-US keyboard layout. Text via `/api/type` uses Unicode input, so typing works; individual key presses map to US virtual-key codes |
| Nothing works from another device but does locally | You're interacting with your own screen — test from a phone or another PC |
| UAC prompt won't accept input | Windows blocks synthetic input on secure desktops by design. You must click those yourself (or run the agent elevated) |

## Security note

Real input means anyone with your access key can drive your PC. Keep the key
private, connect over `wss://` (tunnel or relay, never plain `http` on public
Wi-Fi), and stop the agent when you're done.
