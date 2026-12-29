const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { prepareBoss, bossResult, exeOf, setupStatus, setupInstall, setupCheck, syncKeys } = require('../src/prep.js');
const { findInstallDir } = require('../src/steam.js');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bf-'));
// A fake PC: game folders by appid, a Documents folder, and our shipped mods (with a stand-in .tmod).
function pc(games = {}) {
  const modsSrc = tmp();
  fs.cpSync(path.join(__dirname, '..', 'src', 'mods', 'isaac'), path.join(modsSrc, 'isaac'), { recursive: true });
  fs.mkdirSync(path.join(modsSrc, 'terraria'));
  fs.writeFileSync(path.join(modsSrc, 'terraria', 'BossFall.tmod'), 'TMOD');
  fs.mkdirSync(path.join(modsSrc, 'cuphead'));
  fs.writeFileSync(path.join(modsSrc, 'cuphead', 'BossFall.dll'), 'DLL');
  fs.mkdirSync(path.join(modsSrc, 'silksong'));
  fs.writeFileSync(path.join(modsSrc, 'silksong', 'BossFall.dll'), 'SILK');
  fs.mkdirSync(path.join(modsSrc, 'hollowknight'));
  fs.writeFileSync(path.join(modsSrc, 'hollowknight', 'BossFall.dll'), 'HK');
  fs.mkdirSync(path.join(modsSrc, 'gungeon'));
  fs.writeFileSync(path.join(modsSrc, 'gungeon', 'BossFall.dll'), 'ETG');
  fs.mkdirSync(path.join(modsSrc, 'bepinex', 'BepInEx', 'core'), { recursive: true });
  fs.writeFileSync(path.join(modsSrc, 'bepinex', 'winhttp.dll'), 'PROXY');
  fs.writeFileSync(path.join(modsSrc, 'bepinex', 'BepInEx', 'core', 'BepInEx.dll'), 'BEPINEX');
  return { gameDir: id => games[id] || null, docs: tmp(), modsSrc };
}
const isaacDir = () => { const d = tmp(); fs.mkdirSync(path.join(d, 'mods')); return d; };

test('Isaac: prepare installs the mod and writes the boss for every save slot, with an expiry', () => {
  const game = isaacDir(), ctx = pc({ 250900: game });
  const r = prepareBoss(ctx, '250900', "Mom's Heart");
  assert.match(r.msg, /Mom's Heart/);
  assert.strictEqual(r.launch, undefined); // launched the usual way
  assert.ok(fs.existsSync(path.join(game, 'mods', 'bossfall', 'main.lua')));
  for (const n of [1, 2, 3]) {
    const req = JSON.parse(fs.readFileSync(path.join(game, 'data', 'bossfall', `save${n}.dat`), 'utf8'));
    assert.strictEqual(req.boss, "Mom's Heart");
    assert.ok(req.until > Date.now() / 1000 && req.until < Date.now() / 1000 + 3600);
  }
  assert.strictEqual(exeOf('250900'), 'isaac-ng.exe');
});

test('prepare ignores games without a mod and refuses a wrong Isaac folder', () => {
  assert.strictEqual(prepareBoss(pc(), '1245620', 'Margit'), null);
  assert.throws(() => prepareBoss(pc({ 250900: tmp() }), '250900', 'Mom'), /introuvable/);
});

test('every Isaac boss of the list is known to the mod', () => {
  const lua = fs.readFileSync(path.join(__dirname, '..', 'src', 'mods', 'isaac', 'main.lua'), 'utf8');
  const isaac = require('../src/bosses.json').find(g => String(g.appid) === '250900');
  for (const b of isaac.bosses) assert.ok(lua.includes(`["${b}"]`), b);
});

test('every Terraria boss of the list is known to the mod', () => {
  const cs = fs.readFileSync(path.join(__dirname, '..', 'mods-src', 'terraria', 'BossFall', 'Fights.cs'), 'utf8');
  const terraria = require('../src/bosses.json').find(g => String(g.appid) === '105600');
  for (const b of terraria.bosses) assert.ok(cs.includes(`Name = "${b}"`), b);
});

test('Isaac: result reads the win or the game over once, for the right boss only', () => {
  const game = isaacDir(), ctx = pc({ 250900: game }), data = path.join(game, 'data', 'bossfall');
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'save2.dat'), JSON.stringify({ done: 'Mom' }));
  assert.strictEqual(bossResult(ctx, '250900', 'Satan'), null);
  assert.strictEqual(bossResult(ctx, '250900', 'Mom'), 'won');
  assert.strictEqual(bossResult(ctx, '250900', 'Mom'), null); // consumed
  fs.writeFileSync(path.join(data, 'save1.dat'), JSON.stringify({ lost: 'Mom' }));
  assert.strictEqual(bossResult(ctx, '250900', 'Mom'), 'lost');
});

test('Terraria: prepare needs tModLoader, installs + enables the mod without touching other mods, launches tModLoader', () => {
  assert.throws(() => prepareBoss(pc(), '105600', 'Plantera'), /tModLoader/);
  const ctx = pc({ 1281930: tmp() });
  const mods = path.join(ctx.docs, 'My Games', 'Terraria', 'tModLoader', 'Mods');
  fs.mkdirSync(mods, { recursive: true });
  fs.writeFileSync(path.join(mods, 'enabled.json'), JSON.stringify(['CalamityMod']));
  const r = prepareBoss(ctx, '105600', 'Plantera');
  assert.strictEqual(r.launch, '1281930');
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(mods, 'enabled.json'), 'utf8')), ['CalamityMod', 'BossFall']);
  assert.strictEqual(fs.readFileSync(path.join(mods, 'BossFall.tmod'), 'utf8'), 'TMOD');
  const req = JSON.parse(fs.readFileSync(path.join(ctx.docs, 'My Games', 'Terraria', 'tModLoader', 'BossFall', 'request.json'), 'utf8'));
  assert.strictEqual(req.boss, 'Plantera');
  prepareBoss(ctx, '105600', 'Plantera'); // enabling twice doesn't duplicate
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(mods, 'enabled.json'), 'utf8')), ['CalamityMod', 'BossFall']);
});

test('Terraria: result reads result.json once', () => {
  const ctx = pc({ 1281930: tmp() });
  prepareBoss(ctx, '105600', 'Golem');
  fs.writeFileSync(path.join(ctx.docs, 'My Games', 'Terraria', 'tModLoader', 'BossFall', 'result.json'), JSON.stringify({ lost: 'Golem' }));
  assert.strictEqual(bossResult(ctx, '105600', 'Golem'), 'lost');
  assert.strictEqual(bossResult(ctx, '105600', 'Golem'), null);
  assert.strictEqual(exeOf('105600'), null); // the mod closes the game itself
});

test('setup: lists what is missing and installs mods only where the game is there', () => {
  const game = isaacDir(), ctx = pc({ 250900: game }); // Isaac yes, tModLoader no
  const get = id => setupStatus(ctx).find(g => g.appid === id).items;
  assert.strictEqual(get('250900')[0].ok, true);
  assert.strictEqual(get('105600')[0].ok, false);
  assert.strictEqual(get('250900')[1].ok, false);
  assert.deepStrictEqual(setupInstall(ctx), []);
  assert.strictEqual(get('250900')[1].ok, true);   // Isaac mod installed
  assert.strictEqual(get('105600')[1].ok, false);  // no tModLoader: nothing copied
  assert.ok(get('105600')[0].steam);               // offered through Steam
});

test('before a race: installs the missing mods and names what is still lacking', () => {
  const { setupCheck } = require('../src/prep.js');
  const game = isaacDir(), ctx = pc({ 250900: game, 440: tmp() });
  const wanted = [['250900', 'Isaac'], ['105600', 'Terraria'], ['440', 'No mod'], ['441', 'Absent']].map(([appid, name]) => ({ appid, name }));
  const missing = setupCheck(ctx, wanted);
  assert.deepStrictEqual(missing.map(m => m.appid), ['105600', '441']); // Isaac's mod was put in, REPENTOGON is optional
  assert.ok(fs.existsSync(path.join(game, 'mods', 'bossfall', 'main.lua')));
  assert.match(missing[0].what, /tModLoader/);
  assert.deepStrictEqual(setupCheck(ctx, wanted.slice(0, 1)), []);
});

test('Terraria launches normally while its mod is not built', () => {
  const ctx = pc({ 1281930: tmp() });
  fs.rmSync(path.join(ctx.modsSrc, 'terraria', 'BossFall.tmod'));
  assert.strictEqual(prepareBoss(ctx, '105600', 'Plantera'), null);
  assert.ok(!setupStatus(ctx).some(g => g.appid === '105600'));
});

test('syncKeys: tModLoader gets the player\'s Terraria binds, and ZQSD on AZERTY', () => {
  const d = tmp(), van = path.join(d, 'van.json'), tml = path.join(d, 'tml.json');
  const prof = (up, left, heal) => ({ 'Mouse And Keyboard': { Up: [up], Left: [left], Down: ['S'], QuickHeal: [heal] },
    'Mouse And Keyboard UI': { Up: [up, 'Up'], Left: [left, 'Left'] }, Gamepad: { QuickMount: ['A'] } });
  fs.writeFileSync(van, JSON.stringify({ 'Selected Profile': 'Custom', Custom: prof('W', 'A', 'F') }));
  fs.writeFileSync(tml, JSON.stringify({ 'Selected Profile': 'Redigit\'s Pick', Custom: prof('W', 'A', 'H'), 'Redigit\'s Pick': prof('W', 'A', 'H') }));
  syncKeys(van, tml, true);
  const j = JSON.parse(fs.readFileSync(tml, 'utf8'));
  assert.strictEqual(j['Selected Profile'], 'Custom');
  assert.deepStrictEqual(j.Custom['Mouse And Keyboard'], { Up: ['Z'], Left: ['Q'], Down: ['S'], QuickHeal: ['F'] }); // own heal key kept
  assert.deepStrictEqual(j.Custom['Mouse And Keyboard UI'], { Up: ['Z', 'Up'], Left: ['Q', 'Left'] });
  assert.deepStrictEqual(j.Custom.Gamepad, { QuickMount: ['A'] }); // gamepad untouched
  syncKeys(van, tml, false); // QWERTY: the player's binds as they are
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(tml, 'utf8')).Custom['Mouse And Keyboard'].Up, ['W']);
});

test('syncKeys keeps numbers exactly as written (tModLoader crashes on 0 instead of 0.0)', () => {
  const d = tmp(), van = path.join(d, 'van.json'), tml = path.join(d, 'tml.json');
  fs.writeFileSync(van, '{}');
  fs.writeFileSync(tml, '{"Custom": {"Last Launched Version": 279, "Settings": {"Deadzone": 0.0, "Other": 0.25, "Cd": 6}, "Mouse And Keyboard": {"Up": ["W"]}}}');
  syncKeys(van, tml, true);
  const txt = fs.readFileSync(tml, 'utf8');
  assert.match(txt, /"Deadzone": 0\.0,/);
  assert.match(txt, /"Other": 0\.25,/);
  assert.match(txt, /"Cd": 6\n/);
  assert.match(txt, /"Last Launched Version": 279,/);
  assert.deepStrictEqual(JSON.parse(txt).Custom['Mouse And Keyboard'].Up, ['Z']);
});

test('Cuphead: installs BepInEx + plugin, writes the request, reads the result once', () => {
  const game = tmp(); fs.writeFileSync(path.join(game, 'Cuphead.exe'), '');
  const ctx = pc({ 268910: game });
  const r = prepareBoss(ctx, '268910', 'The Devil');
  assert.match(r.msg, /The Devil/);
  assert.strictEqual(fs.readFileSync(path.join(game, 'winhttp.dll'), 'utf8'), 'PROXY');
  const plug = path.join(game, 'BepInEx', 'plugins', 'BossFall');
  assert.strictEqual(fs.readFileSync(path.join(plug, 'BossFall.dll'), 'utf8'), 'DLL');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(plug, 'request.json'), 'utf8')).boss, 'The Devil');
  fs.writeFileSync(path.join(plug, 'result.json'), JSON.stringify({ done: 'The Devil' }));
  assert.strictEqual(bossResult(ctx, '268910', 'The Devil'), 'won');
  assert.strictEqual(bossResult(ctx, '268910', 'The Devil'), null);
  assert.strictEqual(exeOf('268910'), null); // the plugin closes the game
});

test('one attempt = one seed: the same gear at every launch, another attempt draws again', () => {
  const { randOf, erRequest, dsrRequest, sekiroRequest } = require('../src/prep.js');
  const game = tmp(); fs.writeFileSync(path.join(game, 'Cuphead.exe'), '');
  const ctx = pc({ 268910: game });
  prepareBoss({ ...ctx, seed: 1234 }, '268910', 'The Devil');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(game, 'BepInEx', 'plugins', 'BossFall', 'request.json'), 'utf8')).seed, 1234);
  for (const make of [r => erRequest('Godrick the Grafted', r), r => dsrRequest('Taurus Demon', r), r => sekiroRequest('Gyoubu Oniwa', r)]) {
    const gear = seed => make(randOf({ seed })).split('\n').filter(l => !l.startsWith('until')).join('\n');
    assert.strictEqual(gear(7), gear(7));
    assert.ok(new Set([1, 2, 3, 4, 5, 6].map(gear)).size > 1);
  }
});

test('Cuphead: a BepInEx already there (player\'s own mods) is not overwritten', () => {
  const game = tmp(); fs.writeFileSync(path.join(game, 'Cuphead.exe'), '');
  fs.mkdirSync(path.join(game, 'BepInEx', 'core'), { recursive: true });
  fs.writeFileSync(path.join(game, 'BepInEx', 'core', 'BepInEx.dll'), 'THEIRS');
  prepareBoss(pc({ 268910: game }), '268910', 'King Dice');
  assert.strictEqual(fs.readFileSync(path.join(game, 'BepInEx', 'core', 'BepInEx.dll'), 'utf8'), 'THEIRS');
  assert.ok(!fs.existsSync(path.join(game, 'winhttp.dll')));
});

for (const [appid, mod] of [['268910', 'cuphead'], ['1030300', 'silksong'], ['311690', 'gungeon']]) test(`every ${mod} boss of the list is known to the plugin`, () => {
  const cs = fs.readFileSync(path.join(__dirname, '..', 'mods-src', mod, 'BossFall', 'Fights.cs'), 'utf8');
  const game = require('../src/bosses.json').find(g => String(g.appid) === appid);
  for (const b of game.bosses) assert.ok(cs.includes(`{ "${b}",`), b);
});

test('Silksong: same BepInEx setup, its own plugin and messages', () => {
  const game = tmp(); fs.writeFileSync(path.join(game, 'Hollow Knight Silksong.exe'), '');
  const ctx = pc({ 1030300: game });
  assert.match(prepareBoss(ctx, '1030300', 'Lace').msg, /Lace/);
  const plug = path.join(game, 'BepInEx', 'plugins', 'BossFall');
  assert.strictEqual(fs.readFileSync(path.join(plug, 'BossFall.dll'), 'utf8'), 'SILK');
  fs.writeFileSync(path.join(plug, 'result.json'), JSON.stringify({ lost: 'Lace' }));
  assert.strictEqual(bossResult(ctx, '1030300', 'Lace'), 'lost');
});

test('Hollow Knight: Godhome fights go through the plugin, the two story fights launch normally', () => {
  const game = tmp(); fs.writeFileSync(path.join(game, 'hollow_knight.exe'), '');
  const ctx = pc({ 367520: game });
  const cs = fs.readFileSync(path.join(__dirname, '..', 'mods-src', 'hollowknight', 'BossFall', 'Fights.cs'), 'utf8');
  for (const b of require('../src/bosses.json').find(g => g.appid === 367520).bosses) {
    const direct = cs.includes(`{ "${b}",`);
    assert.strictEqual(prepareBoss(ctx, '367520', b) !== null, direct, b);
  }
});

test('Enter the Gungeon: same BepInEx setup, its own plugin', () => {
  const game = tmp(); fs.writeFileSync(path.join(game, 'EtG.exe'), '');
  const ctx = pc({ 311690: game });
  assert.match(prepareBoss(ctx, '311690', 'Bullet King').msg, /Bullet King/);
  const plug = path.join(game, 'BepInEx', 'plugins', 'BossFall');
  assert.strictEqual(fs.readFileSync(path.join(plug, 'BossFall.dll'), 'utf8'), 'ETG');
  fs.writeFileSync(path.join(plug, 'result.json'), JSON.stringify({ done: 'Bullet King' }));
  assert.strictEqual(bossResult(ctx, '311690', 'Bullet King'), 'won');
});

test('findInstallDir finds a game in a second Steam library', () => {
  const root = tmp(), lib = tmp();
  fs.mkdirSync(path.join(root, 'steamapps'));
  fs.writeFileSync(path.join(root, 'steamapps', 'libraryfolders.vdf'), `"libraryfolders" { "1" { "path" "${lib.replace(/\\/g, '\\\\')}" } }`);
  fs.mkdirSync(path.join(lib, 'steamapps', 'common', 'Isaac'), { recursive: true });
  fs.writeFileSync(path.join(lib, 'steamapps', 'appmanifest_250900.acf'), '"AppState" { "installdir" "Isaac" }');
  assert.strictEqual(findInstallDir(250900, root), path.join(lib, 'steamapps', 'common', 'Isaac'));
  assert.strictEqual(findInstallDir(1, root), null);
});

test('MH World: weapon class, then 3 random sets (weapon, armor, jewels) for the boss, worn by the mod', () => {
  const { mhwLoadout, mhwWeapons, mhwRarity, MHW_QUESTS, drawGear, pickGear } = require('../src/prep.js');
  const MHW = require('../src/mhw.json'), bosses = require('../src/bosses.json').find(g => g.appid === 582010).bosses;
  const game = tmp(), modsSrc = tmp(), PARTS = ['head', 'chest', 'gloves', 'waist', 'legs'];
  fs.mkdirSync(path.join(modsSrc, 'mhw'));
  fs.writeFileSync(path.join(modsSrc, 'mhw', 'dinput8.dll'), 'BOSSFALL for Monster Hunter: World');
  const byHand = prepareBoss({ ...pc(), modsSrc, gameDir: () => null }, '582010', 'Teostra'); // game folder unknown
  assert.ok(byHand.manual && !byHand.inGame);
  assert.strictEqual(byHand.classes.length, 14);

  for (const boss of bosses) for (let cls = 0; cls < 14; cls++) {
    const b = MHW.bosses[boss], fair = mhwWeapons(boss, cls);
    assert.ok(fair.length >= 3, `${boss} ${cls}: ${fair.length}`);
    for (const w of fair) assert.ok(cls > 10 || w.sharp >= (b.cap > 8 ? 5 : 4), `${boss}: ${w.name} would bounce`);
    assert.ok(MHW_QUESTS[boss]?.length === 3, boss);
    for (const w of fair) assert.ok(!w.el || b.weak.includes(w.el), w.name);
    if (boss === 'Alatreon') for (const w of fair) assert.ok(['ice', 'water'].includes(w.el) && (cls < 12 || w.freeze >= 3), w.name); // its Judgment needs element damage
    const { set, show } = mhwLoadout(boss, cls);
    assert.strictEqual(set.length, 25);
    assert.ok([show.weapon, ...show.armor].every(x => /^https:/.test(x.img)));
    const items = [MHW.weapons.find(w => w.cls === cls && w.id === set[1]), ...PARTS.map((t, k) => MHW.pieces.find(p => p.type === t && p.id === set[2 + k]))];
    items.forEach((it, k) => {
      if (k) assert.ok(b.elements.every(e => it.res[e] >= 0), it.name); // never weak to the boss
      for (let j = 0; j < 3; j++) { // every slot filled, by a jewel that fits
        const id = set[7 + 3 * k + j];
        assert.strictEqual(id === -1, !it.slots[j]);
        if (id !== -1) assert.ok(MHW.jewels.find(x => x.id === id).slot <= it.slots[j]);
      }
    });
    if (cls !== 11) assert.ok(!show.jewels.some(j => j.skill === 'Bow Charge Plus')); // no jewel for another weapon
  }
  for (let i = 0; i < 50; i++) { // the first jewel guards against the boss
    const j = mhwLoadout('Teostra', 0).show.jewels[0];
    if (j) assert.match(j.name, /^(Fire Res Jewel|Antiblast Jewel)/);
  }

  // with the game installed: the mod gets the set that was picked
  fs.writeFileSync(path.join(game, 'MonsterHunterWorld.exe'), '');
  const ctx = { ...pc(), modsSrc, gameDir: () => game };
  assert.ok(prepareBoss(ctx, '582010', 'Fatalis').inGame);
  // Iceborne without the HD texture pack (960781, once taken for Iceborne): nothing is missing
  const lib = tmp(), world = path.join(lib, 'steamapps', 'common', 'Monster Hunter World');
  fs.mkdirSync(world, { recursive: true }); fs.writeFileSync(path.join(world, 'MonsterHunterWorld.exe'), '');
  fs.writeFileSync(path.join(lib, 'steamapps', 'appmanifest_582010.acf'), '"582011"');
  assert.deepStrictEqual(setupCheck({ ...ctx, gameDir: () => world }, [{ appid: '582010', name: 'MHW' }]), []);
  // cancelled and opened again: the same gear for this attempt, even after a look at another class; a new attempt draws again
  const kept = drawGear(ctx, '582010', 'Fatalis', 9, 'try 1'), other = drawGear(ctx, '582010', 'Fatalis', 0, 'try 1');
  assert.deepStrictEqual(drawGear(ctx, '582010', 'Fatalis', 9, 'try 1'), kept);
  pickGear(ctx, '582010', 'Fatalis', 2);
  assert.strictEqual(+fs.readFileSync(path.join(game, 'BossFall', 'request.txt'), 'utf8').match(/^set 9 (\d+)/m)[1], MHW.weapons.find(w => w.cls === 9 && w.name === kept[2].weapon.name).id);
  assert.deepStrictEqual(drawGear(ctx, '582010', 'Fatalis', 0, 'try 1'), other);
  assert.notDeepStrictEqual(drawGear(ctx, '582010', 'Fatalis', 9, 'try 2'), kept);
  const choices = drawGear(ctx, '582010', 'Fatalis', 9);
  assert.strictEqual(new Set(choices.map(c => c.weapon.name)).size, 3);
  pickGear(ctx, '582010', 'Fatalis', 1);
  const request = fs.readFileSync(path.join(game, 'BossFall', 'request.txt'), 'utf8'), result = path.join(game, 'BossFall', 'result.json');
  assert.match(request, /^quest 51612 101 0$/m);
  fs.writeFileSync(result, '{"done":"Fatalis"}');
  assert.strictEqual(bossResult(ctx, '582010', 'Fatalis'), 'won');
  fs.writeFileSync(result, '{"lost":"Fatalis"}');
  assert.strictEqual(prepareBoss(ctx, '582010', 'Fatalis').manual, false); // an old result is never read
  assert.strictEqual(bossResult(ctx, '582010', 'Fatalis'), null);
  drawGear(ctx, '582010', 'Fatalis', 9);
  const set = request.match(/^set (.+)$/m)[1].split(' ').map(Number);
  assert.strictEqual(set[0], 9);
  assert.strictEqual(MHW.weapons.find(w => w.cls === 9 && w.id === set[1]).name, choices[1].weapon.name);
  fs.writeFileSync(path.join(game, 'dinput8.dll'), 'another mod'); // never replaced: gear by hand
  assert.strictEqual(prepareBoss(ctx, '582010', 'Fatalis').inGame, false);
  assert.strictEqual(fs.readFileSync(path.join(game, 'dinput8.dll'), 'utf8'), 'another mod');
});

test('Elden Ring: request for the DLL, a fresh .bf2 copy, the real save untouched', () => {
  const { erRequest } = require('../src/prep.js');
  const er = require('../src/eldenring.json');
  const bosses = require('../src/bosses.json').find(g => g.appid === 1245620).bosses;
  for (const b of bosses) assert.ok(er.bosses[b], 'no Elden Ring data for ' + b);
  const req = erRequest('Margit, the Fell Omen', () => 0);
  assert.match(req, /^warp 10002951$/m);
  assert.match(req, /^done 10000850$/m);
  assert.match(req, /^char 30 2 5$/m); // Margit: RL 30, flasks +2, 5 charges
  assert.match(req, /^flag 61100 1$/m); // ALWAYS_TRUE flags stay on
  assert.strictEqual(req.match(/^item /gm).length, 6); // 4 armour pieces, 2 talismans
  const w = erRequest('Margit, the Fell Omen').match(/^weapon 0x[0-9a-f]+ 1 \d+$/gm); // candidates the mod filters by stats
  assert.ok(w.length >= 2 && w.length <= 12 && new Set(w).size === w.length, 'weapon candidates: ' + w.length);

  const game = tmp(), appData = tmp();
  fs.mkdirSync(path.join(game, 'Game'));
  fs.writeFileSync(path.join(game, 'Game', 'eldenring.exe'), 'EXE');
  const save = path.join(appData, 'EldenRing', '7656');
  fs.mkdirSync(save, { recursive: true });
  fs.writeFileSync(path.join(save, 'ER0000.sl2'), 'REAL');
  const ctx = { ...pc({ 1245620: game }), appData };
  fs.mkdirSync(path.join(ctx.modsSrc, 'eldenring'));
  fs.writeFileSync(path.join(ctx.modsSrc, 'eldenring', 'BossFall.dll'), 'DLL');
  const r = prepareBoss(ctx, '1245620', 'Godrick the Grafted');
  const f = path.join(game, 'Game', 'BossFall');
  assert.strictEqual(fs.readFileSync(path.join(save, 'ER0000.sl2'), 'utf8'), 'REAL');
  assert.strictEqual(fs.readFileSync(path.join(save, 'ER0000.bf2'), 'utf8'), 'REAL');
  assert.match(fs.readFileSync(path.join(f, 'request.txt'), 'utf8'), /^boss Godrick the Grafted$/m);
  assert.match(fs.readFileSync(path.join(f, 'config_eldenring.toml'), 'utf8'), /BossFall\.dll/);
  assert.deepStrictEqual(r.run.args.slice(0, 2), ['-t', 'er']);
  assert.strictEqual(prepareBoss(ctx, '1245620', 'Not a boss'), null);
});

test('Nightreign: every Nightfarer gets weapons of their kind, a fresh .bf2 copy, the real save untouched', () => {
  const { nrRequest, nightreign } = require('../src/prep.js');
  const NR = require('../src/nightreign.json');
  assert.deepStrictEqual(NR.bosses, require('../src/bosses.json').find(g => g.appid === 2622380).bosses); // their order is the game's number
  NR.heroes.forEach((h, n) => { for (let i = 0; i < 100; i++) {
    const w = [...nrRequest(NR.bosses[i % 8], n).matchAll(/^weapon (\d) (\d+)$/gm)];
    assert.strictEqual(w.length, Object.keys(h.hands).length);
    assert.strictEqual(new Set(w.map(m => m[2])).size, w.length, 'same weapon twice');
    for (const [, slot, id] of w) assert.ok(h.hands[slot].includes(Math.floor(id / 1e6)), `${h.en} ${id}`);
    assert.ok(w.some(m => NR.legendary.includes(+m[2])), `${h.en}: no legendary weapon`);
  } });
  assert.strictEqual(nrRequest('Not a boss', 0), null);

  const lib = tmp(), game = path.join(lib, 'steamapps', 'common', 'NR'), appData = tmp(), boss = 'Heolstor the Nightlord';
  fs.mkdirSync(path.join(game, 'Game'), { recursive: true });
  const exe = Buffer.alloc(4096); exe.writeUInt32LE(0x100, 0x3c); exe.writeUInt32LE(NR.stamp, 0x108);
  fs.writeFileSync(path.join(game, 'Game', 'nightreign.exe'), exe);
  const save = path.join(appData, 'Nightreign', '7656');
  const ctx = { ...pc({ 2622380: game }), appData };
  fs.mkdirSync(path.join(ctx.modsSrc, 'nightreign'), { recursive: true });
  for (const f of ['BossFall.dll', 'BossFallLauncher.exe']) fs.writeFileSync(path.join(ctx.modsSrc, 'nightreign', f), 'X');
  assert.strictEqual(prepareBoss(ctx, '2622380', boss).classes.length, 8);
  fs.writeFileSync(path.join(lib, 'steamapps', 'appmanifest_2622380.acf'), `"dlcappid" "${NR.dlc}"`);
  assert.strictEqual(prepareBoss(ctx, '2622380', boss).classes.length, 10);
  assert.throws(() => nightreign.pick(ctx, boss, 0)); // no save yet
  fs.mkdirSync(save, { recursive: true });
  fs.writeFileSync(path.join(save, 'NR0000.sl2'), 'REAL');
  const r = nightreign.pick(ctx, boss, 7), f = path.join(game, 'Game', 'BossFall');
  assert.strictEqual(fs.readFileSync(path.join(save, 'NR0000.sl2'), 'utf8'), 'REAL');
  assert.strictEqual(fs.readFileSync(path.join(save, 'NR0000.bf2'), 'utf8'), 'REAL');
  assert.match(fs.readFileSync(path.join(f, 'request.txt'), 'utf8'), /^night 7\nhero 8$/m);
  assert.strictEqual(r.run.file, path.join(f, 'BossFallLauncher.exe'));
  fs.writeFileSync(path.join(f, 'result.json'), JSON.stringify({ lost: boss }));
  assert.strictEqual(nightreign.result(ctx, boss), 'lost');
  exe.writeUInt32LE(1, 0x108); fs.writeFileSync(path.join(game, 'Game', 'nightreign.exe'), exe);
  assert.throws(() => prepareBoss(ctx, '2622380', boss), /1\.3\.3/); // the game was updated
});

test('Dark Souls Remastered: needs a save, copies it, never replaces another dinput8 mod', () => {
  const { dsrRequest } = require('../src/prep.js');
  const bosses = require('../src/bosses.json').find(g => g.appid === 570940).bosses;
  const DSR = require('../src/darksouls.json');
  for (const b of bosses) for (let i = 0; i < 200; i++) {
    const req = dsrRequest(b); // always gear the character can use, light enough to roll
    assert.ok(req, 'no Dark Souls data for ' + b);
    const [, end, str, dex] = req.match(/^char \d+ \d+ (\d+) (\d+) (\d+)/m).map(Number);
    const worn = [...req.matchAll(/^equip (\d+) 0x0 (\d+)$/gm)].map(m => (m[1] === '0' ? DSR.shields : DSR.weapons).find(w => +m[2] >= w[0] && +m[2] <= w[0] + w[1]));
    const set = DSR.sets.find(s => req.includes(`equip 8 0x10000000 ${s.ids[0]}\n`));
    assert.strictEqual(worn.length, 3);
    for (const w of worn) assert.ok(w[3] <= str && w[4] <= dex, b);
    assert.ok(worn.reduce((t, w) => t + w[2], set.w) <= (40 + end) / 2 + 0.01, b);
  }
  assert.match(dsrRequest('Four Kings'), /^equip 13 0x20000000 138$/m); // Covenant of Artorias
  for (const [n, e] of [['Taurus Demon', '1 5'], ['Ornstein and Smough', '3 10'], ['Bed of Chaos', '6 10'], ['Knight Artorias', '6 15'], ['Gwyn, Lord of Cinder', '7 15']]) assert.match(dsrRequest(n), new RegExp(`^estus ${e}$`, 'm'));
  for (let i = 0; i < 300; i++) assert.doesNotMatch(dsrRequest('Gwyn, Lord of Cinder'), /^equip 1[34] 0x20000000 (116|138|150)$/m); // half HP, useless, double damage
  for (const [n, b] of Object.entries(DSR.bosses)) assert.ok(b.bonfire % 1000 !== 950 || n === 'Bed of Chaos', n + ': bonfire inside the arena, it wakes the boss');
  const game = tmp();
  fs.writeFileSync(path.join(game, 'DarkSoulsRemastered.exe'), 'EXE');
  const ctx = pc({ 570940: game });
  fs.mkdirSync(path.join(ctx.modsSrc, 'darksouls'));
  fs.writeFileSync(path.join(ctx.modsSrc, 'darksouls', 'dinput8.dll'), 'BOSSFALL for Dark Souls');
  assert.throws(() => prepareBoss(ctx, '570940', 'Taurus Demon'), /Steam n.est pas ouvert/);
  const save = path.join(ctx.docs, 'NBGI', 'DARK SOULS REMASTERED', '1234');
  fs.mkdirSync(save, { recursive: true });
  fs.writeFileSync(path.join(save, 'DRAKS0005.sl2'), 'REAL');
  prepareBoss(ctx, '570940', 'Taurus Demon');
  assert.strictEqual(fs.readFileSync(path.join(save, 'DRAKS0005.sl2'), 'utf8'), 'REAL');
  assert.strictEqual(fs.readFileSync(path.join(save, 'DRAKS0005.bf2'), 'utf8'), 'REAL');
  assert.match(fs.readFileSync(path.join(game, 'BossFall', 'request.txt'), 'utf8'), /^bonfire 1012962$/m);
  fs.writeFileSync(path.join(game, 'dinput8.dll'), 'SOMEONE ELSE');
  assert.throws(() => prepareBoss(ctx, '570940', 'Taurus Demon'), /autre mod/);
  assert.strictEqual(fs.readFileSync(path.join(game, 'dinput8.dll'), 'utf8'), 'SOMEONE ELSE');
});

test('Sekiro: every boss has its own reflection, three different tools; the real save is only copied', () => {
  const { sekiroRequest } = require('../src/prep.js');
  const bosses = require('../src/bosses.json').find(g => g.appid === 814380).bosses;
  const SEK = require('../src/sekiro.json');
  for (const b of bosses) for (let i = 0; i < 100; i++) {
    const req = sekiroRequest(b);
    assert.ok(req, 'no Sekiro data for ' + b);
    const eq = [...req.matchAll(/^equip (\d) (\d+)$/gm)].map(m => [+m[1], +m[2]]);
    assert.deepStrictEqual(eq.map(e => e[0]), [1, 0, 2, 4]);
    assert.ok(SEK.arts.some(a => a[0] === eq[0][1] && a[1] <= SEK.bosses[b].tier), b);
    assert.strictEqual(new Set(eq.slice(1).map(e => SEK.tools.findIndex(f => f.flat().includes(e[1])))).size, 3);
    for (const [, id] of eq) assert.ok(req.includes(`item 0 ${id} 1\n`), 'equipped but not given: ' + id);
  }
  assert.strictEqual(new Set(bosses.map(b => SEK.bosses[b].done)).size, bosses.length);
  assert.strictEqual(new Set(bosses.map(b => SEK.bosses[b].row)).size, bosses.length);
  const game = tmp();
  fs.writeFileSync(path.join(game, 'sekiro.exe'), 'EXE');
  const ctx = { ...pc({ 814380: game }), appData: tmp() };
  fs.mkdirSync(path.join(ctx.modsSrc, 'sekiro'));
  fs.writeFileSync(path.join(ctx.modsSrc, 'sekiro', 'dinput8.dll'), 'BOSSFALL for Sekiro');
  assert.throws(() => prepareBoss(ctx, '814380', 'Gyoubu Oniwa'), /Steam n.est pas ouvert/);
  const save = path.join(ctx.appData, 'Sekiro', '1234');
  fs.mkdirSync(save, { recursive: true });
  fs.writeFileSync(path.join(save, 'S0000.sl2'), 'REAL');
  const { run } = prepareBoss(ctx, '814380', 'Gyoubu Oniwa');
  assert.deepStrictEqual([run.file, run.env.SteamAppId], [path.join(game, 'sekiro.exe'), '814380']); // not through Steam, which asks "game or artbook?"
  assert.strictEqual(fs.readFileSync(path.join(save, 'S0000.sl2'), 'utf8'), 'REAL');
  assert.strictEqual(fs.readFileSync(path.join(save, 'S0000.bf2'), 'utf8'), 'REAL');
  const req = () => fs.readFileSync(path.join(game, 'BossFall', 'request.txt'), 'utf8');
  assert.match(req(), /^reflection 1$/m);
  assert.doesNotMatch(req(), /noachievements/);
  prepareBoss({ ...ctx, noAchievements: true }, '814380', 'Gyoubu Oniwa'); // Settings: achievements off
  assert.match(req(), /^noachievements$/m);
  fs.writeFileSync(path.join(game, 'dinput8.dll'), 'SOMEONE ELSE');
  assert.throws(() => prepareBoss(ctx, '814380', 'Gyoubu Oniwa'), /autre mod/);
  assert.strictEqual(fs.readFileSync(path.join(game, 'dinput8.dll'), 'utf8'), 'SOMEONE ELSE');
});

test('health bar: a half-written or empty hp.txt is ignored', () => {
  const { readHp } = require('../src/hpbar.js'), f = path.join(tmp(), 'hp.txt');
  assert.strictEqual(readHp(f), null);
  for (const bad of ['', '100 200 0 0 19', '0 0 0 0 1920 1080 1 5 .']) { fs.writeFileSync(f, bad); assert.strictEqual(readHp(f), null, bad); }
  fs.writeFileSync(f, '100 200 -1920 0 1920 1080 0 5 .');
  assert.deepStrictEqual(readHp(f), { hp: 100, max: 200, x: -1920, y: 0, width: 1920, height: 1080, front: false, pid: 5 });
});

test('no save: a character is lent, signed with the SteamID; the player\'s own save is used as soon as it holds a character', () => {
  const { GAMES, starter, entries, crypt, hasCharacter, copySaves } = require('../src/starter.js'), md5 = b => require('crypto').createHash('md5').update(b).digest('hex');
  const steamId = '76561197960265729';
  for (const game of Object.keys(GAMES)) {
    const G = GAMES[game], file = starter(game, steamId), e = entries(file, G), root = tmp(), to = path.join(root, steamId, G.file.replace('.sl2', '.bf2'));
    for (const [i, at] of G.ids) assert.strictEqual(String(crypt(e[i], G, false).readBigUInt64LE(at)), steamId, game);
    for (const x of e) {
      if (G.inside) { const d = crypt(x, G, false), end = 4 + d.readUInt32LE(0) - 16; assert.strictEqual(md5(d.subarray(4, end)), d.toString('hex', end, end + 16)); }
      else assert.strictEqual(md5(Buffer.concat([x.head.subarray(16), x.data])), x.head.toString('hex', 0, 16), game);
    }
    assert.strictEqual(copySaves(game, root, { steamId: null }), null);
    assert.strictEqual(copySaves(game, root, { steamId }), true);
    assert.ok(fs.readFileSync(to).equals(file));
    // a save file with only empty slots counts as none; with a character it is the one copied
    const sl2 = path.join(root, steamId, G.file), empty = Buffer.from(file);
    entries(empty, G).slice(0, 10).forEach((x, i) => { if (!i) entries(empty, G)[1].data.copy(x.data), entries(empty, G)[1].head.copy(x.head); });
    fs.writeFileSync(sl2, empty); assert.ok(!hasCharacter(empty, game), game);
    assert.strictEqual(copySaves(game, root, { steamId }), true);
    const own = Buffer.concat([file, Buffer.from('mine')]); fs.writeFileSync(sl2, own);
    assert.strictEqual(copySaves(game, root, { steamId }), false);
    assert.ok(fs.readFileSync(to).equals(own) && fs.readFileSync(sl2).equals(own));
  }
});

test('Monster Hunter: World: a hunter is lent, but the game must have been opened once (its first screens ask for a consent)', () => {
  const { mhw } = require('../src/prep.js'), { unpack } = require('../src/starter.js'), h = unpack('mhw');
  assert.ok(h.length === 0x26CC00 && h[0x38] === 1); // what the mod reads: one hunter, created
  const steamRoot = tmp(), steamId = '76561197960265729', dir = path.join(steamRoot, 'userdata', '1', '582010', 'remote');
  assert.strictEqual(mhw.opened({ steamRoot, steamId }), false);
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'SAVEDATA1000'), '');
  assert.strictEqual(mhw.opened({ steamRoot, steamId }), true);
  assert.strictEqual(mhw.opened({ steamRoot, steamId: null }), true); // unknown account: not a reason to refuse
});

test('Monster Hunter: World: exclusive fullscreen becomes borderless for the health bar, nothing else changes', () => {
  const { mhw } = require('../src/prep.js'), d = tmp(), f = path.join(d, 'graphics_option.ini');
  mhw.borderless(d); assert.ok(!fs.existsSync(f)); // no settings yet
  for (const [was, now] of [['Fullscreen', 'Borderless'], ['FullScreen', 'Borderless'], ['Windowed', 'Windowed'], ['Borderless', 'Borderless']]) {
    const ini = m => `[GraphicsOption]\r\nScreenMode=${m}\r\nResolution=1920x1080\r\n`;
    fs.writeFileSync(f, ini(was)); mhw.borderless(d);
    assert.strictEqual(fs.readFileSync(f, 'utf8'), ini(now));
  }
});

test('currentSteamId: the account signed in, else the most recent one', () => {
  const { currentSteamId } = require('../src/steam.js'), root = tmp();
  assert.strictEqual(currentSteamId(root, 1), '76561197960265729');
  assert.strictEqual(currentSteamId(root, 0), null);
  fs.mkdirSync(path.join(root, 'config'));
  fs.writeFileSync(path.join(root, 'config', 'loginusers.vdf'), '"users"\n{\n"76561197960265730"\n{\n"MostRecent" "0"\n}\n"76561197960265731"\n{\n"MostRecent" "1"\n}\n}');
  assert.strictEqual(currentSteamId(root, 0), '76561197960265731');
});
