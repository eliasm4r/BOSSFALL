// Generates E:/BossRush/boss-difficiles.html: hard + impossible bosses with their picture.
const fs = require('fs');
const db = require('E:/BossRush/src/bosses.json');
const imgs = require('E:/BossRush/src/images.json');
const e = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const steam = g => typeof g.appid === 'number' ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appid}/library_600x900.jpg` : '';
const pic = (g, b) => imgs[g.wiki + '|' + (g.img?.[b] || b)] || g.cover || steam(g);

const games = db.filter(g => g.hard?.length || g.impossible?.length)
  .sort((a, b) => (!!b.fav - !!a.fav) || a.name.localeCompare(b.name));
let ni = 0, nh = 0;
const card = (g, b, cls) => `<figure class="${cls}"><img loading="lazy" referrerpolicy="no-referrer" src="${e(pic(g, b))}" alt="" onerror="this.src='${e(steam(g))}'"><figcaption>${e(b)}</figcaption></figure>`;
const rows = games.map(g => {
  const imp = g.impossible || [], hard = (g.hard || []).filter(b => !imp.includes(b));
  ni += imp.length; nh += hard.length;
  return `<section><h2>${e(g.name)}${g.fav ? ' <i>★</i>' : ''}</h2><div class="grid">${imp.map(b => card(g, b, 'imp')).join('')}${hard.map(b => card(g, b, 'hard')).join('')}</div></section>`;
}).join('\n');

fs.writeFileSync('E:/BossRush/boss-difficiles.html', `<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><title>BOSSFALL — Boss difficiles et impossibles</title>
<style>
body{margin:0;background:#050505;color:#e8dfe0;font:15px Inter,Segoe UI,sans-serif;padding:40px 5vw}
h1{font:400 46px 'Cormorant Garamond',Georgia,serif;letter-spacing:.3em;margin:0 0 6px;color:#fff;text-shadow:0 0 24px #ff1a2e}
.sum{color:#9a8b8d;margin-bottom:24px}.sum b{color:#fff}
.tag{display:inline-block;padding:3px 10px;border-radius:12px;margin-left:8px;font-size:13px}
section{border-top:1px solid #2a1a1c;padding:18px 0}
h2{font:600 18px Georgia,serif;margin:0 0 12px;color:#fff}h2 i{color:#ff1a2e;font-style:normal}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:14px}
figure{margin:0;position:relative;aspect-ratio:3/4;border-radius:10px;overflow:hidden;background:#140a0c}
figure img{width:100%;height:100%;object-fit:cover;display:block}
figcaption{position:absolute;inset:auto 0 0;padding:28px 9px 8px;font:600 13px Georgia,serif;color:#fff;background:linear-gradient(#0000,#000e)}
.hard{border:1px solid #ff1a2e;box-shadow:0 0 14px #ff1a2e66}
.imp{border:1px solid #ff1a2e;box-shadow:0 0 0 2px #000,0 0 22px 4px #ff1a2e;animation:pulse 1.8s ease-in-out infinite}
.imp img{filter:contrast(1.25) saturate(.7) brightness(.7)}
.imp figcaption{color:#ff4a5a;text-shadow:0 0 10px #ff1a2e}
.imp::before{content:'IMPOSSIBLE';position:absolute;z-index:1;top:8px;left:8px;font:700 10px Inter,sans-serif;letter-spacing:.18em;color:#fff;background:#000c;border:1px solid #ff1a2e;padding:3px 6px;border-radius:6px}
@keyframes pulse{50%{box-shadow:0 0 0 2px #000,0 0 34px 8px #ff1a2e}}
@media(prefers-reduced-motion:reduce){.imp{animation:none}}
</style>
<h1>BOSSFALL</h1>
<div class="sum"><b>${ni}</b> impossibles · <b>${nh}</b> difficiles · ${games.length} jeux <span class="tag imp" style="animation:none">Impossible</span><span class="tag hard">Difficile</span> &nbsp;★ favori</div>
${rows}
</html>`);
console.log(games.length, ni, nh);
