// For a player without a save: a ready character lent by BOSSFALL (src/starters, made by tools/starter-make.js), signed with their SteamID.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const md5 = b => crypto.createHash('md5').update(b).digest();

// Save files: BND4 with 10 character slots (entries 0 to 9) then the profile. Each entry starts with `head` bytes (checksum and / or IV).
// ids: where the SteamID is, [entry, place in its data].
const GAMES = {
  darksouls: { file: 'DRAKS0005.sl2', head: 32, key: '0123456789ABCDEFFEDCBA9876543210', ids: [] },
  eldenring: { file: 'ER0000.sl2', head: 16, ids: [[0, 0x217489], [10, 4]] },
  sekiro: { file: 'S0000.sl2', head: 16, ids: [[0, 0x33e54], [10, 0x24]] },
  nightreign: { file: 'NR0000.sl2', head: 16, key: '18F6326605BD178A5524523AC0A0C609', inside: true, ids: [[0, 0x99ddc], [10, 8]] }, // checksum inside, after the data
};
const entries = (file, { head }) => Array.from({ length: file.readUInt32LE(12) }, (_, i) => {
  const at = 0x40 + i * 0x20, off = file.readUInt32LE(at + 0x10), size = file.readUInt32LE(at + 8);
  return { head: file.subarray(off, off + head), data: file.subarray(off + head, off + size) };
});
function crypt({ head, data }, { key }, on) {
  if (!key) return data;
  const c = (on ? crypto.createCipheriv : crypto.createDecipheriv)('aes-128-cbc', Buffer.from(key, 'hex'), head.subarray(-16));
  c.setAutoPadding(false);
  return Buffer.concat([c.update(data), c.final()]);
}

// Does this save hold a character? An empty slot is all zeros but its size and checksum.
function hasCharacter(file, game) {
  try { return entries(file, GAMES[game]).slice(0, 10).some(e => { let n = 0; for (const b of crypt(e, GAMES[game], false)) if (b && ++n > 1000) return true; return false; }); } catch { return true; } // unknown: the player's own
}

const unpack = game => zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'starters', game + '.gz')));

function starter(game, steamId) {
  const G = GAMES[game], file = unpack(game), all = entries(file, G);
  for (const [i, at] of G.ids) all[i].data.writeBigUInt64LE(BigInt(steamId), at);
  for (const e of all) {
    if (G.inside) { const end = 4 + e.data.readUInt32LE(0) - 16; md5(e.data.subarray(4, end)).copy(e.data, end); }
    crypt(e, G, true).copy(e.data);
    if (!G.inside) md5(G.key ? Buffer.concat([e.head.subarray(16), e.data]) : e.data).copy(e.head);
  }
  return file;
}

// Copies every save of the game to <name>.bf2, the file the mods make it use. The Steam account in use always gets one: its own, or the starter.
// True when the starter is the one used.
function copySaves(game, root, { steamId, lend }, folder = String) { // lend: a self-test plays as if there were no save
  const { file } = GAMES[game], to = file.replace('.sl2', '.bf2');
  const mine = steamId && folder(steamId);
  let own = false, any = false;
  for (const id of fs.existsSync(root) ? fs.readdirSync(root) : []) {
    const sl2 = path.join(root, id, file);
    if (lend || !fs.existsSync(sl2)) continue;
    any = true;
    if (id === mine && !hasCharacter(fs.readFileSync(sl2), game)) continue;
    fs.copyFileSync(sl2, path.join(root, id, to));
    if (id === mine) own = true;
  }
  if (own || (!mine && any)) return false;
  if (!mine) return null; // no save, and no idea who is playing
  fs.mkdirSync(path.join(root, mine), { recursive: true });
  fs.writeFileSync(path.join(root, mine, to), starter(game, steamId));
  fs.rmSync(path.join(root, mine, to + '.bak'), { force: true }); // the game's own safety copy, of another character
  return true;
}

module.exports = { GAMES, entries, crypt, hasCharacter, starter, unpack, copySaves };
