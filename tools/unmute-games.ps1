# Windows remembers the mute of every program: gives their sound back to the games the self-tests muted (volumes are kept).
# Run at the end of each *-autotest, once the game is closed: powershell -NoProfile -File tools/unmute-games.ps1
$root = 'HKCU:\Software\Microsoft\Internet Explorer\LowRegistry\Audio\PolicyConfig\PropertyStore'
$games = 'hollow_knight|Hollow Knight Silksong|sekiro|MonsterHunterWorld|Cuphead|EtG|DarkSoulsRemastered|eldenring|tModLoader\\dotnet\\dotnet|isaac-ng'
$props = '{219ED5A0-9CBF-4F3A-B927-37C9E5C5F14F}' # value 5 = muted (VT_BOOL)
$n = 0
foreach ($k in Get-ChildItem $root) {
  if ($k.GetValue('') -notmatch "\\($games)\.exe") { continue }
  foreach ($s in Get-ChildItem $k.PSPath | Where-Object { $_.PSChildName -eq $props }) {
    $m = $s.GetValue('5')
    if ($m -is [byte[]] -and $m.Length -ge 10 -and $m[8]) { $m[8] = 0; $m[9] = 0; Set-ItemProperty $s.PSPath -Name '5' -Value ([byte[]]$m) -Type Binary; $n++ }
  }
}
"sound given back ($n)"
