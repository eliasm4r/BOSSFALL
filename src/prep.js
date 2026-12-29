// "Start in front of the boss" for games driven by a mod. Per game:
//  - install(): put our mod in place (also used by the "Installer" button),
//  - prepare(boss): install, then tell the mod which boss to set up,
//  - result(boss): 'won' / 'lost' once the mod reported the fight, else null.
// ctx = { gameDir(appid) -> folder or null, docs: the user's Documents folder, modsSrc: our shipped mods }.
const fs = require('fs');
const path = require('path');
const { tr } = require('./tr.js');

// fs.cpSync copies nothing out of app.asar (packaged app), so folders are walked here.
function copyTree(src, dst, keep = () => true) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (!keep(s)) continue;
    if (e.isDirectory()) copyTree(s, d, keep); else fs.copyFileSync(s, d);
  }
}

// The request only counts for a game launched from BOSSFALL: past this delay, a normal launch stays normal.
const VALID_S = 15 * 60;
// noAchievements (Settings): the mods then keep the game from unlocking Steam achievements during the fight.
const request = (boss, ctx) => JSON.stringify({ boss, until: Math.floor(Date.now() / 1000) + VALID_S, ...(ctx.seed && { seed: ctx.seed }), ...(ctx.noAchievements && { noAchievements: 1 }) });
// ctx.seed: one number per attempt, so a game closed and started again gives the same gear (mulberry32).
const randOf = ({ seed }) => seed ? () => {
  let t = seed = (seed + 0x6D2B79F5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
} : Math.random;
const noAch = ctx => ctx.noAchievements ? 'noachievements\n' : ''; // same, for the native mods

// Does Steam say this DLC is installed? null when its file about the game cannot be read (game outside Steam's folders).
function hasDlc(dir, appid, dlc) {
  try { return fs.readFileSync(path.join(dir, '..', '..', `appmanifest_${appid}.acf`), 'utf8').includes(`"${dlc}"`); } catch { return null; }
}

// Reads {"done": boss} / {"lost": boss} from a file the mod wrote, and consumes it.
function readResult(file, boss) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    const r = j.done === boss ? 'won' : j.lost === boss ? 'lost' : null;
    if (r) fs.rmSync(file);
    return r;
  } catch { return null; }
}

const isaac = {
  name: 'The Binding of Isaac',
  exe: 'isaac-ng.exe', // closed by the app once the fight is over
  dir(ctx) {
    const d = ctx.gameDir('250900');
    if (!d || !fs.existsSync(path.join(d, 'mods'))) throw new Error(tr('Dossier d\'Isaac introuvable : choisis isaac-ng.exe via le bouton « Boss » du jeu.', 'Isaac folder not found: pick isaac-ng.exe with the game\'s “Bosses” button.'));
    return d;
  },
  status(ctx) {
    let d = null;
    try { d = this.dir(ctx); } catch {}
    return [
      { label: tr('Jeu trouvé', 'Game found'), ok: !!d },
      { label: 'Mod BOSSFALL', ok: !!d && fs.existsSync(path.join(d, 'mods', 'bossfall', 'main.lua')), auto: true },
      { label: tr('REPENTOGON (persos tainted)', 'REPENTOGON (tainted characters)'), ok: !!d && fs.existsSync(path.join(d, 'Repentogon')), optional: true, url: 'https://repentogon.com/' },
    ];
  },
  install(ctx) {
    copyTree(path.join(ctx.modsSrc, 'isaac'), path.join(this.dir(ctx), 'mods', 'bossfall'));
  },
  prepare(ctx, boss) {
    this.install(ctx);
    // Isaac reads a mod's data from data/<directory in metadata.xml>/saveN.dat, N = the save slot in use.
    const dataDir = path.join(this.dir(ctx), 'data', 'bossfall');
    fs.mkdirSync(dataDir, { recursive: true });
    for (const n of [1, 2, 3]) fs.writeFileSync(path.join(dataDir, `save${n}.dat`), request(boss, ctx));
    return { msg: tr(`Lance une NOUVELLE partie : tu arriveras devant ${boss} avec des objets aléatoires.`, `Start a NEW run: you will arrive in front of ${boss} with random items.`) };
  },
  result(ctx, boss) {
    let d;
    try { d = this.dir(ctx); } catch { return null; }
    let res = null;
    for (const n of [1, 2, 3]) res = readResult(path.join(d, 'data', 'bossfall', `save${n}.dat`), boss) || res;
    return res;
  },
};

// Keybinds of tModLoader: the player's own Terraria binds, and ZQSD instead of WASD on an AZERTY keyboard.
// Rewritten before every launch: on some PCs the game can't save its settings (OneDrive / protected Documents).
// Numbers keep their exact text (0.0 stays 0.0): tModLoader crashes reading an int where it expects a float.
const readJson = f => {
  try { return JSON.parse(fs.readFileSync(f, 'utf8'), (k, v, c) => (typeof v === 'number' && c?.source ? '\u0001' + c.source : v)); } catch { return null; }
};
const writeJson = (f, j) => fs.writeFileSync(f, JSON.stringify(j, null, 2).replace(/"\\u0001([^"]*)"/g, '$1'));
const KB = ['Mouse And Keyboard', 'Mouse And Keyboard UI'];
function syncKeys(vanillaFile, tmlFile, azerty) {
  const tml = readJson(tmlFile), van = readJson(vanillaFile);
  if (!tml) return; // first launch: the game writes its defaults, we fix them next time
  for (const [name, prof] of Object.entries(tml)) {
    for (const mode of KB) {
      const binds = prof?.[mode];
      if (!binds || typeof binds !== 'object') continue;
      const mine = van?.[name]?.[mode];
      if (mine) for (const k of Object.keys(binds)) if (Array.isArray(mine[k])) binds[k] = mine[k];
      if (azerty) {
        const swap = (k, from, to) => { if (Array.isArray(binds[k])) binds[k] = binds[k].map(x => (x === from ? to : x)); };
        swap('Up', 'W', 'Z'); swap('Left', 'A', 'Q');
      }
    }
  }
  if (van?.['Selected Profile']) tml['Selected Profile'] = van['Selected Profile'];
  writeJson(tmlFile, tml);
}

// Terraria runs through tModLoader (free on Steam for Terraria owners): its saves are separate from vanilla's.
const TML = '1281930';
const terraria = {
  name: 'Terraria (tModLoader)',
  save: ctx => path.join(ctx.docs, 'My Games', 'Terraria', 'tModLoader'),
  status(ctx) {
    const mods = path.join(this.save(ctx), 'Mods');
    return [
      { label: tr('tModLoader installé', 'tModLoader installed'), ok: !!ctx.gameDir(TML), steam: TML },
      { label: 'Mod BOSSFALL', ok: fs.existsSync(path.join(mods, 'BossFall.tmod')) && this.enabled(ctx).includes('BossFall'), auto: true },
    ];
  },
  enabled(ctx) {
    try { return JSON.parse(fs.readFileSync(path.join(this.save(ctx), 'Mods', 'enabled.json'), 'utf8')); } catch { return []; }
  },
  install(ctx) {
    const mods = path.join(this.save(ctx), 'Mods');
    fs.mkdirSync(mods, { recursive: true });
    fs.copyFileSync(path.join(ctx.modsSrc, 'terraria', 'BossFall.tmod'), path.join(mods, 'BossFall.tmod'));
    const on = this.enabled(ctx); // keep the player's other mods enabled
    if (!on.includes('BossFall')) fs.writeFileSync(path.join(mods, 'enabled.json'), JSON.stringify([...on, 'BossFall'], null, 2));
  },
  prepare(ctx, boss) {
    if (!ctx.gameDir(TML)) throw new Error(tr('tModLoader n\'est pas installé : clique sur « Installer » en bas à droite de l\'accueil.', 'tModLoader is not installed: click “Install” at the bottom right of the home screen.'));
    this.install(ctx);
    syncKeys(path.join(ctx.docs, 'My Games', 'Terraria', 'input profiles.json'), path.join(this.save(ctx), 'input profiles.json'), ctx.azerty);
    const dir = path.join(this.save(ctx), 'BossFall');
    fs.mkdirSync(dir, { recursive: true });
    fs.rmSync(path.join(dir, 'result.json'), { force: true });
    fs.writeFileSync(path.join(dir, 'request.json'), request(boss, ctx));
    return { msg: tr(`tModLoader se lance : ne touche à rien, ${boss} arrive tout seul (la 1re fois, le monde se génère, ~1 min).`, `tModLoader is starting: don't touch anything, ${boss} comes on its own (the first time, the world generates, ~1 min).`), launch: TML };
  },
  result(ctx, boss) {
    return readResult(path.join(this.save(ctx), 'BossFall', 'result.json'), boss);
  },
};

// Cuphead: BepInEx (shipped in src/mods/bepinex) + our plugin, which loads the fight and blocks saving.
// BepInEx games (Unity): the plugin reads request.json, starts the fight and writes result.json.
// An existing BepInEx (the player's own mods) is kept as is: only installed when missing.
// notDirect: bosses the plugin cannot load, launched normally.
const bepinex = (name, appid, exe, mod, msg, notDirect = []) => {
  const g = {
    name,
    dir(ctx) {
      const d = ctx.gameDir(String(appid));
      if (!d || !fs.existsSync(path.join(d, exe))) throw new Error(tr(`Dossier de ${name} introuvable : choisis ${exe} via le bouton « Boss » du jeu.`, `${name} folder not found: pick ${exe} with the game's “Bosses” button.`));
      return d;
    },
    plugin: ctx => path.join(g.dir(ctx), 'BepInEx', 'plugins', 'BossFall'),
    status(ctx) {
      let d = null;
      try { d = g.dir(ctx); } catch {}
      return [
        { label: tr('Jeu trouvé', 'Game found'), ok: !!d },
        { label: tr('BepInEx (chargeur de mods)', 'BepInEx (mod loader)'), ok: !!d && fs.existsSync(path.join(d, 'BepInEx', 'core', 'BepInEx.dll')), auto: true },
        { label: 'Mod BOSSFALL', ok: !!d && fs.existsSync(path.join(d, 'BepInEx', 'plugins', 'BossFall', 'BossFall.dll')), auto: true },
      ];
    },
    install(ctx) {
      const d = g.dir(ctx);
      if (!fs.existsSync(path.join(d, 'BepInEx', 'core', 'BepInEx.dll'))) copyTree(path.join(ctx.modsSrc, 'bepinex'), d, f => path.basename(f) !== 'README.txt');
      fs.mkdirSync(g.plugin(ctx), { recursive: true });
      fs.copyFileSync(path.join(ctx.modsSrc, mod, 'BossFall.dll'), path.join(g.plugin(ctx), 'BossFall.dll'));
    },
    prepare(ctx, boss) {
      if (notDirect.includes(boss)) return null;
      g.install(ctx);
      fs.rmSync(path.join(g.plugin(ctx), 'result.json'), { force: true });
      fs.writeFileSync(path.join(g.plugin(ctx), 'request.json'), request(boss, ctx));
      return { msg: msg(boss) };
    },
    result(ctx, boss) {
      try { return readResult(path.join(g.plugin(ctx), 'result.json'), boss); } catch { return null; }
    },
  };
  return g;
};

const cuphead = bepinex('Cuphead', 268910, 'Cuphead.exe', 'cuphead',
  boss => tr(`Cuphead se lance : appuie sur une touche à l'écran titre, le combat contre ${boss} démarre tout seul (ta sauvegarde n'est pas touchée).`, `Cuphead is starting: press a key on the title screen, the fight against ${boss} starts on its own (your save is not touched).`));
const silksong = bepinex('Hollow Knight: Silksong', 1030300, 'Hollow Knight Silksong.exe', 'silksong',
  boss => tr(`Silksong se lance : à l'écran titre, la partie démarre toute seule devant ${boss} (ta sauvegarde n'est pas touchée). Si la victoire n'est pas détectée, clique sur Réussi.`, `Silksong is starting: on the title screen, the game starts on its own in front of ${boss} (your save is not touched). If the win is not detected, click Beaten.`));
const hollowknight = bepinex('Hollow Knight', 367520, 'hollow_knight.exe', 'hollowknight',
  boss => tr(`Hollow Knight se lance : à l'écran titre, le combat contre ${boss} démarre tout seul, avec un stuff aléatoire (ta sauvegarde n'est pas touchée).`, `Hollow Knight is starting: on the title screen, the fight against ${boss} starts on its own, with random gear (your save is not touched).`),
  ['Hollow Knight', 'The Radiance']); // story fights without a Godhome arena

const gungeon = bepinex('Enter the Gungeon', 311690, 'EtG.exe', 'gungeon',
  boss => tr(`Enter the Gungeon se lance : la partie démarre toute seule devant la porte de ${boss}, avec un perso et un stuff au hasard (ta sauvegarde n'est pas touchée).`, `Enter the Gungeon is starting: the run starts on its own at ${boss}'s door, with a random character and gear (your save is not touched).`));

// Elden Ring: Mod Engine 2 (MIT, shipped in src/mods/eldenring) starts the game offline, without Easy Anti-Cheat,
// and loads our DLL (mods-src/eldenring). The DLL points the game to ER0000.bf2, a fresh copy of the player's
// save made here, so the real save is never written. Once the player is in game it brings the boss back,
// gives random gear and travels to the site of grace in front of the fight. Data: src/eldenring.json (tools/er-data.js).
const ER = require('./eldenring.json');
function erRequest(boss, rand = Math.random, autotest = null) {
  const b = ER.bosses[boss];
  if (!b) return null;
  const pick = a => a[Math.floor(rand() * a.length)];
  const lines = [`until ${Math.floor(Date.now() / 1000) + VALID_S}`, `boss ${boss}`, `warp ${b.warp}`, `done ${b.done}`];
  if (autotest) lines.push(`autotest ${autotest}`); // self-test only (tools/eldenring-autotest.js)
  for (const [id, v] of b.flags) lines.push(`flag ${id} ${v}`);
  if (b.door) lines.push(`door ${b.door.join(' ')}`); // the fight starts at the arena's fog door
  // Character level, flask upgrade and charges a player usually has there (weapon level 3 → about RL 30, +25 → RL 140).
  lines.push(`char ${15 + b.lvl * 5} ${Math.min(12, Math.round(b.lvl / 2))} ${Math.min(14, 4 + Math.round(b.lvl / 2.5))}`);
  // 12 candidate weapons in random order: the mod gives the first 2 the character has the stats for.
  const weapons = [...new Set(Array.from({ length: 40 }, () => pick(ER.weapons)))].slice(0, 12);
  for (const id of weapons) lines.push(`weapon 0x${id.toString(16)} 1 ${b.lvl}`);
  const items = [...pick(ER.sets), pick(ER.talismans), pick(ER.talismans)];
  for (const id of items) lines.push(`item 0x${id.toString(16)} 1 ${b.lvl}`);
  return lines.join('\n') + '\n';
}
const eldenring = {
  name: 'Elden Ring',
  exe: 'eldenring.exe',
  game(ctx) {
    const d = ctx.gameDir('1245620');
    const exe = d && [path.join(d, 'Game', 'eldenring.exe'), path.join(d, 'eldenring.exe')].find(f => fs.existsSync(f));
    if (!exe) throw new Error(tr('Dossier d\'Elden Ring introuvable : choisis eldenring.exe via le bouton « Boss » du jeu.', 'Elden Ring folder not found: pick eldenring.exe with the game\'s “Bosses” button.'));
    return exe;
  },
  folder: ctx => path.join(path.dirname(eldenring.game(ctx)), 'BossFall'),
  saves: ctx => path.join(ctx.appData, 'EldenRing'),
  status(ctx) {
    let f = null;
    try { f = this.folder(ctx); } catch {}
    return [
      { label: tr('Jeu trouvé', 'Game found'), ok: !!f },
      { label: 'Mod Engine 2 + mod BOSSFALL', ok: !!f && fs.existsSync(path.join(f, 'BossFall.dll')), auto: true },
    ];
  },
  install(ctx) {
    const f = this.folder(ctx);
    copyTree(path.join(ctx.modsSrc, 'eldenring'), f);
    const dll = path.join(f, 'BossFall.dll').replace(/\\/g, '\\\\');
    fs.writeFileSync(path.join(f, 'config_eldenring.toml'), `[modengine]\ndebug = false\nexternal_dlls = ["${dll}"]\n\n[extension.mod_loader]\nenabled = false\nloose_params = false\nmods = []\n`);
  },
  prepare(ctx, boss, autotest) {
    const req = erRequest(boss, randOf(ctx), autotest);
    if (!req) return null; // not one of the bosses the mod knows: normal launch
    this.install(ctx);
    // Fresh copy of the player's progress for this fight; the game is pointed to it by the DLL.
    let copies = 0;
    const root = this.saves(ctx);
    for (const id of fs.existsSync(root) ? fs.readdirSync(root) : []) {
      const sl2 = path.join(root, id, 'ER0000.sl2');
      if (fs.existsSync(sl2)) { fs.copyFileSync(sl2, path.join(root, id, 'ER0000.bf2')); copies++; }
    }
    if (!copies) throw new Error(tr('Aucune sauvegarde d\'Elden Ring trouvée : il faut un personnage pour jouer ce boss.', 'No Elden Ring save found: you need a character to play this boss.'));
    const f = this.folder(ctx);
    fs.rmSync(path.join(f, 'result.json'), { force: true });
    fs.writeFileSync(path.join(f, 'request.txt'), req + noAch(ctx));
    return {
      msg: tr(`Elden Ring se lance hors ligne (sans anti-triche) : choisis « Continuer », tu seras téléporté devant ${boss} avec un stuff aléatoire dans ton inventaire (à équiper). Ta vraie sauvegarde n'est pas touchée.`, `Elden Ring is starting offline (no anti-cheat): pick “Continue”, you will be teleported in front of ${boss} with random gear in your inventory (to equip). Your real save is not touched.`),
      run: { file: path.join(f, 'modengine2_launcher.exe'), args: ['-t', 'er', '-p', this.game(ctx), '-c', path.join(f, 'config_eldenring.toml')] },
    };
  },
  result(ctx, boss) {
    try { return readResult(path.join(this.folder(ctx), 'result.json'), boss); } catch { return null; }
  },
};

// Dark Souls: Remastered: our mod is a dinput8.dll next to the game (no anti-cheat), idle unless a request
// is waiting. Same idea as Elden Ring: DRAKS0005.bf2 = copy of the player's save, boss back, gear, bonfire.
const DSR = require('./darksouls.json');
// Equipment slots of the game: 0/2 left hand, 1/3 right hand, 8-11 armour, 13/14 rings.
function dsrRequest(boss, rand = Math.random, autotest = null) {
  const b = DSR.bosses[boss];
  if (!b) return null;
  const pick = a => a[Math.floor(rand() * a.length)];
  // Stats a melee character usually has there (level 6 at the start, about 110 for Gwyn).
  const n = (from, perLvl) => Math.round(from + perLvl * b.lvl);
  const st = { vit: n(11, 2.1), att: 8, end: n(11, 1.9), str: n(13, 1.7), dex: n(12, 1.8), int: 9, fai: 9 };
  const level = Object.values(st).reduce((t, v) => t + v, 11) - 82; // 11 = resistance
  // 15 flasks only for the four longest fights; +3 is what most players have at Ornstein and Smough.
  const flasks = b.lvl < 4 ? 5 : b.lvl > 13 || boss === 'Knight Artorias' ? 15 : 10;
  const plus = boss === 'Ornstein and Smough' ? 3 : Math.min(7, Math.round(b.lvl / 2.2));
  const lines = [`until ${Math.floor(Date.now() / 1000) + VALID_S}`, `boss ${boss}`, `bonfire ${b.bonfire}`, `done ${b.done}`, `flag ${b.done} 0`,
    `char ${Object.values(st).join(' ')} ${level}`, `estus ${plus} ${flasks}`];
  if (b.fog) lines.push(`fog ${b.fog.join(' ')}`);
  if (autotest) lines.push(`autotest ${autotest}`);
  // Only gear the character has the stats for, and light enough to roll normally (half of 40 + endurance).
  let room = (40 + st.end) / 2 - Math.min(...DSR.sets.map(s => s.w));
  const arm = (list, slot) => {
    const [id, max, w] = pick(list.filter(x => x[2] <= room && x[3] <= st.str && x[4] <= st.dex && x[5] <= st.int && x[6] <= st.fai));
    room -= w;
    lines.push(`equip ${slot} 0x0 ${id + Math.round(b.lvl * max / 15)}`);
  };
  arm(DSR.weapons, 1); arm(DSR.shields, 0); arm(DSR.weapons, 3);
  room += Math.min(...DSR.sets.map(s => s.w));
  pick(DSR.sets.filter(s => s.w <= room)).ids.forEach((id, i) => lines.push(`equip ${8 + i} 0x10000000 ${id}`));
  const rings = DSR.rings.filter(id => ![138, 150, 116].includes(id)); // Covenant of Artorias (Four Kings only), Calamity Ring (double damage), Dusk Crown Ring (half HP)
  const first = boss === 'Four Kings' ? 138 : pick(rings); // without it the abyss kills
  for (const [i, id] of [first, pick(rings.filter(r => r !== first))].entries()) lines.push(`equip ${13 + i} 0x20000000 ${id}`);
  return lines.join('\n') + '\n';
}
const darksouls = {
  name: 'Dark Souls: Remastered',
  exe: 'DarkSoulsRemastered.exe',
  dir(ctx) {
    const d = ctx.gameDir('570940');
    if (!d || !fs.existsSync(path.join(d, 'DarkSoulsRemastered.exe'))) throw new Error(tr('Dossier de Dark Souls Remastered introuvable : choisis DarkSoulsRemastered.exe via le bouton « Boss » du jeu.', 'Dark Souls Remastered folder not found: pick DarkSoulsRemastered.exe with the game\'s “Bosses” button.'));
    return d;
  },
  saves: ctx => path.join(ctx.docs, 'NBGI', 'DARK SOULS REMASTERED'),
  ours(ctx) { const f = path.join(this.dir(ctx), 'dinput8.dll'); return !fs.existsSync(f) || fs.readFileSync(f).includes(Buffer.from('BOSSFALL for Dark Souls')); },
  status(ctx) {
    let d = null;
    try { d = this.dir(ctx); } catch {}
    return [
      { label: tr('Jeu trouvé', 'Game found'), ok: !!d },
      { label: 'Mod BOSSFALL (dinput8.dll)', ok: !!d && fs.existsSync(path.join(d, 'dinput8.dll')) && this.ours(ctx), auto: true },
    ];
  },
  install(ctx) {
    if (!this.ours(ctx)) throw new Error(tr('un autre mod dinput8.dll est déjà installé dans le dossier du jeu : retire-le pour utiliser BOSSFALL.', 'another dinput8.dll mod is already in the game folder: remove it to use BOSSFALL.'));
    fs.copyFileSync(path.join(ctx.modsSrc, 'darksouls', 'dinput8.dll'), path.join(this.dir(ctx), 'dinput8.dll'));
    fs.mkdirSync(path.join(this.dir(ctx), 'BossFall'), { recursive: true });
  },
  prepare(ctx, boss, autotest) {
    const req = dsrRequest(boss, randOf(ctx), autotest);
    if (!req) return null;
    let copies = 0;
    const root = this.saves(ctx);
    for (const id of fs.existsSync(root) ? fs.readdirSync(root) : []) {
      const sl2 = path.join(root, id, 'DRAKS0005.sl2');
      if (fs.existsSync(sl2)) { fs.copyFileSync(sl2, path.join(root, id, 'DRAKS0005.bf2')); copies++; }
    }
    if (!copies) throw new Error(tr('Aucune sauvegarde de Dark Souls Remastered : lance le jeu une fois et crée un personnage (jusqu\'au premier feu de camp), BOSSFALL en fera une copie à chaque combat.', 'No Dark Souls Remastered save: start the game once and create a character (up to the first bonfire), BOSSFALL will copy it for every fight.'));
    this.install(ctx);
    const f = path.join(this.dir(ctx), 'BossFall');
    fs.rmSync(path.join(f, 'result.json'), { force: true });
    fs.writeFileSync(path.join(f, 'request.txt'), req + noAch(ctx));
    return { msg: tr(`Dark Souls se lance : choisis « Continuer », tu seras téléporté devant ${boss}, au bon niveau, avec un stuff aléatoire déjà équipé. Ta vraie sauvegarde n'est pas touchée.`, `Dark Souls is starting: pick “Continue”, you will be teleported in front of ${boss}, at the right level, with random gear already equipped. Your real save is not touched.`) };
  },
  result(ctx, boss) {
    try { return readResult(path.join(this.dir(ctx), 'BossFall', 'result.json'), boss); } catch { return null; }
  },
};

// Sekiro: the boss's own "Reflection of Strength" (the game's rematch), started by the mod in a copy of the save.
// done = the "beaten" flag of that reflection, vit/atk/gourd = what a player usually has there, tier = how upgraded the tools are.
const SEK = require('./sekiro.json');
function sekiroRequest(boss, rand = Math.random, autotest = null) {
  const b = SEK.bosses[boss];
  if (!b) return null;
  const draw = a => a.splice(Math.floor(rand() * a.length), 1)[0];
  const art = draw(SEK.arts.filter(a => a[1] <= b.tier))[0];
  const families = [...SEK.tools];
  const tools = [1, 2, 3].map(() => draw(draw(families).slice(0, b.tier + 1).flat())); // three different tools
  const lines = [`until ${Math.floor(Date.now() / 1000) + VALID_S}`, `boss ${boss}`, `reflection ${b.row}`, `done ${b.done} ${b.story || 0}`, `stats ${b.vit} ${b.atk} ${b.gourd}`,
    ...[2300, 2310, 3000].map(id => `item 0x40000000 ${id} 1`), 'item 0x40000000 1000 15', // sword, prosthetic arm, gourd, emblems
    ...[...SEK.skills, art, ...tools].map(id => `item 0 ${id} 1`),
    `equip 1 ${art}`, ...tools.map((id, i) => `equip ${2 * i} ${id}`)];
  if (autotest) lines.push(`autotest ${autotest}`, `kill ${b.kill.join(' ')}`);
  return lines.join('\n') + '\n';
}
const sekiro = {
  name: 'Sekiro',
  exe: 'sekiro.exe',
  dir(ctx) {
    const d = ctx.gameDir('814380');
    if (!d || !fs.existsSync(path.join(d, 'sekiro.exe'))) throw new Error(tr('Dossier de Sekiro introuvable : choisis sekiro.exe via le bouton « Boss » du jeu.', 'Sekiro folder not found: pick sekiro.exe with the game\'s “Bosses” button.'));
    return d;
  },
  saves: ctx => path.join(ctx.appData, 'Sekiro'),
  ours(ctx) { const f = path.join(this.dir(ctx), 'dinput8.dll'); return !fs.existsSync(f) || fs.readFileSync(f).includes(Buffer.from('BOSSFALL for Sekiro')); },
  status(ctx) {
    let d = null;
    try { d = this.dir(ctx); } catch {}
    return [
      { label: tr('Jeu trouvé', 'Game found'), ok: !!d },
      { label: 'Mod BOSSFALL (dinput8.dll)', ok: !!d && fs.existsSync(path.join(d, 'dinput8.dll')) && this.ours(ctx), auto: true },
    ];
  },
  install(ctx) {
    if (!this.ours(ctx)) throw new Error(tr('un autre mod dinput8.dll est déjà installé dans le dossier du jeu : retire-le pour utiliser BOSSFALL.', 'another dinput8.dll mod is already in the game folder: remove it to use BOSSFALL.'));
    fs.copyFileSync(path.join(ctx.modsSrc, 'sekiro', 'dinput8.dll'), path.join(this.dir(ctx), 'dinput8.dll'));
    fs.mkdirSync(path.join(this.dir(ctx), 'BossFall'), { recursive: true });
  },
  prepare(ctx, boss, autotest) {
    const req = sekiroRequest(boss, randOf(ctx), autotest);
    if (!req) return null;
    let copies = 0;
    const root = this.saves(ctx);
    for (const id of fs.existsSync(root) ? fs.readdirSync(root) : []) {
      const sl2 = path.join(root, id, 'S0000.sl2');
      if (fs.existsSync(sl2)) { fs.copyFileSync(sl2, path.join(root, id, 'S0000.bf2')); copies++; }
    }
    if (!copies) throw new Error(tr('Aucune sauvegarde de Sekiro : lance le jeu une fois et joue jusqu\'au temple délabré (après le prologue), BOSSFALL en fera une copie à chaque combat.', 'No Sekiro save: start the game once and play up to the Dilapidated Temple (after the prologue), BOSSFALL will copy it for every fight.'));
    this.install(ctx);
    const f = path.join(this.dir(ctx), 'BossFall');
    fs.rmSync(path.join(f, 'result.json'), { force: true });
    fs.writeFileSync(path.join(f, 'request.txt'), req + noAch(ctx));
    // Started directly: Steam asks "game or artbook?" in a window that stays behind BOSSFALL, and ignores every other click meanwhile.
    return { run: { file: path.join(this.dir(ctx), 'sekiro.exe'), args: [], window: true, env: { SteamAppId: '814380' } }, msg: tr(`Sekiro se lance hors ligne : à « Impossible de se connecter », choisis « Annuler », puis « Continuer ». Tu arrives devant ${boss}, avec la vie, l'attaque et la gourde qu'il faut, une technique et trois outils au hasard. Ta vraie sauvegarde n'est pas touchée.`, `Sekiro is starting offline: at “Unable to connect”, pick “Cancel”, then “Continue”. You arrive in front of ${boss}, with the right health, attack and gourd, a random combat art and three random tools. Your real save is not touched.`) };
  },
  result(ctx, boss) {
    try { return readResult(path.join(this.dir(ctx), 'BossFall', 'result.json'), boss); } catch { return null; }
  },
};

// MH World: the player picks a weapon class; weapon, armor and decorations are drawn for the boss (rank and rarity by how
// late the fight comes, no piece weak to its element, first jewel against its element/ailment). 3 sets are drawn, the player keeps
// one; the mod makes the hunter wear it, fills the pouch, starts the quest in front of the monster and reports how it ended.
// Without the mod it is equipped by hand.
const MHW = require('./mhw.json');
// [quest, monster, quest the monster comes from]. Most monsters are fought in an arena they cannot leave: 634, 735 and 737 are
// arena quests of the game; 737 also takes the monster and difficulty of another quest (the game has a starting place there for each). The others need their own place.
const MHW_QUESTS = {
  Anjanath: [634, 0, 0], Rathalos: [735, 1, 0], Diablos: [737, 12, 0], Bazelgeuse: [737, 39, 794], Nergigante: [737, 25, 891],
  Teostra: [737, 18, 802], 'Kushala Daora': [737, 16, 801], 'Vaal Hazak': [737, 36, 881], "Xeno'jiiva": [991, 26, 0],
  Velkhana: [737, 79, 1501], Namielle: [737, 80, 1572], Rajang: [737, 91, 51601], 'Shara Ishvalda': [1641, 81, 0],
  'Raging Brachydios': [737, 96, 51622], "Safi'jiiva": [991, 97, 51605], Alatreon: [51611, 87, 0], Fatalis: [51612, 101, 0],
};
const MHW_PARTS = { head: ['Tête', 'Head'], chest: ['Torse', 'Chest'], gloves: ['Bras', 'Arms'], waist: ['Taille', 'Waist'], legs: ['Jambes', 'Legs'] };
// Jewel skills that only help some weapon classes (numbers: MHW.classes), or none we give.
const MELEE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], RANGED = [11, 12, 13], ONLY_FOR = {
  'Normal Shots': RANGED, 'Piercing Shots': RANGED, 'Spread/Power Shots': RANGED, 'Special Ammo Boost': RANGED, 'Bow Charge Plus': [11],
  'Para Functionality': [11], 'Poison Functionality': [11], 'Sleep Functionality': [11], 'Blast Functionality': [11],
  Handicraft: MELEE, 'Speed Sharpening': MELEE, 'Protective Polish': MELEE, 'Critical Draw': MELEE, 'Horn Maestro': [5], 'Capacity Boost': [7, 9], Artillery: [7, 9, 12, 13],
  Guard: [0, 1, 6, 7, 9], 'Guard Up': [0, 1, 6, 7, 9], 'Offensive Guard': [0, 1, 6, 7, 9], Focus: [0, 2, 3, 4, 8, 9, 10, 11], 'Power Prolonger': [2, 3, 8, 9, 10],
  Slugger: [1, 4, 5, 9], 'Stamina Thief': [1, 4, 5, 9], 'Free Elem/Ammo Up': [], 'Elderseal Boost': [],
};
const suits = (j, w) => {
  const el = j.skill.match(/^(Fire|Water|Ice|Thunder|Dragon|Poison|Paralysis|Sleep|Blast) Attack$/)?.[1].toLowerCase();
  if (el) return w.el === el;
  return j.skill === 'Non-elemental Boost' ? !w.el : !ONLY_FOR[j.skill] || ONLY_FOR[j.skill].includes(w.cls);
};
// Gear up to just above the boss: from the rarity below its own to the next one, never past the end of a rank (8 high, 12 master).
const mhwRarity = (b, r) => r >= b.cap - 1 && r <= (b.cap % 4 ? b.cap + 1 : b.cap);
// The weapons that may be drawn: nothing the boss shrugs off, neither the weaker third nor the strongest sixth.
function mhwWeapons(boss, cls) {
  const b = MHW.bosses[boss], all = MHW.weapons.filter(w => w.cls === cls && mhwRarity(b, w.rarity)).sort((x, y) => x.power - y.power);
  const fair = all.slice(Math.floor(all.length / 3), all.length - Math.floor(all.length / 6));
  if (!b.elemental) return fair.filter(w => !w.el || b.weak.includes(w.el));
  // only element damage counts: a bowgun has it through its ammo, so it must load freeze rounds (the mod fills the pouch with them)
  return fair.map(w => w.freeze >= 3 ? { ...w, el: 'ice' } : w).filter(w => b.weak.includes(w.el));
}
// { show: what the player sees, set: weapon class + id, 5 armor ids, 3 jewel ids for the weapon and each piece }
function mhwLoadout(boss, cls, rand = Math.random) {
  const b = MHW.bosses[boss];
  if (!b || !MHW.classes[cls]) return null;
  const pick = a => a[Math.floor(rand() * a.length)];
  const armor = Object.keys(MHW_PARTS).map(type => pick(MHW.pieces.filter(p => p.type === type && mhwRarity(b, p.rarity) && b.elements.every(e => p.res[e] >= 0))));
  const weapon = pick(mhwWeapons(boss, cls));
  const slots = [weapon, ...armor].flatMap((p, k) => p.slots.map((size, j) => ({ size, at: 3 * k + j }))).sort((x, y) => y.size - x.size);
  const fits = (j, size) => j.slot <= size && j.rarity <= b.cap && suits(j, weapon);
  const ids = Array(18).fill(-1);
  const jewels = slots.map(({ size, at }, i) => {
    const guard = i === 0 && MHW.jewels.filter(j => fits(j, size) && b.protect.includes(j.skill));
    const jewel = pick(guard?.length ? guard : MHW.jewels.filter(j => fits(j, size)));
    ids[at] = jewel.id;
    return { name: jewel.name, skill: jewel.skill };
  });
  const url = (p, small = '') => p.startsWith('https:') ? p : MHW.wiki + p.replace('?', small + '?');
  return { set: [cls, weapon.id, ...armor.map(p => p.id), ...ids],
    show: {
      weapon: { name: weapon.name, img: url(weapon.img, '/scale-to-width-down/300'), attack: weapon.attack, affinity: weapon.affinity, el: weapon.el, ammo: !!weapon.el && cls >= 12 },
      armor: armor.map(p => ({ part: p.type, label: tr(...MHW_PARTS[p.type]), name: p.name, img: url(p.set || p.img), whole: !!p.set })), // whole: a picture of the full set
      jewels, jewelImg: url(MHW.jewelImg),
    } };
}
const mhw = {
  name: 'Monster Hunter: World', exe: 'MonsterHunterWorld.exe',
  dir(ctx) {
    const d = ctx.gameDir('582010');
    return d && fs.existsSync(path.join(d, 'MonsterHunterWorld.exe')) ? d : null;
  },
  ours(d) { const f = path.join(d, 'dinput8.dll'); return !fs.existsSync(f) || fs.readFileSync(f).includes(Buffer.from('BOSSFALL for Monster Hunter')); },
  status(ctx) {
    const d = this.dir(ctx);
    return [
      { label: tr('Jeu trouvé', 'Game found'), ok: !!d },
      { label: 'Mod BOSSFALL (dinput8.dll)', ok: !!d && fs.existsSync(path.join(d, 'dinput8.dll')) && this.ours(d), auto: true },
      // Iceborne is not checked: its data ship with the base game and Steam's local file does not say who owns it.
    ];
  },
  install(ctx) {
    const d = this.dir(ctx);
    if (!this.ours(d)) throw new Error(tr('un autre mod dinput8.dll est déjà installé dans le dossier du jeu : le stuff sera à équiper à la main.', 'another dinput8.dll mod is already in the game folder: gear has to be equipped by hand.'));
    fs.copyFileSync(path.join(ctx.modsSrc, 'mhw', 'dinput8.dll'), path.join(d, 'dinput8.dll'));
    fs.mkdirSync(path.join(d, 'BossFall'), { recursive: true });
  },
  prepare(ctx, boss) {
    if (!MHW.bosses[boss]) return null;
    const d = this.dir(ctx);
    const inGame = !!d && this.ours(d);
    if (inGame) { this.install(ctx); for (const f of ['request.txt', 'result.json', 'hp.txt']) fs.rmSync(path.join(d, 'BossFall', f), { force: true }); }
    return { classes: MHW.classes.map(c => ({ name: tr(c.fr, c.en), img: MHW.wiki + c.img })), manual: !inGame, inGame };
  },
  // The player chose a weapon class: 3 sets with 3 different weapons (when the class has that many).
  draw(boss, cls, attempt) {
    // cancelled and opened again in the same attempt: the same gear, else one could cancel until it is the best
    if (attempt === undefined || attempt !== this.attempt) { this.attempt = attempt; this.kept = {}; }
    const k = boss + '|' + cls;
    if (this.kept[k]) { this.sets = this.kept[k].map(x => x.set); return this.kept[k].map(x => x.show); }
    const drawn = [];
    for (let i = 0; drawn.length < 3 && i < 200; i++) { const x = mhwLoadout(boss, cls); if (x && (i > 100 || !drawn.some(y => y.set[1] === x.set[1]))) drawn.push(x); }
    this.kept[k] = drawn;
    this.sets = drawn.map(x => x.set);
    return drawn.map(x => x.show);
  },
  // The player kept set i: the hunter will wear it.
  pick(ctx, boss, i) {
    fs.writeFileSync(path.join(this.dir(ctx), 'BossFall', 'request.txt'), `until ${Math.floor(Date.now() / 1000) + VALID_S}\nboss ${boss}\nset ${this.sets[i].join(' ')}\nquest ${MHW_QUESTS[boss].join(' ')}\n${noAch(ctx)}`);
    return { hpFile: path.join(this.dir(ctx), 'BossFall', 'hp.txt') }; // the mod writes the monster's health there (src/hpbar.js)
  },
  result(ctx, boss) { const d = this.dir(ctx); return d && readResult(path.join(d, 'BossFall', 'result.json'), boss); },
};

// Nightreign: the player picks a Nightfarer; the mod warps them to the arena of day 3 (level 15, seven flasks) with rare and
// legendary weapons of their kind, an attack and a defense talisman and two consumables. Started by our launcher: nothing goes next to the game's exe.
const NR = require('./nightreign.json');
function nrRequest(boss, hero, rand = Math.random, autotest = null) {
  const night = NR.bosses.indexOf(boss), h = NR.heroes[hero];
  if (night < 0 || !h) return null;
  const draw = a => a.splice(Math.floor(rand() * a.length), 1)[0];
  const left = Object.fromEntries(Object.entries(NR.weapons).map(([k, v]) => [k, [...v]])); // no weapon twice
  const items = [...NR.items], pick = a => a[Math.floor(rand() * a.length)];
  // Always very good gear (user's rule): a legendary weapon as long as one is left for these hands, then rare ones.
  const weapon = kinds => {
    const all = kinds.flatMap(k => left[k]), best = all.filter(id => NR.legendary.includes(id));
    const kind = kinds.filter(k => left[k].length), id = best.length ? pick(best) : pick(left[pick(kind)]);
    for (const k of kinds) left[k] = left[k].filter(x => x !== id);
    return id;
  };
  const lines = [`until ${Math.floor(Date.now() / 1000) + VALID_S}`, `boss ${boss}`, `night ${night}`, `hero ${hero + 1}`, 'flasks 7',
    ...Object.entries(h.hands).map(([slot, kinds]) => `weapon ${slot} ${weapon(kinds)}`),
    `talisman ${pick(h.attack || NR.attack)}`, `talisman ${pick(NR.defense)}`, ...[1, 2].map(() => `item ${draw(items)} 1`)];
  if (autotest) lines.push(`autotest ${autotest}`);
  return lines.join('\n') + '\n';
}
const nightreign = {
  name: 'Elden Ring Nightreign', exe: 'nightreign.exe',
  game(ctx) {
    const d = ctx.gameDir('2622380');
    const exe = d && [path.join(d, 'Game', 'nightreign.exe'), path.join(d, 'nightreign.exe')].find(f => fs.existsSync(f));
    if (!exe) throw new Error(tr('Dossier de Nightreign introuvable : choisis nightreign.exe via le bouton « Boss » du jeu.', 'Nightreign folder not found: pick nightreign.exe with the game\'s “Bosses” button.'));
    return exe;
  },
  folder: ctx => path.join(path.dirname(nightreign.game(ctx)), 'BossFall'),
  status(ctx) {
    let f = null;
    try { f = this.folder(ctx); } catch {}
    return [
      { label: tr('Jeu trouvé', 'Game found'), ok: !!f },
      { label: 'Mod BOSSFALL', ok: !!f && ['BossFall.dll', 'BossFallLauncher.exe'].every(x => fs.existsSync(path.join(f, x))), auto: true },
    ];
  },
  install(ctx) { copyTree(path.join(ctx.modsSrc, 'nightreign'), this.folder(ctx)); },
  // The mod only knows one build of the game (link date in the exe's header).
  known(exe) {
    const b = Buffer.alloc(4096), f = fs.openSync(exe, 'r');
    try { fs.readSync(f, b, 0, 4096, 0); } finally { fs.closeSync(f); }
    const pe = b.readUInt32LE(0x3c);
    return pe < 4084 && b.readUInt32LE(pe + 8) === NR.stamp;
  },
  prepare(ctx, boss) {
    if (!NR.bosses.includes(boss)) return null;
    const exe = this.game(ctx);
    if (!this.known(exe)) throw new Error(tr('BOSSFALL ne connaît que Nightreign 1.3.3, et ton jeu a une autre version.', 'BOSSFALL only knows Nightreign 1.3.3, and your game is another version.'));
    // The last two Nightfarers come with The Forsaken Hollows: shown when Steam says it is installed.
    const dlc = hasDlc(path.join(path.dirname(exe), '..'), '2622380', NR.dlc);
    return { hero: true, classes: NR.heroes.slice(0, dlc ? 10 : 8).map(h => ({ name: tr(h.fr, h.en), img: h.img })) };
  },
  pick(ctx, boss, hero, autotest) {
    const req = nrRequest(boss, hero, randOf(ctx), autotest);
    if (!req) throw new Error(tr('personnage inconnu', 'unknown Nightfarer'));
    let copies = 0;
    const root = path.join(ctx.appData, 'Nightreign');
    for (const id of fs.existsSync(root) ? fs.readdirSync(root) : []) {
      const sl2 = path.join(root, id, 'NR0000.sl2');
      if (fs.existsSync(sl2)) { fs.copyFileSync(sl2, path.join(root, id, 'NR0000.bf2')); copies++; }
    }
    if (!copies) throw new Error(tr('Aucune sauvegarde de Nightreign : lance le jeu une fois et joue jusqu\'à la Table ronde, BOSSFALL en fera une copie à chaque combat.', 'No Nightreign save: start the game once and play up to the Roundtable Hold, BOSSFALL will copy it for every fight.'));
    this.install(ctx);
    const f = this.folder(ctx);
    fs.rmSync(path.join(f, 'result.json'), { force: true });
    fs.writeFileSync(path.join(f, 'request.txt'), req + noAch(ctx));
    return {
      msg: tr(`Nightreign se lance hors ligne (sans anti-triche). Ne touche à rien : le jeu passe l'écran titre tout seul, puis te met dans l'arène de ${boss}, niveau 15, avec des armes de ton personnage. Avance vers lui pour commencer. Ta vraie sauvegarde n'est pas touchée.`, `Nightreign is starting offline (no anti-cheat). Hands off: the game goes through the title screen on its own, then puts you in the arena of ${boss}, level 15, with weapons that suit your Nightfarer. Walk up to it to begin. Your real save is not touched.`),
      run: { file: path.join(f, 'BossFallLauncher.exe'), args: [this.game(ctx)] },
    };
  },
  result(ctx, boss) { try { return readResult(path.join(this.folder(ctx), 'result.json'), boss); } catch { return null; } },
};

const ALL = { 2622380: nightreign, 582010: mhw, 814380: sekiro, 570940: darksouls, 1245620: eldenring, 250900: isaac, 105600: terraria, 268910: cuphead, 1030300: silksong, 367520: hollowknight, 311690: gungeon };
// A game whose mod isn't built/shipped yet launches normally (mods-src/* builds them into src/mods/*).
const SHIPPED = { 2622380: ['nightreign', 'BossFall.dll'], 582010: ['mhw', 'dinput8.dll'], 814380: ['sekiro', 'dinput8.dll'], 570940: ['darksouls', 'dinput8.dll'], 1245620: ['eldenring', 'BossFall.dll'], 105600: ['terraria', 'BossFall.tmod'], 268910: ['cuphead', 'BossFall.dll'], 1030300: ['silksong', 'BossFall.dll'], 367520: ['hollowknight', 'BossFall.dll'], 311690: ['gungeon', 'BossFall.dll'] };
const shipped = (ctx, appid) => !SHIPPED[appid] || fs.existsSync(path.join(ctx.modsSrc, ...SHIPPED[appid]));
const games = ctx => Object.fromEntries(Object.entries(ALL).filter(([id]) => shipped(ctx, id)));

// Returns { msg, launch?, manual? } or null when this game has no mod-driven setup.
const prepareBoss = (ctx, appid, boss) => games(ctx)[appid]?.prepare(ctx, boss) || null;
const drawGear = (ctx, appid, boss, cls, attempt) => games(ctx)[appid]?.draw?.(boss, cls, attempt) || [];
const pickGear = (ctx, appid, boss, i) => games(ctx)[appid]?.pick?.(ctx, boss, i);
const bossResult = (ctx, appid, boss) => games(ctx)[appid]?.result(ctx, boss) || null;
const exeOf = appid => ALL[appid]?.exe || null;

// "Installer" button: what each game needs, and install what can be installed automatically.
const setupStatus = ctx => Object.entries(games(ctx)).map(([appid, g]) => ({ appid, name: g.name, items: g.status(ctx) }));
function setupInstall(ctx) {
  const errors = [];
  for (const g of Object.values(games(ctx))) {
    if (!g.status(ctx)[0].ok) continue; // game (or its loader) not installed: nothing to put the mod in
    try { g.install(ctx); } catch (e) { errors.push(`${g.name} : ${e.message}`); }
  }
  return errors;
}

// Before a race: what this PC still lacks to play these games. Missing mods are put in first, as at launch.
// wanted: [{ appid, name }]; a Steam game without a mod only has to be installed.
function setupCheck(ctx, wanted) {
  const missing = [];
  for (const { appid, name } of wanted) {
    const g = games(ctx)[appid];
    let items = [{ label: tr('Jeu trouvé', 'Game found'), ok: !!g || !!ctx.gameDir(appid) }], error;
    if (g) {
      items = g.status(ctx);
      if (items[0].ok && items.some(i => i.auto && !i.ok)) { try { g.install(ctx); } catch (e) { error = e.message; } items = g.status(ctx); }
    }
    const no = items.filter(i => !i.ok && !i.optional);
    if (no.length) missing.push({ appid, name, what: error || (no[0] === items[0] && !no[0].steam ? tr('jeu non trouvé', 'game not found') : no.map(i => i.label).join(', ')) });
  }
  return missing;
}

module.exports = { randOf, setupCheck, darksouls, dsrRequest, sekiro, sekiroRequest, eldenring, erRequest, mhw, mhwLoadout, mhwWeapons, mhwRarity, MHW_QUESTS, nightreign, nrRequest, prepareBoss, drawGear, pickGear, bossResult, exeOf, setupStatus, setupInstall, syncKeys };
