'use strict';
/**
 * Detect whether this process is running on the *interactive* Windows desktop.
 *
 * This matters more than it sounds. Windows gives every process a "window
 * station". Screen capture, `CopyFromScreen`, and synthetic input only work
 * when the process is attached to `WinSta0` (the interactive desktop). Tools
 * that run commands in the background — AI coding agents' terminals, CI
 * runners, Windows services, Task Scheduler jobs set to "run whether user is
 * logged on or not" — usually get a different station (e.g. `Service-0x0-…$`).
 *
 * On such a station, capture "succeeds" and returns a perfectly valid,
 * perfectly black image, and `CopyFromScreen` throws "The handle is invalid".
 * That combination is exactly what a user sees as "connected, but the screen
 * is black", so we detect it up front and say so in plain words.
 */
const { execFile } = require('child_process');

const PS_SCRIPT = `
$ErrorActionPreference = 'Stop'
try {
  Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class PcRemoteWinStation {
  [DllImport("user32.dll")] public static extern IntPtr GetProcessWindowStation();
  [DllImport("user32.dll", SetLastError=true)]
  public static extern bool GetUserObjectInformation(IntPtr hObj, int nIndex,
    StringBuilder pvInfo, int nLength, out int lpnLengthNeeded);
}
"@
  $sb = New-Object System.Text.StringBuilder 256
  $need = 0
  [void][PcRemoteWinStation]::GetUserObjectInformation(
    [PcRemoteWinStation]::GetProcessWindowStation(), 2, $sb, 256, [ref]$need)
  $station = $sb.ToString()
  $sid = (Get-Process -Id $PID).SessionId
  Write-Output ("{0}|{1}" -f $station, $sid)
} catch {
  Write-Output ("unknown|0")
}
`;

/** Resolve the PowerShell helper window station. Never rejects. */
function describeSession(timeoutMs = 6000) {
  if (process.platform !== 'win32') {
    return Promise.resolve({ platform: process.platform, interactive: true, station: null, sessionId: null });
  }
  return new Promise((resolve) => {
    const exe = process.env.PC_REMOTE_PS || 'powershell.exe';
    const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS_SCRIPT];
    execFile(exe, args, { timeout: timeoutMs, windowsHide: true }, (err, stdout) => {
      if (err) {
        resolve({ platform: 'win32', interactive: null, station: null, sessionId: null, error: err.message });
        return;
      }
      const line = String(stdout || '').trim().split('\n').pop().trim();
      const [station, sid] = line.split('|');
      const sessionId = parseInt(sid, 10);
      // WinSta0 is the interactive desktop. Anything else (Service-0x0-…$,
      // or nothing at all) means capture and input will be blind.
      const interactive = /^win sta 0$/i.test(String(station || '').replace(/([a-z])([0-9])/g, '$1 $2')) ||
        /^winsta0$/i.test(String(station || ''));
      resolve({
        platform: 'win32',
        station: station || null,
        sessionId: Number.isFinite(sessionId) ? sessionId : null,
        interactive,
      });
    });
  });
}

/** One-line human explanation, or null when everything is fine. */
function sessionWarning(info) {
  if (!info || info.platform !== 'win32') return null;
  if (info.interactive === true) return null;
  if (info.interactive === null) return null; // couldn't tell: stay quiet
  return [
    `This window is NOT on the interactive desktop (window station: ${info.station || 'unknown'}).`,
    'Screen capture will be BLACK and mouse/keyboard will not reach your desktop.',
  ].join('\n           ');
}

const DESKTOP_HINT = [
  'Windows only lets a program see and control the screen when it runs on your',
  'normal desktop. Programs started by an AI coding agent, a background service,',
  'or a scheduled task usually are not on it — capture then returns valid but',
  'completely black images ("The handle is invalid" from CopyFromScreen).',
  '',
  'Fix: close the black window, open the pc-remote-joke folder in File Explorer,',
  'and double-click START.bat there. Keep it open.',
].join('\n           ');

module.exports = { describeSession, sessionWarning, DESKTOP_HINT };
