#!/bin/bash
# Self-test of the Enter the Gungeon plugin, headless and silent: the game runs with -batchmode -nographics and the
# plugin wins ("win") or loses ("lose") on its own. steam_appid.txt keeps Steam from relaunching the game
# (it would drop the arguments); it is removed at the end.
# Usage: bash tools/gungeon-autotest.sh ["Boss:win" ...]   (default: every boss of the list wins, Bullet King loses)
G="/d/SteamLibrary/steamapps/common/Enter the Gungeon"; P="$G/BepInEx/plugins/BossFall"; L="$G/BepInEx/LogOutput.log"
echo 311690 > "$G/steam_appid.txt"
# Silence twice over: the plugin mutes Wwise, and tools/mute-app.ps1 mutes the game in the Windows volume mixer.
powershell -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w /e/BossFall/tools/mute-app.ps1)" EtG 3600 &
MUTE=$!
trap 'rm -f "$G/steam_appid.txt"; kill $MUTE 2>/dev/null; powershell -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w /e/BossFall/tools/unmute-games.ps1)"' EXIT
sleep 3
mkdir -p "$P"; cp /e/BossFall/mods-src/gungeon/BossFall/bin/Release/net35/BossFall.dll "$P/"
ARGS=("$@")
if [ ${#ARGS[@]} -eq 0 ]; then
  while IFS= read -r b; do ARGS+=("$b:win"); done < <(cd /e/BossFall && node -e "require('./src/bosses.json').find(g=>g.appid===311690).bosses.forEach(b=>console.log(b))" | tr -d '\r')
  ARGS+=("Bullet King:lose")
fi
for arg in "${ARGS[@]}"; do
  boss="${arg%:*}"; mode="${arg##*:}"
  rm -f "$P/result.json"
  printf '{"boss":"%s","until":%s,"seed":'${SEED:-0}',"noAchievements":1,"autotest":"%s"}' "$boss" $(( $(date +%s) + 900 )) "$mode" > "$P/request.json"
  (cd "$G" && ./EtG.exe -batchmode -nographics >/dev/null 2>&1 &)
  t=0; until [ -f "$P/result.json" ] || [ $t -ge ${WAIT:-120} ]; do sleep 2; t=$((t+2)); done
  sleep 5
  closed=$(tasklist | grep -qi EtG.exe && echo STILL-RUNNING || echo closed)
  echo "$boss [$mode] -> $(cat "$P/result.json" 2>/dev/null || echo NO RESULT) ($closed, ${t}s) | $(grep -a -E 'BOSSFALL\] (boss table|no boss table|autotest|unknown)' "$L" | tail -2 | sed 's/.*BOSSFALL\] //' | tr '\n' ' ')"
  grep -a -E "Exception" "$L" | sort -u | head -3
  tasklist | grep -qi EtG.exe && taskkill //F //IM EtG.exe >/dev/null
  sleep 2
done
