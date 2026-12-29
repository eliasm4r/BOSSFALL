#!/bin/bash
# Self-test of the Terraria mod on every boss: the mod kills the boss itself ("autotest": "win"),
# then one "lose" run. Launches tModLoader through Steam each time. Usage: bash tools/terraria-autotest.sh [boss...]
B="$(cygpath "$USERPROFILE")/OneDrive/Documents/My Games/Terraria/tModLoader/BossFall"
[ -d "$(dirname "$B")" ] || B="$(cygpath "$USERPROFILE")/Documents/My Games/Terraria/tModLoader/BossFall"
L="/d/SteamLibrary/steamapps/common/tModLoader/tModLoader-Logs/client.log"
running() { powershell -NoProfile -Command "@(Get-CimInstance Win32_Process -Filter \"Name='dotnet.exe'\" | Where-Object { \$_.CommandLine -like '*tModLoader.dll*' -and \$_.CommandLine -notlike '*-server*' }).Count" | tr -d '\r'; }
# Silence twice over: the mod mutes the game, and tools/mute-app.ps1 mutes it in the Windows volume mixer.
powershell -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w /e/BossFall/tools/mute-app.ps1)" dotnet 7200 &
MUTE=$!
trap 'kill $MUTE 2>/dev/null; powershell -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w /e/BossFall/tools/unmute-games.ps1)"' EXIT
sleep 3
run() { # boss mode
  mkdir -p "$B"; rm -f "$B/result.json"
  printf '{"boss":"%s","until":%s,"seed":'${SEED:-0}',"noAchievements":1,"autotest":"%s"}' "$1" $(( $(date +%s) + 900 )) "$2" > "$B/request.json"
  cmd //c start steam://rungameid/1281930
  powershell -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w /e/BossFall/tools/bg-window.ps1)" dotnet 120 > /dev/null &  # off screen, never focused
  local t=0
  until [ -f "$B/result.json" ] || [ $t -ge 240 ]; do sleep 3; t=$((t+3)); done
  local res=$(cat "$B/result.json" 2>/dev/null)
  t=0; while [ "$(running)" != "0" ] && [ $t -lt 30 ]; do sleep 2; t=$((t+2)); done
  local closed=$([ "$(running)" = "0" ] && echo closed || echo STILL-RUNNING)
  echo "$1 [$2] -> ${res:-NO RESULT} ($closed) | $(grep -a -E "\[BossFall\]: (gear|no spot|arena)" "$L" | tail -3 | sed 's/.*\[BossFall\]: //' | tr '\n' ' ')"
  grep -a -q "Main engine crash" "$L" && echo "   CRASH: $(grep -a -A2 'Main engine crash' "$L" | tail -1)"
  [ "$(running)" = "0" ] || powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='dotnet.exe'\" | Where-Object { \$_.CommandLine -like '*tModLoader.dll*' } | ForEach-Object { Stop-Process -Id \$_.ProcessId -Force }"
  sleep 4
}
BOSSES=("$@")
[ ${#BOSSES[@]} -eq 0 ] && BOSSES=("Eye of Cthulhu" "Eater of Worlds" "Brain of Cthulhu" "Queen Bee" "Skeletron" "Wall of Flesh" "The Twins" "The Destroyer" "Skeletron Prime" "Plantera" "Golem" "Duke Fishron" "Empress of Light" "Lunatic Cultist" "Moon Lord")
for b in "${BOSSES[@]}"; do run "$b" win; done
[ $# -eq 0 ] && run "Eye of Cthulhu" lose
