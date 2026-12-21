const test = require('node:test');
const assert = require('node:assert');
const { resolveSteamId, ownedGames, commonAppids } = require('../src/steam.js');

const ID = '76561198000000001';
const fakeFetch = routes => async url => {
  const hit = Object.keys(routes).find(k => url.includes(k));
  if (!hit) throw new Error('unexpected ' + url);
  return { ok: true, status: 200, json: async () => routes[hit] };
};

test('resolveSteamId accepts raw id, profile URL, vanity URL and bare vanity', async () => {
  const f = fakeFetch({ ResolveVanityURL: { response: { success: 1, steamid: ID } } });
  assert.strictEqual(await resolveSteamId(ID, 'k', f), ID);
  assert.strictEqual(await resolveSteamId(`https://steamcommunity.com/profiles/${ID}/`, 'k', f), ID);
  assert.strictEqual(await resolveSteamId('https://steamcommunity.com/id/monpseudo/', 'k', f), ID);
  assert.strictEqual(await resolveSteamId('  monpseudo ', 'k', f), ID);
});

test('resolveSteamId gives a readable error for unknown vanity', async () => {
  const f = fakeFetch({ ResolveVanityURL: { response: { success: 42 } } });
  await assert.rejects(resolveSteamId('nobody', 'k', f), /introuvable/i);
});

test('ownedGames returns appids, and a readable error for private profiles', async () => {
  const ok = fakeFetch({ GetOwnedGames: { response: { game_count: 2, games: [{ appid: 10, name: 'A' }, { appid: 20, name: 'B' }] } } });
  assert.deepStrictEqual(await ownedGames(ID, 'k', ok), [10, 20]);
  const priv = fakeFetch({ GetOwnedGames: { response: {} } });
  await assert.rejects(ownedGames(ID, 'k', priv), /priv/i);
});

test('missing key gives a readable error', async () => {
  await assert.rejects(ownedGames(ID, '', fakeFetch({})), /clé/i);
});

test('commonAppids intersects libraries', () => {
  assert.deepStrictEqual(commonAppids([[1, 2, 3], [3, 2, 9]]).sort(), [2, 3]);
});
