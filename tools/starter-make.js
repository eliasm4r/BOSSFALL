// Makes src/starters/<game>.gz, the character BOSSFALL lends to players who have no save: node tools/starter-make.js
// From this PC's own saves (only read): the first slot is kept, and everything personal goes (names, SteamID, group passwords, the other
// players met online, match history). Entries are stored decrypted, their checksum and IV zeroed: src/starter.js puts them back.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { execFileSync } = require('child_process');
const { GAMES, entries, crypt } = require('../src/starter.js');
const docs = execFileSync('powershell', ['-NoProfile', '-Command', "[Environment]::GetFolderPath('MyDocuments')"], { encoding: 'utf8' }).trim();
const ROOTS = { darksouls: docs + '/NBGI/DARK SOULS REMASTERED', eldenring: process.env.APPDATA + '/EldenRing', sekiro: process.env.APPDATA + '/Sekiro', nightreign: process.env.APPDATA + '/Nightreign' };
const NAME = 'BOSSFALL', out = path.join(__dirname, '..', 'src', 'starters');
fs.mkdirSync(out, { recursive: true });
// Monster Hunter: World encrypts its save, so its hunter comes from the game's memory: node tools/starter-make.js mhw <the 3 hunters, 0x26CC00 bytes each>
// The first is kept, the third (empty) gives the default for everything about other players (cards, squads, palicoes met), and the saved outfits and chat texts.
if (process.argv[2] === 'mhw') {
  const d = fs.readFileSync(process.argv[3]), S = 0x26CC00, h = d.subarray(0, S), none = d.subarray(2 * S, 3 * S);
  if (h[0x38] !== 1 || none[0x38] !== 0) throw new Error('hunter 1 must exist and hunter 3 must not');
  for (const [a, b] of [[0x103500, 0x1044c0], [0x10cbe8, 0x269c40]]) none.copy(h, a, a, b);
  for (const at of [0x50, 0x10261c]) { h.fill(0, at, at + 32); h.write(NAME, at); }
  for (let p = -1; (p = h.indexOf(Buffer.from('01001001', 'hex'), p + 1)) >= 4;) if (h.readUInt32LE(p - 4) > 1000) throw new Error('a SteamID at ' + (p - 4).toString(16));
  const gz = zlib.gzipSync(h, { level: 9 }); fs.writeFileSync(path.join(out, 'mhw.gz'), gz); console.log('mhw', (gz.length / 1024).toFixed(0) + ' KB');
  process.exit();
}
for (const game of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(GAMES)) {
  const G = GAMES[game], id = fs.readdirSync(ROOTS[game]).find(d => fs.existsSync(path.join(ROOTS[game], d, G.file)));
  const file = fs.readFileSync(path.join(ROOTS[game], id, G.file)), e = entries(file, G).map(x => { const d = crypt(x, G, false); x.head.fill(0); d.copy(x.data); return x.data; });
  for (let i = 1; i < 10; i++) if (e[i].some((b, k) => b && k >= 4 && k < e[i].length - 64)) { console.log(game, 'slot', i, 'emptied'); e[i].fill(0, 4); }
  const name = (d, at, max = 16) => { d.fill(0, at, at + max * 2); d.write(NAME, at, 'utf16le'); };
  const me = Buffer.from(({ darksouls: () => e[0].toString('utf16le', 0xf8, 0x118), eldenring: () => e[10].toString('utf16le', 0x195e, 0x197e), nightreign: () => e[10].toString('utf16le', 0x1962, 0x1982), sekiro: () => '' })[game]().split('\0')[0], 'utf16le');
  if (game === 'eldenring') {
    const sid = G.ids[0][1]; // the slot ends with: online data (0x20000), weather, time, version, SteamID, activity, DLC, hash, then leftovers
    e[0].fill(0, sid - 0x28 - 0x20000, sid - 0x28); e[0].fill(0, sid + 0x200);
    e[10].fill(0, 0x1460, 0x14e0); // group passwords
  }
  if (game === 'nightreign') {
    e[10].fill(0, 0x1460, 0x14e0);
    e[10].fill(0, 0x5498, 0x5498 + e[10].readUInt32LE(0x5494)); // match history, with the names of the others
    e[12].fill(0, 4, 0x400004); e[13].fill(0, 4, 0x200004); // results and players met (the size stays)
  }
  if (me.length) for (const d of e) for (let p; (p = d.indexOf(me)) >= 0;) { name(d, p, Math.max(me.length / 2, NAME.length)); }
  for (const [i, at] of G.ids) e[i].fill(0, at, at + 8);
  const acc = Buffer.alloc(4); acc.writeUInt32LE(Number(BigInt(id) & 0xffffffffn));
  for (const d of e) if (d.includes(acc)) throw new Error(game + ': account number still there');
  // any SteamID (a player: 0x01100001 in the high half) met by aligned or unaligned bytes
  for (const d of e) for (let p = -1; (p = d.indexOf(Buffer.from('01001001', 'hex'), p + 1)) >= 4;) if (d.readUInt32LE(p - 4) > 1000) throw new Error(`${game}: a SteamID in entry ${e.indexOf(d)} at ${(p - 4).toString(16)}`);
  const gz = zlib.gzipSync(file, { level: 9 });
  fs.writeFileSync(path.join(out, game + '.gz'), gz); console.log(game, (gz.length / 1024).toFixed(0) + ' KB');
}
