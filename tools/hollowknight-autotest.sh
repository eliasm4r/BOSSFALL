#!/bin/bash
# Self-test of the Hollow Knight plugin, without a window and in silence: the game runs with -batchmode -nographics
# and the plugin wins ("win") or loses ("lose") on its own.
# Usage: bash tools/hollowknight-autotest.sh ["Boss:win" ...]   (default: every boss with a Godhome arena wins, False Knight loses)
G="/d/SteamLibrary/steamapps/common/Hollow Knight"; P="$G/BepInEx/plugins/BossFall";
EXE="hollow_knight.exe"
ARGS=("$@")
if [ ${#ARGS[@]} -eq 0 ]; then
  for b in "False Knight" "Hornet Protector" "Mantis Lords" "Sisters of Battle" "Soul Master" "Broken Vessel" "Dung Defender" "Watcher Knights" "Uumuu" "Traitor Lord" "Nosk" "The Collector" "Grimm" "Nightmare King Grimm" "Pure Vessel" "Absolute Radiance"; do ARGS+=("$b:win"); done
  ARGS+=("False Knight:lose")
fi
# Silence twice over: the plugin mutes Unity's audio, and tools/mute-app.ps1 mutes the game in the Windows volume mixer.
powershell -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w /e/BossFall/tools/mute-app.ps1)" "hollow_knight" 3600 &
MUTE=$!
trap 'kill $MUTE 2>/dev/null; powershell -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w /e/BossFall/tools/unmute-games.ps1)"' EXIT
sleep 3
[ -f "$G/BepInEx/core/BepInEx.dll" ] || (cd /e/BossFall/src/mods/bepinex && cp -r BepInEx winhttp.dll doorstop_config.ini .doorstop_version "$G/")
mkdir -p "$P"; cp /e/BossFall/mods-src/hollowknight/BossFall/bin/Release/netstandard2.1/BossFall.dll "$P/"
run() { # each fight keeps its request, result and logs in its own folder (BOSSFALL_DIR)
  # SteamAppId: as if started by Steam, or the game quits and asks Steam to relaunch it (without our folder)
  local boss="${1%:*}" mode="${1##*:}" D="$TEMP/hk-autotest/$2" t=0 pid
  mkdir -p "$D"; rm -f "$D/result.json" "$D/log.txt"
  printf '{"boss":"%s","until":%s,"seed":'${SEED:-0}',"noAchievements":1,"autotest":"%s"}' "$boss" $(( $(date +%s) + 900 )) "$mode" > "$D/request.json"
  cd "$G"; SteamAppId=367520 BOSSFALL_DIR="$(cygpath -w "$D")" "./$EXE" -batchmode -nographics -logFile "$(cygpath -w "$D/unity.log")" >/dev/null 2>&1 & pid=$!
  until [ -f "$D/result.json" ] || [ $t -ge ${WAIT:-90} ] || ! kill -0 $pid 2>/dev/null; do sleep 1; t=$((t+1)); done
  local end=closed; for i in 1 2 3 4 5 6 7 8; do kill -0 $pid 2>/dev/null || break; sleep 1; done
  kill -0 $pid 2>/dev/null && { end=KILLED; kill -9 $pid; }
  echo "$boss [$mode] -> $(cat "$D/result.json" 2>/dev/null || echo NO RESULT) ($end, ${t}s) | $(tail -3 "$D/log.txt" 2>/dev/null | tr "\n" " ")"
}
n=0; for arg in "${ARGS[@]}"; do n=$((n+1)); run "$arg" $n; done # one at a time: the game refuses a second copy of itself
