// Builds src/mhw.json (MH World random gear) from the public mhw-db.com API: node tools/mhw-data.js
// (weapons: TanukiSharp/MHWMasterDataUtils; pictures: monsterhunter.fandom.com, linked and never copied).
// Keeps high- and master-rank armor pieces (rarity, slots, resistances), decorations (slot size, rarity, skill),
// and for each boss of src/bosses.json its elements and the skills that protect against it.
const fs = require('fs');
const path = require('path');

// Ids and exact slots used by the game, for the mod: armor names -> set number, the game's own armor table to check
// each one (rarity, resistances, slots), and the jewels' numbers. Pieces that do not match are left out.
const raw = async p => JSON.parse((await (await fetch('https://raw.githubusercontent.com/' + p)).text()).replace(/^\uFEFF/, ''));
const PARTS = { head: 'Head', chest: 'Chest', gloves: 'Arms', waist: 'Waist', legs: 'Legs' };
const gameName = s => s.replace(' Alpha', ' α').replace(' Beta', ' β').replace(' Gamma', ' γ').replace(' +', '+');

const get = async p => (await fetch('https://mhw-db.com/' + p)).json();
// Highest armor/decoration rarity per boss: how far in high rank the fight comes.
const CAP = { Anjanath: 6, Rathalos: 6, Diablos: 6, Bazelgeuse: 7, 'Vaal Hazak': 7, 'Kushala Daora': 7, Teostra: 7, Nergigante: 8, "Xeno'jiiva": 8,
  // Iceborne (master rank: rarity 9-12)
  Velkhana: 10, Namielle: 11, Rajang: 11, 'Shara Ishvalda': 11, 'Raging Brachydios': 12, "Safi'jiiva": 12, Alatreon: 12, Fatalis: 12 };
// Iceborne monsters missing from mhw-db.com: elements and protecting skills from the game.
const MANUAL = {
  // weak: elements of the weapons worth bringing (monsterhunter.fandom.com)
  Velkhana: { weak: ['fire', 'thunder', 'dragon'], elements: ['ice'], protect: ['Ice Resistance'] },
  'Shara Ishvalda': { weak: ['ice'], elements: [], protect: ['Tremor Resistance'] },
  'Raging Brachydios': { weak: ['ice', 'water'], elements: [], protect: ['Blast Resistance'] },
  // quest 51611 starts it in its fire form: without enough ice (or water) damage its Escaton Judgment kills everyone
  Alatreon: { elemental: true, weak: ['ice', 'water'], elements: ['fire', 'ice', 'dragon'], protect: ['Fire Resistance', 'Ice Resistance', 'Dragon Resistance'] },
  Fatalis: { weak: ['dragon', 'fire'], elements: ['fire', 'dragon'], protect: ['Fire Resistance', 'Dragon Resistance'] },
};
const RES = { fire: 'Fire Resistance', water: 'Water Resistance', ice: 'Ice Resistance', thunder: 'Thunder Resistance', dragon: 'Dragon Resistance' };
// Weapon classes in the game's own order: wiki name, French name, table of weapons.
const CLASSES = [['Great Sword', 'Grande épée', 'great-swords'], ['Sword and Shield', 'Épée et bouclier', 'sword-and-shields'], ['Dual Blades', 'Lames doubles', 'dual-blades'],
  ['Long Sword', 'Épée longue', 'long-swords'], ['Hammer', 'Marteau', 'hammers'], ['Hunting Horn', 'Corne de chasse', 'hunting-horns'], ['Lance', 'Lance', 'lances'], ['Gunlance', 'Lancecanon', 'gunlances'],
  ['Switch Axe', 'Morpho-hache', 'switch-axes'], ['Charge Blade', 'Volto-hache', 'charge-blades'], ['Insect Glaive', 'Insectoglaive', 'insect-glaives'], ['Bow', 'Arc', 'bows'],
  ['Heavy Bowgun', 'Fusarbalète lourd', 'heavy-bowguns'], ['Light Bowgun', 'Fusarbalète léger', 'light-bowguns']];
const ELEMENTS = [null, 'fire', 'water', 'ice', 'thunder', 'dragon', 'poison', 'paralysis', 'sleep', 'blast'];
const SHARP = [.5, .75, 1, 1.05, 1.2, 1.32, 1.39]; // damage of each sharpness colour, red to purple
const BLOAT = [4.8, 1.4, 1.4, 3.3, 5.2, 4.2, 2.3, 2.3, 3.5, 3.6, 3.1, 1.2, 1.5, 1.3]; // shown attack / real attack, per class

// The wiki's pictures: file name -> { url (without the common start), pages that show it }
const WIKI = 'https://static.wikia.nocookie.net/monsterhunter/images/';
async function wikiFiles(params) {
  const out = {};
  for (let more = {}; more;) {
    const q = new URLSearchParams({ format: 'json', action: 'query', prop: 'imageinfo|fileusage', iiprop: 'url', fulimit: '500', ...params, ...more });
    const r = await (await fetch('https://monsterhunter.fandom.com/api.php?' + q)).json();
    for (const p of Object.values(r.query?.pages || {})) {
      const o = out[p.title.replace('File:', '')] ??= { pages: [] };
      if (p.imageinfo) o.img = p.imageinfo[0].url.replace(WIKI, '');
      o.pages.push(...(p.fileusage || []).map(u => u.title));
    }
    more = r.continue;
  }
  return out;
}

(async () => {
  const [armor, decos, monsters] = await Promise.all([get('armor'), get('decorations'), get('monsters')]);
  const names = require('../src/bosses.json').find(g => g.appid === 582010).bosses;
  const bosses = {};
  for (const n of names) {
    if (MANUAL[n]) { bosses[n] = { cap: CAP[n], ...MANUAL[n] }; continue; }
    const m = monsters.find(x => x.name === n);
    if (!m || !CAP[n]) throw new Error('boss inconnu : ' + n);
    const protect = [...m.elements.map(e => RES[e]), ...m.ailments.flatMap(a => a.protection.skills.map(s => s.name))].filter(Boolean);
    bosses[n] = { cap: CAP[n], elements: m.elements, protect: [...new Set(protect)], weak: m.weaknesses.filter(w => w.stars > 1).map(w => w.element) };
  }
  const [byId, table, gems] = await Promise.all([raw('Synthlight/MHW-Editor/master/Assets/EditorData/ArmorNameLookupById.json'),
    raw('WhiteG00se/QualityHunter-World/main/src/vanilla_files/common-equip-armor.am_dat.json'),
    raw('TanukiSharp/MHWMasterDataUtils/master/MHWMasterDataUtils.Exporter/data/jewels.json')]);
  const rows = {}; // "part id" -> the game's row
  for (const e of table.Entries) if (e['Type (ubyte)'] < 2) rows[e['Equip Slot (ubyte)'] + ' ' + e['Set Group (ushort)']] = e;
  const inGame = a => { // { id, slots } or null; pieces only one body type can wear are left out
    const ids = Object.entries(byId[PARTS[a.type]].eng).filter(([, n]) => n === gameName(a.name)).map(([id]) => +id);
    for (const id of ids) {
      const e = rows[Object.keys(PARTS).indexOf(a.type) + ' ' + id];
      if (e && e['Gender (uint)'] === 3 && e['Rarity (ubyte)'] + 1 === a.rarity && ['fire', 'water', 'ice', 'thunder', 'dragon'].every(r => e[r[0].toUpperCase() + r.slice(1) + ' Res (byte)'] === a.resistances[r]))
        return { id, slots: [1, 2, 3].map(i => e[`Slot ${i} Size (ubyte)`]).filter(Boolean) };
    }
    return null;
  };
  const wiki = {};
  for (const gaiprefix of ['MHW-', 'MHWI-']) Object.assign(wiki, await wikiFiles({ generator: 'allimages', gaiprefix, gailimit: '50' }));
  const icons = await wikiFiles({ titles: [...CLASSES.map(c => `File:${c[0]} Icon White.png`), 'File:MHWI-Decoration Icon Red.png'].join('|') });

  // Armor: the picture of the whole set (the app shows the part), else mhw-db's picture of the piece.
  const sets = [];
  for (const [f, o] of Object.entries(wiki)) {
    const m = f.match(/^MHWI?-(.+?)([ABG]?\+?)ArmorSet(F?)\.png$/);
    if (m && o.img) sets.push({ key: m[1].toLowerCase().replace(/[^a-z]/g, ''), suffix: m[2], female: m[3], img: o.img });
  }
  sets.sort((a, b) => a.female.length - b.female.length || b.key.length - a.key.length);
  const plain = s => (s || '').toLowerCase().replace(/'s\b/g, '').replace(/[^a-z]/g, '');
  const picture = a => {
    const v = a.name.match(/ (Alpha|Beta|Gamma)( \+)?$/), suffix = v ? v[1][0] + (v[2] ? '+' : '') : '';
    const s = sets.find(x => x.suffix === suffix && plain(a.name).startsWith(x.key)) || sets.find(x => x.suffix === suffix && plain(a.armorSet?.name).startsWith(x.key));
    return s ? { set: s.img } : a.assets?.imageMale ? { img: a.assets.imageMale } : null;
  };
  // Weapons: only those with a picture (leaves out the Kulve Taroth, Safi'jiiva and Kjarr ones, the strongest of the game).
  const shows = new Map(); // "class|name" -> picture
  for (const [f, o] of Object.entries(wiki)) {
    const c = f.match(/^MHWI?-(.+) Render \d+\.png$/)?.[1];
    if (c && o.img) for (const p of o.pages) { const n = p.match(/^(.+) \(MHWI?\)$/); if (n) shows.set((c + '|' + n[1]).toLowerCase(), o.img); }
  }
  const weapons = (await Promise.all(CLASSES.map(async ([name, , file], cls) => {
    const list = await raw(`TanukiSharp/MHWMasterDataUtils/master/MHWMasterDataUtils.Exporter/data/${file}.json`), low = Math.min(...list.map(w => w.rarity)) ? 0 : 1; // ranged ones count from 0
    return list.map(w => {
      const sharp = w.sharpness ? SHARP[w.sharpness[0].findLastIndex(x => x > 0)] : 1, el = ELEMENTS[w.elementStatus]; // sortOrder: the number the save uses (w.id is only the row)
      const power = w.damage / BLOAT[cls] * (1 + w.affinity / 400) * sharp + (el ? w.elementStatusDamage / 10 : 0) + 4 * w.slots.length;
      return { cls, id: w.sortOrder, name: w.name.eng, rarity: w.rarity + low, attack: w.damage, affinity: w.affinity, el, slots: w.slots, ...(w.ammos && { freeze: w.ammos.find(a => a.type === 19)?.capacity || 0 }), power: Math.round(power), img: shows.get((name + '|' + w.name.eng).toLowerCase()), ...(w.sharpness && { sharp: w.sharpness[0].findLastIndex(x => x > 0) }) }; // sharp: 4 blue, 5 white, 6 purple
    }).filter(w => w.img && w.rarity >= 5);
  }))).flat();
  const classes = CLASSES.map(([en, fr]) => ({ en, fr, img: icons[en + ' Icon White.png'].img }));
  const pieces = armor.filter(a => a.rank !== 'low')
    .map(a => ({ name: a.name, type: a.type, rarity: a.rarity, res: a.resistances, ...picture(a), ...inGame(a) })).filter(p => p.id != null && (p.set || p.img));
  const gem = new Map(gems.map(j => [j.name.eng, j.equipmentId]));
  const jewels = decos.filter(d => d.skills.length === 1 && gem.has(d.name))
    .map(d => ({ name: d.name, id: gem.get(d.name), slot: d.slot, rarity: d.rarity, skill: d.skills[0].skillName }));
  const out = path.join(__dirname, '..', 'src', 'mhw.json');
  fs.writeFileSync(out, JSON.stringify({ wiki: WIKI, jewelImg: icons['MHWI-Decoration Icon Red.png'].img, classes, bosses, weapons, pieces, jewels }));
  console.log(`${Object.keys(bosses).length} boss, ${pieces.length} pièces, ${weapons.length} armes, ${jewels.length} joyaux -> ${out}`);
  for (const [n, b] of Object.entries(bosses)) console.log(n, JSON.stringify(b), jewels.filter(j => b.protect.includes(j.skill) && j.rarity <= b.cap).map(j => j.name).join(', '));
})();
