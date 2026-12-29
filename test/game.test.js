const test = require('node:test');
const assert = require('node:assert');
const { createRace, succeed, fail, reroll, key } = require('../src/game.js');

const mk = (appid, n) => ({ appid, name: 'G' + appid, bosses: Array.from({ length: n }, (_, i) => appid + 'b' + i) });
const games = [mk(1, 4), mk(2, 4), mk(3, 4), mk(4, 4), mk(5, 4), mk(6, 4)];

test('both players get the same 5 games, each with their own boss', () => {
  const s = createRace(['p1', 'p2'], games);
  assert.strictEqual(s.games.length, 5);
  for (const id of ['p1', 'p2']) {
    const slots = s.players[id].slots;
    assert.strictEqual(slots.length, 5);
    slots.forEach((b, i) => assert.strictEqual(b.appid, s.games[i].appid));
    assert.strictEqual(s.players[id].index, 0);
  }
  assert.strictEqual(s.winner, null);
});

test('100% random: a game can come up several times in one run, never the same boss twice', () => {
  let repeated = false;
  for (let r = 0; r < 300 && !repeated; r++) {
    const s = createRace(['p1'], games);
    repeated = new Set(s.games.map(g => g.appid)).size < 5;
    assert.strictEqual(new Set(s.players.p1.slots.map(key)).size, 5);
  }
  assert.ok(repeated, 'games never repeated in 300 runs');
});

test('succeed advances, 5th success sets winner, then actions are no-ops', () => {
  let s = createRace(['p1', 'p2'], games);
  for (let i = 0; i < 4; i++) s = succeed(s, 'p1');
  assert.strictEqual(s.players.p1.index, 4);
  assert.strictEqual(s.winner, null);
  s = succeed(s, 'p1');
  assert.strictEqual(s.winner, 'p1');
  assert.deepStrictEqual(succeed(fail(s, 'p2'), 'p2'), s);
});

test('fail restarts the whole run: back to 0, every boss redrawn, games redrawn from the pool', () => {
  let s = createRace(['p1', 'p2'], games);
  s = succeed(succeed(s, 'p1'), 'p1');
  const before = s.players.p1.slots.map(key);
  const other = s.players.p2;
  s = fail(s, 'p1');
  const after = s.players.p1.slots;
  assert.strictEqual(s.players.p1.index, 0);
  assert.strictEqual(s.players.p1.fails, 1);
  after.forEach((b, i) => {
    assert.ok(games.some(g => g.appid === b.appid)); // from the selected games
    assert.notStrictEqual(key(b), before[i]); // 4 bosses per game: always a new one
  });
  assert.strictEqual(s.players.p2, other); // other players untouched
  let changed = false; // games are redrawn too, not just bosses
  for (let r = 0; r < 50 && !changed; r++) { s = fail(s, 'p1'); changed = s.players.p1.slots.some((b, i) => b.appid !== s.games[i].appid); }
  assert.ok(changed);
});

test('fail with own games per player redraws games too', () => {
  let s = createRace(['p1'], games, Math.random, {}, { sameGames: false });
  s = fail(s, 'p1');
  assert.strictEqual(s.players.p1.slots.length, 5);
  assert.strictEqual(new Set(s.players.p1.slots.map(key)).size, 5); // never the same boss twice
  assert.strictEqual(s.players.p1.index, 0);
});

test('excluded bosses are never drawn; a game fully excluded by one player is never picked', () => {
  const excluded = { p1: ['1b0', '1b1', '1b2'].map(b => '1:' + b), p2: games[1].bosses.map(b => '2:' + b) };
  for (let run = 0; run < 30; run++) {
    let s = createRace(['p1', 'p2'], games, Math.random, excluded);
    for (let i = 0; i < 5; i++) s = fail(fail(s, 'p1'), 'p2');
    assert.ok(!s.games.some(g => g.appid === 2));
    for (const b of s.players.p1.slots) assert.ok(!excluded.p1.includes(key(b)));
  }
});

test('fewer than 5 games or bosses still yields 5 slots without hanging', () => {
  let s = createRace(['p1', 'p2'], [mk(9, 1)]);
  assert.strictEqual(s.players.p1.slots.length, 5);
  s = fail(s, 'p1');
  assert.strictEqual(s.players.p1.slots[0].name, '9b0');
});

test('options: slot count, hard bosses only, own games per player', () => {
  const hg = games.map(g => ({ ...g, hard: [g.bosses[0]] }));
  let s = createRace(['p1', 'p2'], hg, Math.random, {}, { slots: 3, hardOnly: true });
  assert.strictEqual(s.players.p1.slots.length, 3);
  assert.ok(s.players.p1.slots.every(b => b.name.endsWith('b0')));
  for (let i = 0; i < 2; i++) s = succeed(s, 'p1');
  assert.strictEqual(s.winner, null);
  s = succeed(s, 'p1');
  assert.strictEqual(s.winner, 'p1');

  const own = createRace(['p1', 'p2'], games, Math.random, {}, { sameGames: false, slots: 6 });
  assert.strictEqual(own.players.p1.slots.length, 6);
  assert.strictEqual(new Set(own.players.p1.slots.map(key)).size, 6);
  assert.strictEqual(own.games.length, 0);
});

test('Monster Hunter: World comes up once per run at most, also after a loss or a reroll to another game', () => {
  const mhw = mk(582010, 4), count = s => s.players.p1.slots.filter(b => b.appid === 582010).length;
  let seen = 0;
  for (let k = 0; k < 200; k++) {
    let s = createRace(['p1'], [mhw, mk(1, 9)], Math.random, {}, { slots: 5 }); seen += count(s);
    assert.ok(count(s) <= 1);
    s = fail(s, 'p1'); assert.ok(count(s) <= 1);
    for (let i = 0; i < 5; i++) { s = reroll(s, 'p1', i, Math.random, true); assert.ok(count(s) <= 1); }
  }
  assert.ok(seen > 0);
  assert.strictEqual(count(createRace(['p1'], [mhw], Math.random, {}, { slots: 3 })), 3); // the only game ticked
});

test('reroll swaps one boss for another of the same game, never a beaten one', () => {
  const s = createRace(['p1', 'p2'], [mk(1, 3)], Math.random, {}, { slots: 2 }), was = s.players.p1.slots;
  const r = reroll(s, 'p1', 1);
  assert.notStrictEqual(r.players.p1.slots[1].name, was[1].name);
  assert.notStrictEqual(r.players.p1.slots[1].name, was[0].name); // a third boss was free
  assert.strictEqual(r.players.p1.slots[0], was[0]);
  assert.strictEqual(r.players.p2, s.players.p2);
  assert.strictEqual(reroll(succeed(s, 'p1'), 'p1', 0).players.p1.slots[0], was[0]);
  assert.strictEqual(reroll(s, 'p1', 9), s);
  const one = createRace(['p1'], [mk(1, 1)], Math.random, {}, { slots: 1 });
  assert.strictEqual(reroll(one, 'p1', 0), one);
  assert.strictEqual(reroll(one, 'p1', 0, Math.random, true), one); // another game asked, only one in the race
  for (let k = 0; k < 30; k++) { // another game: always one of the race where this player has a boss left
    const m = createRace(['p1', 'p2'], [mk(1, 3), mk(2, 3), mk(3, 1)], Math.random, { p1: ['3:' + mk(3, 1).bosses[0]] }, { slots: 2 }), b = m.players.p1.slots[1];
    const n = reroll(m, 'p1', 1, Math.random, true).players.p1.slots;
    assert.ok(n[1].appid !== b.appid && n[1].appid !== 3 && mk(n[1].appid, 3).bosses.includes(n[1].name) && n[1].game === mk(n[1].appid, 3).name);
    assert.strictEqual(n[0], m.players.p1.slots[0]);
  }
});

test('hardOnly also draws impossible bosses', () => {
  const g = [{ appid: 1, name: 'A', bosses: ['x', 'y', 'z'], impossible: ['z'] }];
  const s = createRace(['p1'], g, Math.random, {}, { hardOnly: true, slots: 2 });
  assert.ok(s.players.p1.slots.every(b => b.name === 'z'));
});

test('hardOnly with no hard boss available gives a readable error', () => {
  assert.throws(() => createRace(['p1'], games, Math.random, {}, { hardOnly: true }), /difficile/i);
});

test('readable errors: no bosses at all, or a player excluded everything', () => {
  assert.throws(() => createRace(['p1'], []), /aucun/i);
  assert.throws(() => createRace(['p1', 'p2'], [mk(1, 2)], Math.random, { p2: ['1:1b0', '1:1b1'] }), /p2/);
});
