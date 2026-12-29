#!/bin/bash
# Self-test of the Cuphead plugin, headless and silent: Cuphead runs with -batchmode -nographics and the
# plugin wins ("win") or loses ("lose") on its own. steam_appid.txt keeps Steam from relaunching the game
# (it would drop the arguments); it is removed at the end.
# Usage: bash tools/cuphead-autotest.sh ["Boss:win" ...]   (default: every boss of the list wins, Goopy loses)
G=/d/SteamLibrary/steamapps/common/Cuphead; P="$G/BepInEx/plugins/BossFall"; L="$G/BepInEx/LogOutput.log"
echo 268910 > "$G/steam_appid.txt"
# Silence twice over: the mod mutes the game, and tools/mute-app.ps1 mutes it in the Windows volume mixer.
powershell -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w /e/BossFall/tools/mute-app.ps1)" Cuphead 7200 &
MUTE=$!
sleep 3
trap 'rm -f "$G/steam_appid.txt"; kill $MUTE 2>/dev/null; powershell -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w /e/BossFall/tools/unmute-games.ps1)"' EXIT
ARGS=("$@")
if [ ${#ARGS[@]} -eq 0 ]; then
  while IFS= read -r b; do ARGS+=("$b:win"); done < <(node -e "require('./src/bosses.json').find(g=>g.appid===268910).bosses.forEach(b=>console.log(b))" | tr -d '\r')
  ARGS+=("Goopy Le Grande:lose")
fi
for arg in "${ARGS[@]}"; do
  boss="${arg%:*}"; mode="${arg##*:}"
  rm -f "$P/result.json"
  printf '{"boss":"%s","until":%s,"seed":'${SEED:-0}',"noAchievements":1,"autotest":"%s"}' "$boss" $(( $(date +%s) + 900 )) "$mode" > "$P/request.json"
  (cd "$G" && ./Cuphead.exe -batchmode -nographics >/dev/null 2>&1 &)
  t=0; until [ -f "$P/result.json" ] || [ $t -ge 90 ]; do sleep 2; t=$((t+2)); done
  sleep 5
  closed=$(tasklist | grep -qi cuphead && echo STILL-RUNNING || echo closed)
  echo "$boss [$mode] -> $(cat "$P/result.json" 2>/dev/null || echo NO RESULT) ($closed) | $(grep -a -E 'BOSSFALL\] (loadout|DLC|unknown)' "$L" | tail -1 | sed 's/.*BOSSFALL\] //')"
  grep -a -E "Exception" "$L" | head -2
  tasklist | grep -qi cuphead && taskkill //F //IM Cuphead.exe >/dev/null
  sleep 2
done
