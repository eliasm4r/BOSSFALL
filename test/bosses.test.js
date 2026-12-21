const test = require('node:test');
const assert = require('node:assert');
const db = require('../src/bosses.json');

test('boss database is well formed', () => {
  assert.ok(db.length >= 50, 'at least 50 games');
  const ids = new Set();
  for (const g of db) {
    // Steam appid, or a slug for games outside Steam (e.g. Kirby via a launcher)
    assert.ok((Number.isInteger(g.appid) && g.appid > 0) || /^[a-z][a-z0-9-]+$/.test(g.appid), g.name + ' appid');
    assert.ok(!ids.has(g.appid), 'duplicate appid ' + g.appid);
    ids.add(g.appid);
    assert.ok(typeof g.name === 'string' && g.name, 'name');
    assert.ok(g.bosses.length >= 2, g.name + ' has >=2 bosses');
    assert.strictEqual(new Set(g.bosses).size, g.bosses.length, g.name + ' has duplicate bosses');
    // Same words in another order is the same boss ("Isshin, the Sword Saint" / "Sword Saint Isshin").
    const words = b => (b.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [b]).filter(w => !['the', 'of', 'a'].includes(w)).sort().join(' ');
    assert.strictEqual(new Set(g.bosses.map(words)).size, g.bosses.length, g.name + ' has the same boss under two names');
    assert.ok(typeof g.wiki === 'string' && /^[a-z0-9-]*$/.test(g.wiki), g.name + ' wiki subdomain');
    for (const b of g.impossible || []) assert.ok(g.bosses.includes(b), `${g.name} impossible boss ${b} not in bosses`);
    for (const b of g.hard || []) assert.ok(g.bosses.includes(b), `${g.name} hard boss ${b} not in bosses`);
    if (g.play) assert.match(g.play, /^https:\/\//, `${g.name} play must be https`);
    for (const [boss, url] of Object.entries(g.links || {})) {
      assert.ok(g.bosses.includes(boss), `${g.name} link for unknown boss ${boss}`);
      assert.match(url, /^https:\/\//, `${g.name} link must be https`);
    }
  }
});

test('hand-picked pictures: each "img" key is a boss of its game, each value a search text, an https link or "-"', () => {
  for (const g of require('../src/bosses.json')) for (const [b, v] of Object.entries(g.img || {})) {
    assert.ok(g.bosses.includes(b), `${g.name}: img for unknown boss ${b}`);
    assert.ok(v === '-' || /^https:\/\//.test(v) || (typeof v === 'string' && v && !/^\w+:/.test(v)), `${g.name} / ${b}: ${v}`);
  }
});
