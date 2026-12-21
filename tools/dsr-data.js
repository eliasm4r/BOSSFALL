// Builds src/darksouls.json: boss "defeated" flags (as listed by SoulSplitter), nearest bonfire (DSR-Gadget's
// list), weapon/shield/armour/ring ids (DSR-Gadget's item lists), and from the player's own game files: stats needed and
// weight of the gear (GameParam), spot in front of each fog gate (MSB maps).
// Usage: node tools/dsr-data.js <folder with MeleeWeapons.txt, Shields.txt, Armor.txt, Rings.txt from
// github.com/JKAnderson/DSR-Gadget/tree/master/DSR-Gadget/Resources/Items> <DARK SOULS REMASTERED folder>
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const GAME = process.argv[3];
const read = f => fs.readFileSync(path.join(process.argv[2], f), 'utf8').split(/\r?\n/).map(l => l.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/)).filter(Boolean);
// Never a bonfire ending in 950: those stand in the boss's arena, and passing by wakes the boss.
// [bonfire, flag, upgrade level on the +15 scale, map, fog gate entity, zone where the game offers to cross it (the side the player stands on)]
const B = {
  'Asylum Demon': [1812960, 16, 0, 'm18_01_00_00', 1811990, 1812998],
  'Taurus Demon': [1012962, 11010901, 2, 'm10_01_00_00', 1011890, 1012898],
  'Bell Gargoyle': [1012964, 3, 4, 'm10_01_00_00', 1011990, 1012998],
  'Capra Demon': [1012960, 11010902, 5, 'm10_01_00_00', 1011790, 1012888],
  'Chaos Witch Quelaag': [1402961, 9, 6, 'm14_00_00_00', 1401990, 1402998],
  'Iron Golem': [1502961, 11, 8, 'm15_00_00_00', 1501990, 1502998],
  'Ornstein and Smough': [1512961, 12, 10, 'm15_01_00_00', 1511990, 1512998],
  'Great Grey Wolf Sif': [1202961, 5, 9, 'm12_00_00_00', 1201990, 1202998],
  'Four Kings': [1602961, 13, 12, 'm16_00_00_00', 1601990, 1602998],
  'Seath the Scaleless': [1702962, 14, 12, 'm17_00_00_00', 1701990, 1702998],
  'Gravelord Nito': [1312960, 7, 12, 'm13_01_00_00', 1311990, 1312998],
  // the ground there only loads from the arena's bonfire (the boss stays asleep), and drops 3 m just before the gate
  'Bed of Chaos': [1412950, 10, 13, 'm14_01_00_00', 1411990, 1412998, 0.5],
  'Gwyn, Lord of Cinder': [1802961, 15, 15, 'm18_00_00_00', 1801990, 1802998],
  'Knight Artorias': [1212962, 11210001, 13, 'm12_01_00_00', 1211890, 1212898],
  'Manus, Father of the Abyss': [1212964, 11210002, 15, 'm12_01_00_00', 1211990, 1212998],
  'Black Dragon Kalameet': [1212962, 11210004, 15], // open valley, no fog gate: stays at the bonfire
};
// MSB: entity id -> position and heading (degrees) of an object, or position of a zone.
function entity(map, id) {
  const d = fs.readFileSync(path.join(GAME, 'map', 'MapStudio', map + '.msb'));
  for (let o = 0; ;) {
    const n = d.readUInt32LE(o + 8), name = d.toString('latin1', d.readUInt32LE(o + 4), d.readUInt32LE(o + 4) + 15);
    if (name.startsWith('PARTS_PARAM_ST')) for (let i = 0; i < n - 1; i++) {
      const e = d.readUInt32LE(o + 12 + 4 * i), type = d.readUInt32LE(e + 4);
      if (type === 1 && d.readInt32LE(e + d.readUInt32LE(e + 0x58)) === id) return { x: d.readFloatLE(e + 0x14), y: d.readFloatLE(e + 0x18), z: d.readFloatLE(e + 0x1c), ry: d.readFloatLE(e + 0x24) };
    }
    if (name.startsWith('POINT_PARAM_ST')) for (let i = 0; i < n - 1; i++) {
      const e = d.readUInt32LE(o + 12 + 4 * i);
      if (d.readInt32LE(e + d.readUInt32LE(e + 0x34)) === id) return { x: d.readFloatLE(e + 0x10), y: d.readFloatLE(e + 0x14), z: d.readFloatLE(e + 0x18) };
    }
    o = d.readUInt32LE(o + 8 + 4 * n);
    if (!o) throw new Error(`entity ${id} not in ${map}`);
  }
}
// `m` metres before the gate, facing it: [x, y, z, angle in radians] (the game's angle 0 looks towards -z).
function spot(map, fogId, zoneId, m = 1.5) {
  const f = entity(map, fogId), b = entity(map, zoneId), a = f.ry * Math.PI / 180;
  let nx = Math.sin(a), nz = Math.cos(a);
  if ((b.x - f.x) * nx + (b.z - f.z) * nz < 0) { nx = -nx; nz = -nz; }
  return [f.x + m * nx, f.y + 0.2, f.z + m * nz, Math.atan2(nx, nz)].map(v => +v.toFixed(2));
}
// GameParam.parambnd.dcx: DCX (zlib) around a BND3 of param tables -> { row id: row bytes }.
const dcx = fs.readFileSync(path.join(GAME, 'param', 'GameParam', 'GameParam.parambnd.dcx'));
const bnd = zlib.inflateSync(dcx.subarray(dcx.indexOf('DCA\0') + 8));
function table(name) {
  for (let i = 0; i < bnd.readUInt32LE(0x10); i++) {
    const h = 0x20 + 24 * i, at = bnd.readUInt32LE(h + 16);
    if (!bnd.toString('latin1', at, bnd.indexOf(0, at)).endsWith(`\\${name}.param`)) continue;
    const p = bnd.subarray(bnd.readUInt32LE(h + 8)), rows = {};
    for (let r = 0; r < p.readUInt16LE(10); r++) rows[p.readUInt32LE(0x30 + 12 * r)] = p.subarray(p.readUInt32LE(0x34 + 12 * r));
    return rows;
  }
  throw new Error('no table ' + name);
}
const WEP = table('EquipParamWeapon'), PRO = table('EquipParamProtector');
const kg = v => +v.toFixed(1);
const bosses = Object.fromEntries(Object.entries(B).map(([n, [bonfire, done, lvl, map, fog, zone, m]]) => [n, { bonfire, done, lvl, ...(map && { fog: spot(map, fog, zone, m) }) }]));
// weapons and shields: [id, max upgrade, weight, strength, dexterity, intelligence, faith needed]
const MAX = { 0: 0, 1: 5, 2: 5, 3: 15, 4: 15 }; // DSR-Gadget upgrade paths
const arms = f => read(f).map(m => { const w = WEP[m[1]]; return [+m[1], MAX[m[3]], kg(w.readFloatLE(0xc)), w[0xed], w[0xee], w[0xef], w[0xf0]]; });
const weapons = arms('MeleeWeapons.txt'), shields = arms('Shields.txt');
const groups = {};
for (const m of read('Armor.txt')) (groups[Math.floor(+m[1] / 10000)] ||= []).push(+m[1]);
// armour sets: { ids: [head, chest, hands, legs], w: weight }
const sets = Object.values(groups).filter(s => s.length === 4).map(ids => ({ ids, w: kg(ids.reduce((t, id) => t + PRO[id].readFloatLE(0x20), 0)) }));
const rings = read('Rings.txt').map(m => +m[1]);
fs.writeFileSync(path.join(__dirname, '..', 'src', 'darksouls.json'), JSON.stringify({ bosses, weapons, shields, sets, rings }));
console.log(Object.keys(bosses).length, 'bosses,', weapons.length, 'weapons,', shields.length, 'shields,', sets.length, 'sets,', rings.length, 'rings');
