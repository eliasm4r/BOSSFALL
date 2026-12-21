// Re-resolves every boss picture (2 at a time), merged into the shipped cache (a miss keeps the old one).
// A direct https URL in a game's "img" (bosses.json) is used as is.
const { bossImage } = require('E:/BossRush/src/wiki.js');
const db = require('E:/BossRush/src/bosses.json');
const fs = require('fs');
const F = 'E:/BossRush/src/images.json';
(async () => {
  const out = JSON.parse(fs.readFileSync(F, 'utf8'));
  const jobs = db.filter(g => g.wiki).flatMap(g => g.bosses.map(b => [g.wiki, b, g.img?.[b] || b]));
  let i = 0, hit = 0;
  const worker = async () => { while (i < jobs.length) { const [w, b, q] = jobs[i++]; const u = /^https:/.test(q) ? q : await bossImage(w, b, fetch, q); if (u) { out[w + '|' + q] = u; hit++; } await new Promise(r => setTimeout(r, 150)); } };
  await Promise.all([worker(), worker()]);
  fs.writeFileSync(F, JSON.stringify(out));
  console.log('missing', jobs.length, 'found now', hit, 'total', Object.keys(out).length);
})();
