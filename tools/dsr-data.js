// Builds src/darksouls.json: boss "defeated" flags (as listed by SoulSplitter), nearest bonfire (DSR-Gadget's
// list), weapon/armour/ring ids (DSR-Gadget's item lists). Usage: node tools/dsr-data.js <folder with
// MeleeWeapons.txt, Armor.txt, Rings.txt from github.com/JKAnderson/DSR-Gadget/tree/master/DSR-Gadget/Resources/Items>
const fs = require('fs');
const path = require('path');
const read = f => fs.readFileSync(path.join(process.argv[2], f), 'utf8').split(/\r?\n/).map(l => l.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/)).filter(Boolean);
// [bonfire, flag, upgrade level on the +15 scale]
const B = {
  'Asylum Demon': [1812960, 16, 0],
  'Taurus Demon': [1012962, 11010901, 2],
  'Bell Gargoyle': [1012964, 3, 4],
  'Capra Demon': [1012960, 11010902, 5],
  'Chaos Witch Quelaag': [1402961, 9, 6],
  'Iron Golem': [1502961, 11, 8],
  'Ornstein and Smough': [1512961, 12, 10],
  'Great Grey Wolf Sif': [1202961, 5, 9],
  'Four Kings': [1602950, 13, 12],
  'Seath the Scaleless': [1702962, 14, 12],
  'Gravelord Nito': [1312950, 7, 12],
  'Bed of Chaos': [1412950, 10, 13],
  'Gwyn, Lord of Cinder': [1802961, 15, 15],
  'Knight Artorias': [1212962, 11210001, 13],
  'Manus, Father of the Abyss': [1212950, 11210002, 15],
  'Black Dragon Kalameet': [1212962, 11210004, 15],
};
const bosses = Object.fromEntries(Object.entries(B).map(([n, [bonfire, done, lvl]]) => [n, { bonfire, done, lvl }]));
// weapons: [id, max level] (type 3: +15 path, 1: unique +5, 0: none)
const weapons = read('MeleeWeapons.txt').map(m => [+m[1], m[3] === '3' ? 15 : m[3] === '0' ? 0 : 5]);
const groups = {};
for (const m of read('Armor.txt')) (groups[Math.floor(+m[1] / 10000)] ||= []).push(+m[1]);
const sets = Object.values(groups).filter(s => s.length === 4);
const rings = read('Rings.txt').map(m => +m[1]);
fs.writeFileSync(path.join(__dirname, '..', 'src', 'darksouls.json'), JSON.stringify({ bosses, weapons, sets, rings }));
console.log(Object.keys(bosses).length, 'bosses,', weapons.length, 'weapons,', sets.length, 'sets,', rings.length, 'rings');
