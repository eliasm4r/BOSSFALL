// Contact sheets of every boss picture (shipped cache + this PC's cache), to spot wrong ones by eye.
// Writes tools/sheets/sheet-N.png, 40 per sheet, each labelled "game / boss".
// Run: node_modules\electron\dist\electron.exe tools\images-sheet.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
app.whenReady().then(async () => {
  let local = {};
  try { local = JSON.parse(fs.readFileSync(path.join(app.getPath('appData'), 'BOSSFALL', 'images.json'), 'utf8')); } catch {}
  const cache = { ...require('../src/images.json'), ...local };
  const games = require('../src/bosses.json');
  const items = [];
  for (const g of games) if (g.wiki) for (const b of g.bosses) items.push({ label: g.name + ' / ' + b, url: /^https:/.test(g.img?.[b] || '') ? g.img[b] : cache[g.wiki + '|' + (g.img?.[b] || b)] || '' });
  const out = path.join(__dirname, 'sheets');
  fs.mkdirSync(out, { recursive: true });
  const W = new BrowserWindow({ width: 1600, height: 1000, show: false, webPreferences: { offscreen: true } });
  for (let s = 0; s * 40 < items.length; s++) {
    const cells = items.slice(s * 40, s * 40 + 40).map((it, i) => `<div><img src="${it.url}"><p>${s * 40 + i}. ${it.label.replace(/</g, '')}</p></div>`).join('');
    const html = `<body style="margin:0;background:#222;font:12px sans-serif;color:#fff;display:grid;grid-template-columns:repeat(8,1fr);gap:4px">
      <style>div{height:196px;overflow:hidden}img{width:100%;height:160px;object-fit:contain;background:#444}p{margin:1px;font-size:11px;line-height:13px;height:28px;overflow:hidden}</style>${cells}</body>`;
    await W.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    await new Promise(r => setTimeout(r, 6000));
    fs.writeFileSync(path.join(out, `sheet-${s}.png`), (await W.webContents.capturePage()).toPNG());
  }
  fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(items, null, 1));
  console.log('sheets:', Math.ceil(items.length / 40), 'items:', items.length);
  app.exit(0);
});
