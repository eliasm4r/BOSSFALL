const test = require('node:test');
const assert = require('node:assert');
const { bossImage, scoreFile } = require('../src/wiki.js');

// Fake Fandom API: search -> page title, images list -> filenames, imageinfo -> urls.
const api = ({ title, files = [], lead = null, missing = [] }) => async url => {
  const u = new URL(url);
  const p = Object.fromEntries(u.searchParams);
  let body;
  if (p.generator === 'search') body = title ? { query: { pages: { 1: { index: 1, title, thumbnail: lead ? { source: lead } : undefined } } } } : {};
  else if (p.prop === 'images') body = { query: { pages: { 1: { images: files.map(f => ({ title: 'File:' + f })) } } } };
  else if (p.prop === 'imageinfo') body = { query: { pages: Object.fromEntries(p.titles.split('|').map((t, i) => [missing.includes(t.slice(5)) ? -1 - i : i + 1, missing.includes(t.slice(5)) ? { title: t, missing: '' } : { title: t, imageinfo: [{ url: 'https://img/' + t.slice(5), thumburl: 'https://img/thumb/' + t.slice(5) }] }])) } };
  return { ok: true, json: async () => body };
};

test('picks the page file that matches the boss name, preferring animated GIFs', async () => {
  const f = api({ title: 'Mantis Lords', lead: 'https://lead.png', files: ['HK_cover_art.png', 'Mantis_Lords_icon.png', 'B_Mantis_Lords.png', 'Mantis_Lords_idle.gif', 'Map_Fungal.png'] });
  assert.strictEqual(await bossImage('hollowknight', 'Mantis Lords', f), 'https://img/Mantis_Lords_idle.gif');
});

test('uses a thumbnail for still images, falls back to the lead image when no file matches', async () => {
  const still = api({ title: 'Lace', files: ['Lace.png'] });
  assert.strictEqual(await bossImage('hollowknight', 'Lace', still), 'https://img/thumb/Lace.png');
  const none = api({ title: 'Widow', lead: 'https://lead.png', files: ['SilksongPromo3.jpg'] });
  assert.strictEqual(await bossImage('hollowknight', 'Widow', none), 'https://lead.png');
});

test('custom search term (FNAF nights -> animatronic)', async () => {
  let searched;
  const f = async url => { const p = new URL(url).searchParams; if (p.get('generator')) searched = p.get('gsrsearch'); return api({ title: 'Springtrap', files: ['Springtrap.gif'] })(url); };
  assert.strictEqual(await bossImage('freddy-fazbears-pizza', 'Nightmare', f, 'Springtrap'), 'https://img/Springtrap.gif');
  assert.strictEqual(searched, 'Springtrap');
});

test('returns null when nothing is found or the network fails', async () => {
  assert.strictEqual(await bossImage('x', 'y', api({ title: null })), null);
  assert.strictEqual(await bossImage('x', 'y', async () => { throw new Error('offline'); }), null);
});

test('scoreFile rejects covers, logos, maps and icons', () => {
  assert.ok(scoreFile('Malenia_Blade_of_Miquella.png', 'Malenia, Blade of Miquella') > 0);
  for (const bad of ['Elden_Ring_cover.jpg', 'Malenia_icon.png', 'Malenia_map.png', 'Logo.png', 'Malenia.ogg', 'Malenia.svg'])
    assert.ok(scoreFile(bad, 'Malenia, Blade of Miquella') <= 0, bad);
});

test('scoreFile prefers the exact boss name over bestiary sketches, statues and arenas', () => {
  const s = f => scoreFile(f, 'Pure Vessel');
  assert.ok(s('Pure Vessel.png') > s('B Pure Vessel.png'));
  assert.ok(s('Pure Vessel.png') > s('Statue Pure Vessel.png'));
  assert.ok(s('Pure Vessel.png') > s('Godhome Arena Pure Vessel.png'));
  assert.ok(s('Pure Vessel.png') > s('Pure Vessel Stagger.png'));
});

test('skips a best file that does not exist on the wiki (red link)', async () => {
  const f = api({ title: 'Pure Vessel', lead: 'https://lead.png', files: ['Pure Vessel.png', 'B Pure Vessel.png', 'Pure Vessel Stagger.png'], missing: ['Pure Vessel.png'] });
  assert.strictEqual(await bossImage('hollowknight', 'Pure Vessel', f), 'https://img/thumb/Pure Vessel Stagger.png');
});
