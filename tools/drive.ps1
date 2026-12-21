# Drives a game window for self-tests: powershell -File tools/drive.ps1 <process> <action> ...
#   key <scan hex> [times] [delay ms] : real key presses (games ignore SendKeys)
#   shot <png path>                   : screenshot of the window (960x540)
#   screen <png path>                 : screenshot of the main screen (when the window capture is blank)
param([string]$Name, [string]$Action, [string]$A, [int]$Times = 1, [int]$Delay = 400)
Add-Type @'
using System; using System.Runtime.InteropServices;
public class BfDrive {
  [StructLayout(LayoutKind.Sequential)] struct KI { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit, Size = 40)] struct IN { [FieldOffset(0)] public uint type; [FieldOffset(8)] public KI ki; }
  [DllImport("user32.dll")] static extern uint SendInput(uint n, IN[] i, int size);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  public static void Press(ushort scan, bool ext) { var a = new IN[1]; a[0].type = 1; a[0].ki.scan = scan; a[0].ki.flags = 8u | (ext ? 1u : 0u); SendInput(1, a, 40); System.Threading.Thread.Sleep(90); a[0].ki.flags |= 2; SendInput(1, a, 40); }
}
'@
Add-Type -AssemblyName System.Drawing
$p = Get-Process $Name -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { 'no window'; exit 0 }
if ($Action -eq 'key') {
  [BfDrive]::SetForegroundWindow($p.MainWindowHandle) | Out-Null; Start-Sleep -Milliseconds 300
  $ext = $A.StartsWith('e'); $scan = [Convert]::ToUInt16($A.TrimStart('e'), 16)
  for ($i = 0; $i -lt $Times; $i++) { [BfDrive]::Press($scan, $ext); Start-Sleep -Milliseconds $Delay }
} elseif ($Action -eq 'shot') {
  $b = New-Object System.Drawing.Bitmap 1920, 1080; $g = [System.Drawing.Graphics]::FromImage($b); $dc = $g.GetHdc()
  [BfDrive]::PrintWindow($p.MainWindowHandle, $dc, 2) | Out-Null; $g.ReleaseHdc($dc)
  (New-Object System.Drawing.Bitmap $b, 960, 540).Save($A)
} elseif ($Action -eq 'screen') {
  Add-Type -AssemblyName System.Windows.Forms; $r = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $b = New-Object System.Drawing.Bitmap $r.Width, $r.Height; [System.Drawing.Graphics]::FromImage($b).CopyFromScreen($r.Location, [System.Drawing.Point]::Empty, $r.Size)
  (New-Object System.Drawing.Bitmap $b, 960, 540).Save($A)
}
