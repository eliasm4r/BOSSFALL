// Builds src/mhw.json (MH World random gear) from the public mhw-db.com API: node tools/mhw-data.js
// Keeps high- and master-rank armor pieces (rarity, slots, resistances), decorations (slot size, rarity, skill),
// and for each boss of src/bosses.json its elements and the skills that protect against it.
const fs = require('fs');
const path = require('path');

const get = async p => (await fetch('https://mhw-db.com/' + p)).json();
// Highest armor/decoration rarity per boss: how far in high rank the fight comes.
const CAP = { Anjanath: 6, Rathalos: 6, Diablos: 6, Bazelgeuse: 7, 'Vaal Hazak': 7, 'Kushala Daora': 7, Teostra: 7, Nergigante: 8, "Xeno'jiiva": 8,
  // Iceborne (master rank: rarity 9-12)
  Velkhana: 10, Namielle: 11, Rajang: 11, 'Shara Ishvalda': 11, 'Raging Brachydios': 12, "Safi'jiiva": 12, Alatreon: 12, Fatalis: 12 };
// Iceborne monsters missing from mhw-db.com: elements and protecting skills from the game.
const MANUAL = {
  Velkhana: { elements: ['ice'], protect: ['Ice Resistance'] },
  'Shara Ishvalda': { elements: [], protect: ['Tremor Resistance'] },
  'Raging Brachydios': { elements: [], protect: ['Blast Resistance'] },
  Alatreon: { elements: ['fire', 'ice', 'dragon'], protect: ['Fire Resistance', 'Ice Resistance', 'Dragon Resistance'] },
  Fatalis: { elements: ['fire', 'dragon'], protect: ['Fire Resistance', 'Dragon Resistance'] },
};
const RES = { fire: 'Fire Resistance', water: 'Water Resistance', ice: 'Ice Resistance', thunder: 'Thunder Resistance', dragon: 'Dragon Resistance' };

(async () => {
  const [armor, decos, monsters] = await Promise.all([get('armor'), get('decorations'), get('monsters')]);
  const names = require('../src/bosses.json').find(g => g.appid === 582010).bosses;
  const bosses = {};
  for (const n of names) {
    if (MANUAL[n]) { bosses[n] = { cap: CAP[n], ...MANUAL[n] }; continue; }
    const m = monsters.find(x => x.name === n);
    if (!m || !CAP[n]) throw new Error('boss inconnu : ' + n);
    const protect = [...m.elements.map(e => RES[e]), ...m.ailments.flatMap(a => a.protection.skills.map(s => s.name))].filter(Boolean);
    bosses[n] = { cap: CAP[n], elements: m.elements, protect: [...new Set(protect)] };
  }
  const pieces = armor.filter(a => a.rank !== 'low')
    .map(a => ({ name: a.name, type: a.type, rarity: a.rarity, slots: a.slots.map(s => s.rank), res: a.resistances }));
  const jewels = decos.filter(d => d.skills.length === 1)
    .map(d => ({ name: d.name, slot: d.slot, rarity: d.rarity, skill: d.skills[0].skillName }));
  const out = path.join(__dirname, '..', 'src', 'mhw.json');
  fs.writeFileSync(out, JSON.stringify({ bosses, pieces, jewels }));
  console.log(`${Object.keys(bosses).length} boss, ${pieces.length} pièces, ${jewels.length} joyaux -> ${out}`);
  for (const [n, b] of Object.entries(bosses)) console.log(n, JSON.stringify(b), jewels.filter(j => b.protect.includes(j.skill) && j.rarity <= b.cap).map(j => j.name).join(', '));
})();
