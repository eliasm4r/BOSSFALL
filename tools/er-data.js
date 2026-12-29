// Builds src/eldenring.json from the TGA Elden Ring cheat table (game facts: flag, grace and item ids).
// Usage: node tools/er-data.js <ER_TGA_vX.CT>   (https://github.com/The-Grand-Archives/Elden-Ring-CT-TGA/releases)
const fs = require('fs');
const ct = fs.readFileSync(process.argv[2], 'utf8').split(/\r?\n/);

// Boss "Defeated" flag sets, with the table's modes: ALWAYS_TRUE / ALWAYS_FALSE flags keep that value either way,
// the others are on once the boss is beaten (off to bring the boss back).
const sets = {};
for (let i = 0; i < ct.length; i++) {
  const m = ct[i].match(/\{category = "Bosses", subcategory = "([^"]*)", name = "([^"]*) \| Defeated", flags = \{/);
  if (!m) continue;
  const flags = [];
  for (let j = i + 1; !/^\s*\}\},?/.test(ct[j]); j++) {
    const f = ct[j].match(/^\s*FLAG\((\d+)(?:, (\w+))?\)/);
    if (f) flags.push([+f[1], f[2] || '']);
  }
  sets[m[2] + ' [' + m[1] + ']'] = flags;
}
const set = (k, beaten = false) => { if (!sets[k]) throw new Error('no flags for ' + k); return sets[k].map(([id, mode]) => [id, mode === 'ALWAYS_TRUE' ? 1 : mode === 'ALWAYS_FALSE' ? 0 : beaten ? 1 : 0]); };

// Our bosses (names of src/bosses.json): flag set, site of grace in front of the fight, upgrade level (+25 scale).
const B = {
  'Margit, the Fell Omen': ['Margit, the Fell Omen [Stormhill]', 10002951, 3],
  'Godrick the Grafted': ['Godrick the Grafted [Stormveil Castle]', 10002957, 6],
  'Rennala, Queen of the Full Moon': ['Rennala, Queen of the Full Moon [Academy of Raya Lucaria]', 14002950, 9],
  'Starscourge Radahn': ['Starscourge Radahn [Redmane Castle]', 1052382950, 12],
  'Rykard, Lord of Blasphemy': ['Rykard, Lord of Blasphemy [Volcano Manor]', 16002950, 14],
  'Astel, Naturalborn of the Void': ['Astel, Naturalborn of the Void [Underground]', 12042950, 16],
  'Morgott, the Omen King': ['Morgott, the Omen King [Leyndell, Royal Capital]', 11002950, 17],
  'Fire Giant': ['Fire Giant [Flame Peak]', 1052532950, 19], // Foot of the Forge: his own grace (1053522950) is behind the arena
  'Godskin Duo': ['Godskin Duo [Crumbling Farum Azula]', 13002956, 20],
  'Mohg, Lord of Blood': ['Mohg, Lord of Blood [Underground]', 12052950, 20],
  'Maliketh, the Black Blade': ['Maliketh, the Black Blade [Crumbling Farum Azula]', 13002950, 22],
  'Dragonlord Placidusax': ['Dragonlord Placidusax [Crumbling Farum Azula]', 13002951, 24],
  'Sir Gideon Ofnir, the All-Knowing': ['Sir Gideon Ofnir, the All-Knowing [Leyndell, Capital of Ash]', 11052951, 24],
  // The Ashen Capital fight (Godfrey, then Hoarah Loux), not the golden shade of the Royal Capital.
  'Godfrey, First Elden Lord': ['Hoarah Loux, Warrior [Leyndell, Capital of Ash]', 11052950, 24],
  'Radagon of the Golden Order': ['Elden Beast [Leyndell, Capital of Ash]', 19002950, 25],
  'Elden Beast': ['Elden Beast [Leyndell, Capital of Ash]', 19002950, 25],
  'Malenia, Blade of Miquella': ['Malenia, Blade of Miquella [Miquella\'s Haligtree]', 15002950, 25],
  'Rellana, Twin Moon Knight': ['Rellana, Twin Moon Knight [Gravesite Plain]', 2048442950, 25],
  'Messmer the Impaler': ['Messmer the Impaler [Shadow Keep]', 21012954, 25],
  'Commander Gaius': ['Commander Gaius [Scaduview]', 2049482951, 25],
  'Bayle the Dread': ['Bayle, the Dread [Jagged Peak]', 2054392950, 25],
  'Promised Consort Radahn': ['Promised Consort Radahn [Enir-Ilim]', 20012956, 25],
};
// These graces only exist once the boss is beaten, inside the arena, and the fight starts by walking through the fog door:
// the player is put 2.5 m in front of it. [map, x, y, z] from the map files (fog wall xx1800, zone behind it xx2800).
// Not Mohg: arriving at his grace starts his opening scene, and the fight, at once.
const DOOR = {
  "Rennala, Queen of the Full Moon": ["0e000000", 92.99, 154.4, -44.85],
  "Astel, Naturalborn of the Void": ["0c040000", -104.6, -105.79, -245.0],
  "Morgott, the Omen King": ["0b000000", 3.66, 65.3, -372.19],
  "Maliketh, the Black Blade": ["0d000000", 132.71, -32.37, 395.49],
  "Sir Gideon Ofnir, the All-Knowing": ["0b050000", -178.99, 30.31, -386.64],
  "Godfrey, First Elden Lord": ["0b050000", 3.93, 65.28, -372.11],
  "Fire Giant": ["3c343500", -21.9, 1819.6, -92.1],
  "Malenia, Blade of Miquella": ["0f000000", 46.12, 54.95, 520.87],
  "Rellana, Twin Moon Knight": ["3d302c00", -58.31, 427.32, 13.53],
  // Radagon only shows up within 20 m and the grace is 25 m away: the game's own starting point (zone 19002810).
  "Radagon of the Golden Order": ["13000000", 182.43, 102.6, -618.7],
  "Elden Beast": ["13000000", 182.43, 102.6, -618.7],
};
const bosses = {};
for (const [name, [key, warp, lvl]] of Object.entries(B)) {
  const flags = set(key);
  // Radagon / Elden Beast come after Godfrey / Hoarah Loux: he stays beaten so the way to them is open.
  const before = /Radagon|Elden Beast/.test(name) ? set('Hoarah Loux, Warrior [Leyndell, Capital of Ash]', true) : [];
  bosses[name] = { warp, lvl, done: flags[0][0], flags: [...before, ...flags], ...(DOOR[name] && { door: DOOR[name] }) };
}

// Items: weapons, full armour sets (pieces x000/x100/x200/x300), talismans.
const block = start => { const out = []; for (let i = start + 1; !/^\}/.test(ct[i]); i++) { const m = ct[i].match(/\{\s*(0x[0-9A-Fa-f]+),/); if (m) out.push(parseInt(m[1], 16)); } return out; };
const cat = (...names) => names.flatMap(n => { const i = ct.findIndex((l, k) => /^local items = \{/.test(l) && ct.slice(Math.max(0, k - 15), k).some(x => x.includes('"' + n + '"'))); if (i < 0) throw new Error(n); return block(i); });
const groups = {};
for (const id of cat('Give all protectors', 'Give all protectors (SotE)')) (groups[Math.floor((id & 0xFFFFFFF) / 1000)] ||= []).push(id);
const out = {
  bosses,
  weapons: cat('Give all weapons', 'Give all weapons (SotE)'),
  sets: Object.values(groups).filter(s => s.length === 4),
  talismans: cat('Give all accessories', 'Give all accessories (SotE)'),
};
fs.writeFileSync(__dirname + '/../src/eldenring.json', JSON.stringify(out));
console.log(Object.keys(bosses).length, 'bosses,', out.weapons.length, 'weapons,', out.sets.length, 'sets,', out.talismans.length, 'talismans');
