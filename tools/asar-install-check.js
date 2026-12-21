// Runs under the packaged app (ELECTRON_RUN_AS_NODE): prepares a boss for Isaac + the 3 BepInEx games
// in fake game folders, copying from inside app.asar, then compares every file with E:/BossRush/src/mods.
const fs = require('fs'), path = require('path');
const [, , asar, root, srcMods] = process.argv;
const prep = require(path.join(asar, 'src', 'prep.js'));
const games = { 250900: ['isaac', '', 'Mom'], 268910: ['cuphead', 'Cuphead.exe', 'The Root Pack'], 311690: ['gungeon', 'EtG.exe', 'Bullet King'], 1030300: ['silksong', 'Hollow Knight Silksong.exe', 'Lace'] };
const ctx = { gameDir: id => games[id] ? path.join(root, games[id][0]) : null, modsSrc: path.join(asar, 'src', 'mods'), docs: root, appData: root, azerty: false };
const list = (d, b = d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? list(path.join(d, e.name), b) : [path.relative(b, path.join(d, e.name))]);
let bad = 0, n = 0;
const same = (a, b) => { n++; if (!fs.existsSync(b) || Buffer.compare(fs.readFileSync(a), fs.readFileSync(b))) { bad++; console.log('MISMATCH', b); } };
for (const [id, [name, exe, boss]] of Object.entries(games)) {
  const d = path.join(root, name);
  fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(path.join(d, 'mods'), { recursive: true });
  if (exe) fs.writeFileSync(path.join(d, exe), '');
  const r = prep.prepareBoss(ctx, id, boss);
  console.log(name, '->', r && r.msg ? 'ok' : r);
  if (name === 'isaac') list(path.join(srcMods, 'isaac')).forEach(f => same(path.join(srcMods, 'isaac', f), path.join(d, 'mods', 'bossfall', f)));
  else {
    list(path.join(srcMods, 'bepinex')).filter(f => path.basename(f) !== 'README.txt').forEach(f => same(path.join(srcMods, 'bepinex', f), path.join(d, f)));
    same(path.join(srcMods, name, 'BossFall.dll'), path.join(d, 'BepInEx', 'plugins', 'BossFall', 'BossFall.dll'));
    if (!fs.existsSync(path.join(d, 'BepInEx', 'plugins', 'BossFall', 'request.json'))) { bad++; console.log('no request', name); }
  }
  console.log(JSON.stringify(prep.setupStatus(ctx).find(s => s.appid == id).items.map(i => i.ok)));
}
console.log(`${n} files compared, ${bad} problems -> ${bad ? 'FAIL' : 'PASS'}`);
process.exit(bad ? 1 : 0);
