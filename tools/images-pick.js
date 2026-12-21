// Candidate pictures for bosses whose picture is wrong, to pick the right one by eye.
// node tools/images-pick.js <index,...>  (indexes of tools/sheets/index.json) -> tools/pick/cands.json
// then: electron tools/images-pick.js --sheets  -> tools/pick/pick-N.png (5 bosses x 8 candidates per sheet)
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, 'pick');
const TAG = { 'Final Fantasy XVI': 'FFXVI', 'Final Fantasy VII Remake Intergrade': 'FFVIIR', 'Kirby and the Forgotten Land': 'KatFL',
  'Dark Souls II: Scholar of the First Sin': 'DS2', 'Hollow Knight: Silksong': 'Silksong', 'Monster Hunter Wilds': 'MHWilds' };
const BAD = /icon|logo|cover|map|achievement|badge|soul of|ring|card|figure|nendoroid|plush|merch|sprite_?sheet|spacer|stub/i;

async function collect(list) {
  const items = require('./sheets/index.json');
  const games = require('../src/bosses.json');
  const out = [];
  for (const i of list) {
    const [gname, ...rest] = items[i].label.split(' / '); const boss = rest.join(' / ');
    const g = games.find(x => x.name === gname);
    const get = p => fetch(`https://${g.wiki}.fandom.com/api.php?format=json&` + new URLSearchParams(p)).then(r => r.json()).catch(() => ({}));
    const s = await get({ action: 'query', list: 'search', srsearch: boss, srlimit: '1' });
    const title = s.query?.search?.[0]?.title;
    const names = new Set();
    if (title) for (const im of Object.values((await get({ action: 'query', titles: title, prop: 'images', imlimit: '500' })).query?.pages || {})[0]?.images || []) names.add(im.title);
    for (const q of [boss, TAG[gname] && TAG[gname] + ' ' + boss].filter(Boolean))
      for (const r of (await get({ action: 'query', list: 'search', srnamespace: '6', srsearch: q, srlimit: '30' })).query?.search || []) names.add(r.title);
    const files = [...names].filter(f => /\.(png|jpe?g|webp)$/i.test(f) && !BAD.test(f));
    const cands = [];
    for (let k = 0; k < files.length && cands.length < 40; k += 40) {
      const info = await get({ action: 'query', titles: files.slice(k, k + 40).join('|'), prop: 'imageinfo', iiprop: 'url|size', iiurlwidth: '400' });
      for (const p of Object.values(info.query?.pages || {})) { const ii = p.imageinfo?.[0]; if (ii && ii.width >= 200 && ii.height >= 150) cands.push({ file: p.title, url: ii.thumburl || ii.url, w: ii.width }); }
    }
    // file names that mention the boss (and the game's tag) first
    const words = boss.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2);
    const score = c => words.filter(w => c.file.toLowerCase().includes(w)).length * 2 + (TAG[gname] && c.file.includes(TAG[gname]) ? 3 : 0);
    cands.sort((a, b) => score(b) - score(a));
    out.push({ i, game: gname, boss, wiki: g.wiki, cands: cands.slice(0, 8) });
    console.log(i, gname, '/', boss, cands.length);
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'cands.json'), JSON.stringify(out, null, 1));
}

async function sheets() {
  const { app, BrowserWindow } = require('electron');
  await app.whenReady();
  const all = JSON.parse(fs.readFileSync(path.join(OUT, 'cands.json'), 'utf8'));
  const W = new BrowserWindow({ width: 1600, height: 1000, show: false, webPreferences: { offscreen: true } });
  for (let s = 0; s * 5 < all.length; s++) {
    const rows = all.slice(s * 5, s * 5 + 5).map(b => `<div class=r><p>${b.i}. ${b.game} / ${b.boss}</p>${b.cands.map((c, k) => `<div><img src="${c.url}"><span>${k}</span></div>`).join('') || '<b>aucune image</b>'}</div>`).join('');
    const html = `<body style="margin:0;background:#222;color:#fff;font:12px sans-serif"><style>.r{display:flex;height:198px;border-bottom:2px solid #555;position:relative}.r p{position:absolute;margin:0;z-index:2;background:#000c;padding:2px}.r div{width:200px;position:relative}img{width:198px;height:190px;object-fit:contain;background:#444}span{position:absolute;right:4px;bottom:6px;background:#c00;padding:1px 5px;font-weight:bold}</style>${rows}</body>`;
    await W.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    await new Promise(r => setTimeout(r, 7000));
    fs.writeFileSync(path.join(OUT, `pick-${s}.png`), (await W.webContents.capturePage()).toPNG());
  }
  console.log('pick sheets:', Math.ceil(all.length / 5));
  app.exit(0);
}

if (process.argv.includes('--sheets')) sheets(); else collect(process.argv[2].split(',').map(Number));
