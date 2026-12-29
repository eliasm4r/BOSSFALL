#!/bin/bash
# Self-test of the Silksong plugin, without a window and in silence: the game runs with -batchmode -nographics
# and the plugin wins ("win") or loses ("lose") on its own.
# Usage: bash tools/silksong-autotest.sh ["Boss:win" ...]   (default: every boss of the list wins, Moss Mother loses)
G="/f/Steam/steamapps/common/Hollow Knight Silksong"; P="$G/BepInEx/plugins/BossFall"; L="$G/BepInEx/LogOutput.log"
EXE="Hollow Knight Silksong.exe"
ARGS=("$@")
if [ ${#ARGS[@]} -eq 0 ]; then
  while IFS= read -r b; do ARGS+=("$b:win"); done < <(cd /e/BossFall && node -e "require('./src/bosses.json').find(g=>g.appid===1030300).bosses.forEach(b=>console.log(b))" | tr -d '\r')
  ARGS+=("Moss Mother:lose")
fi
# Silence twice over: the plugin mutes Unity's audio, and tools/mute-app.ps1 mutes the game in the Windows volume mixer.
powershell -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w /e/BossFall/tools/mute-app.ps1)" "Hollow Knight Silksong" 3600 &
MUTE=$!
trap 'kill $MUTE 2>/dev/null; powershell -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w /e/BossFall/tools/unmute-games.ps1)"' EXIT
sleep 3
mkdir -p "$P"; cp /e/BossFall/mods-src/silksong/BossFall/bin/Release/netstandard2.1/BossFall.dll "$P/"
for arg in "${ARGS[@]}"; do
  boss="${arg%:*}"; mode="${arg##*:}"
  rm -f "$P/result.json"
  printf '{"boss":"%s","until":%s,"seed":'${SEED:-0}',"noAchievements":1,"autotest":"%s"}' "$boss" $(( $(date +%s) + 900 )) "$mode" > "$P/request.json"
  (cd "$G" && "./$EXE" -batchmode -nographics -logFile "$(cygpath -w $TEMP/silksong-test.log)" >/dev/null 2>&1 &)
  t=0; until [ -f "$P/result.json" ] || [ $t -ge ${WAIT:-150} ]; do sleep 2; t=$((t+2)); done
  sleep 5
  closed=$(tasklist | grep -qi "Hollow Knight Silksong" && echo STILL-RUNNING || echo closed)
  echo "$boss [$mode] -> $(cat "$P/result.json" 2>/dev/null || echo NO RESULT) ($closed, ${t}s) | $(grep -a -E 'BOSSFALL\] (arrived|autotest|unknown)' "$L" | tail -2 | sed 's/.*BOSSFALL\] //' | tr '\n' ' ')"
  grep -a -E "Exception" "$L" | sort -u | head -3
  tasklist | grep -qi "Hollow Knight Silksong" && taskkill //F //IM "$EXE" >/dev/null
  sleep 2
done
