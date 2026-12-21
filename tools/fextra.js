// Boss pictures from Fextralife (one wiki per game: always the right version of the boss).
// Slow on purpose (one page every 4 s): the site blocks fast clients. Prints "game|boss|url" lines.
// Usage: node tools/fextra.js <sub>=<game name> ...   (bosses taken from tools/pick/cands.json without candidates)
const { execFileSync } = require('child_process');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
const subs = Object.fromEntries(process.argv.slice(2).map(a => a.split('=')).map(([s, g]) => [g, s]));
const todo = require('./pick/cands.json').filter(x => subs[x.game] && (!x.cands.length || process.env.ALL));
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (const b of todo) {
    let url = null;
    for (const name of [b.boss, b.boss.split(',')[0]]) {
      const page = encodeURIComponent(name.replace(/ /g, '_')).replace(/%2C/g, ',').replace(/%27/g, "'");
      let html = '';
      try { html = execFileSync('curl', ['-s', '-L', '-m', '20', '-A', UA, `https://${subs[b.game]}.wiki.fextralife.com/${page}`], { encoding: 'utf8', maxBuffer: 1 << 26 }); } catch {}
      const og = html.match(/og:image" content="([^"]+)/)?.[1];
      const words = name.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2);
      if (og && words.some(w => og.toLowerCase().includes(w))) { url = og; break; }
      await sleep(4000);
      if (name === b.boss.split(',')[0]) break;
    }
    console.log(`${b.game}|${b.boss}|${url || ''}`);
    await sleep(4000);
  }
})();
