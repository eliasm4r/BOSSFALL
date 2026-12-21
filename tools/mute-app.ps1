# Keeps every Windows audio session of a process muted (volume mixer), for game self-tests.
# Usage: powershell -NoProfile -File tools/mute-app.ps1 <process name without .exe> [seconds] [-Unmute]
# Runs until the time is up; mutes new sessions as they appear (a game opens its audio a few seconds after start).
param([string]$Name, [int]$Seconds = 600, [switch]$Unmute)
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int EnumAudioEndpoints(int dataFlow, int stateMask, out IMMDeviceCollection c); int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice); }
[Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceCollection { int GetCount(out int n); int Item(int i, out IMMDevice d); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface); }
[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionManager2 { int NotImpl1(); int NotImpl2(); int GetSessionEnumerator(out IAudioSessionEnumerator e); }
[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionEnumerator { int GetCount(out int n); int GetSession(int i, out IAudioSessionControl2 s); }
[Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl2 { int a(); int b(); int c(); int d(); int e(); int f(); int g(); int h(); int i(); int GetSessionIdentifier(out IntPtr s); int GetSessionInstanceIdentifier(out IntPtr s); int GetProcessId(out uint pid); }
[Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISimpleAudioVolume { int SetMasterVolume(float v, ref Guid ctx); int GetMasterVolume(out float v); int SetMute(bool m, ref Guid ctx); int GetMute(out bool m); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }
public static class Mixer {
  // Mutes every session of the given process ids on every active output device; returns how many were muted.
  public static int Mute(uint[] pids, bool on) {
    var en = (IMMDeviceEnumerator)new MMDeviceEnumerator(); IMMDeviceCollection all; en.EnumAudioEndpoints(0, 1, out all);
    int count; all.GetCount(out count); int done = 0;
    for (int d = 0; d < count; d++) {
      IMMDevice dev; all.Item(d, out dev);
      Guid iid = typeof(IAudioSessionManager2).GUID; object o; dev.Activate(ref iid, 23, IntPtr.Zero, out o);
      IAudioSessionEnumerator se; ((IAudioSessionManager2)o).GetSessionEnumerator(out se); int n; se.GetCount(out n);
      for (int i = 0; i < n; i++) { IAudioSessionControl2 s; se.GetSession(i, out s); uint pid; s.GetProcessId(out pid);
        if (Array.IndexOf(pids, pid) < 0) continue; Guid g = Guid.Empty; ((ISimpleAudioVolume)s).SetMute(on, ref g); done++; }
    }
    return done;
  }
}
'@
$end = (Get-Date).AddSeconds($Seconds); $seen = 0
while ((Get-Date) -lt $end) {
  $pids = @(Get-Process -Name $Name -ErrorAction SilentlyContinue | ForEach-Object { [uint32]$_.Id })
  if ($pids.Count) { $n = [Mixer]::Mute($pids, -not $Unmute); if ($Unmute) { "$n session(s) unmuted"; break }; if ($n -gt $seen) { $seen = $n; "muted $n session(s) of $Name" } }
  Start-Sleep -Milliseconds 100
}
