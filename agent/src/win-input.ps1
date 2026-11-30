# Windows mouse/keyboard injection — no native modules, no compiler.
#
# Talked to by ../src/input-win.js: one JSON command per line on stdin,
# "ok" or "err <message>" per line on stdout. Uses Win32 P/Invoke (user32.dll)
# through Add-Type, which is available on every stock Windows install.
Add-Type @"
using System;
using System.Runtime.InteropServices;

public class PCInput {
  [StructLayout(LayoutKind.Sequential)]
  public struct MOUSEINPUT {
    public int dx; public int dy; public uint mouseData;
    public uint dwFlags; public uint time; public IntPtr dwExtraInfo;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct KEYBDINPUT {
    public ushort wVk; public ushort wScan; public uint dwFlags;
    public uint time; public IntPtr dwExtraInfo;
  }
  [StructLayout(LayoutKind.Explicit)]
  public struct INPUTUNION {
    [FieldOffset(0)] public MOUSEINPUT mi;
    [FieldOffset(0)] public KEYBDINPUT ki;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct INPUT { public uint type; public INPUTUNION u; }

  [DllImport("user32.dll", SetLastError = true)]
  public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
  [DllImport("user32.dll")]
  public static extern bool SetCursorPos(int X, int Y);

  public const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
  public const uint MOUSEEVENTF_LEFTUP = 0x0004;
  public const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
  public const uint MOUSEEVENTF_RIGHTUP = 0x0010;
  public const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
  public const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
  public const uint MOUSEEVENTF_WHEEL = 0x0800;
  public const uint MOUSEEVENTF_HWHEEL = 0x01000;
  public const uint KEYEVENTF_KEYUP = 0x0002;
  public const uint KEYEVENTF_UNICODE = 0x0004;

  public static void Mouse(uint flags) {
    INPUT[] i = new INPUT[1];
    i[0].type = 0;
    i[0].u.mi.dwFlags = flags;
    SendInput(1, i, Marshal.SizeOf(typeof(INPUT)));
  }
  public static void Wheel(int delta, bool horizontal) {
    INPUT[] i = new INPUT[1];
    i[0].type = 0;
    i[0].u.mi.dwFlags = horizontal ? MOUSEEVENTF_HWHEEL : MOUSEEVENTF_WHEEL;
    i[0].u.mi.mouseData = (uint)delta;
    SendInput(1, i, Marshal.SizeOf(typeof(INPUT)));
  }
  public static void Key(ushort vk, bool down) {
    INPUT[] i = new INPUT[1];
    i[0].type = 1;
    i[0].u.ki.wVk = vk;
    i[0].u.ki.dwFlags = down ? 0 : KEYEVENTF_KEYUP;
    SendInput(1, i, Marshal.SizeOf(typeof(INPUT)));
  }
  public static void UnicodeChar(char c) {
    INPUT[] i = new INPUT[2];
    i[0].type = 1;
    i[0].u.ki.wScan = c;
    i[0].u.ki.dwFlags = KEYEVENTF_UNICODE;
    i[1].type = 1;
    i[1].u.ki.wScan = c;
    i[1].u.ki.dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP;
    SendInput(2, i, Marshal.SizeOf(typeof(INPUT)));
  }
}
"@ -ErrorAction Stop

[Console]::Out.WriteLine('ready')
[Console]::Out.Flush()

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ($line.Trim() -eq '') { continue }
  try {
    $cmd = $line | ConvertFrom-Json
    switch ($cmd.op) {
      'move'   { [PCInput]::SetCursorPos([int]$cmd.x, [int]$cmd.y) | Out-Null }
      'down'   {
        switch ($cmd.button) {
          'right'  { [PCInput]::Mouse([PCInput]::MOUSEEVENTF_RIGHTDOWN) }
          'middle' { [PCInput]::Mouse([PCInput]::MOUSEEVENTF_MIDDLEDOWN) }
          default  { [PCInput]::Mouse([PCInput]::MOUSEEVENTF_LEFTDOWN) }
        }
      }
      'up'     {
        switch ($cmd.button) {
          'right'  { [PCInput]::Mouse([PCInput]::MOUSEEVENTF_RIGHTUP) }
          'middle' { [PCInput]::Mouse([PCInput]::MOUSEEVENTF_MIDDLEUP) }
          default  { [PCInput]::Mouse([PCInput]::MOUSEEVENTF_LEFTUP) }
        }
      }
      'click'  {
        $btn = $cmd.button
        if ($cmd.x -ne $null -and $cmd.y -ne $null) {
          [PCInput]::SetCursorPos([int]$cmd.x, [int]$cmd.y) | Out-Null
        }
        if ($btn -eq 'right') { [PCInput]::Mouse([PCInput]::MOUSEEVENTF_RIGHTDOWN); [PCInput]::Mouse([PCInput]::MOUSEEVENTF_RIGHTUP) }
        elseif ($btn -eq 'middle') { [PCInput]::Mouse([PCInput]::MOUSEEVENTF_MIDDLEDOWN); [PCInput]::Mouse([PCInput]::MOUSEEVENTF_MIDDLEUP) }
        else { [PCInput]::Mouse([PCInput]::MOUSEEVENTF_LEFTDOWN); [PCInput]::Mouse([PCInput]::MOUSEEVENTF_LEFTUP) }
      }
      'scroll' { [PCInput]::Wheel([int]$cmd.delta, [bool]$cmd.horizontal) }
      'keydown' { [PCInput]::Key([uint16]$cmd.vk, $true) }
      'keyup'   { [PCInput]::Key([uint16]$cmd.vk, $false) }
      'type'   {
        foreach ($ch in $cmd.text.ToCharArray()) {
          [PCInput]::UnicodeChar($ch)
          Start-Sleep -Milliseconds 2
        }
      }
      default  { throw "unknown op: $($cmd.op)" }
    }
    [Console]::Out.WriteLine('ok')
  } catch {
    [Console]::Out.WriteLine('err ' + $_.Exception.Message)
  }
  [Console]::Out.Flush()
}
