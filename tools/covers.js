// Downloads Steam header + library art for every Steam game into src/covers (shipped with the app).
const fs = require('fs');
const db = require('E:/BossRush/src/bosses.json');
const dir = 'E:/BossRush/src/covers';
fs.mkdirSync(dir, { recursive: true });
(async () => {
  let ok = 0, miss = [];
  for (const g of db.filter(g => typeof g.appid === 'number')) for (const kind of ['header', 'library_600x900']) {
    const f = `${dir}/${g.appid}_${kind}.jpg`;
    if (fs.existsSync(f)) { ok++; continue; }
    const r = await fetch(`https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appid}/${kind}.jpg`);
    if (!r.ok) { miss.push(g.name + ' ' + kind); continue; }
    fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); ok++;
  }
  const size = fs.readdirSync(dir).reduce((s, f) => s + fs.statSync(dir + '/' + f).size, 0);
  console.log('covers', ok, 'missing', miss.length, miss.join(', '), 'total MB', (size / 1e6).toFixed(1));
})();
