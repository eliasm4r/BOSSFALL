# Puts a game window out of the way without ever activating it: restored (a minimized game pauses),
# moved off screen, at the bottom of the z-order. Usage: powershell -File tools/bg-window.ps1 <process> [seconds to wait for the window]
param([string]$Name, [int]$Wait = 60)
Add-Type @'
using System; using System.Runtime.InteropServices;
public class BfWin {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
}
'@
for ($i = 0; $i -lt $Wait * 4; $i++) {
  $p = Get-Process $Name -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if ($p) {
    [BfWin]::ShowWindow($p.MainWindowHandle, 4) | Out-Null # SW_SHOWNOACTIVATE
    [BfWin]::SetWindowPos($p.MainWindowHandle, [IntPtr]1, -4000, 0, 0, 0, 0x0001 -bor 0x0010) | Out-Null # HWND_BOTTOM, NOSIZE | NOACTIVATE
    'moved'; exit 0
  }
  Start-Sleep -Milliseconds 250
}
'no window'
