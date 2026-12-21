// Dev smoke test: host + guest windows here, third player in guest2.js. Full flow, screenshots.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const OUT = __dirname;
app.on('web-contents-created', (_e, wc) => wc.setAudioMuted(true)); // tests stay silent
require('E:/BossRush/main.js');

const wait = ms => new Promise(r => setTimeout(r, ms));
const js = (w, code) => w.webContents.executeJavaScript(code, true);
const shot = async (w, name) => fs.writeFileSync(path.join(OUT, name), (await w.webContents.capturePage()).toPNG());
const log = (...a) => console.log('[smoke]', ...a);
try { fs.unlinkSync(path.join(OUT, 'code.txt')); } catch {}

app.whenReady().then(async () => {
  await wait(1500);
  const A = BrowserWindow.getAllWindows()[0];
  const B = new BrowserWindow({ width: 1440, height: 900, webPreferences: { preload: 'E:/BossRush/preload.js', contextIsolation: true } });
  await B.loadFile('E:/BossRush/src/index.html');
  for (const w of [A, B]) w.webContents.on('console-message', (_e, _l, msg) => log('console', msg));
  await wait(1500);
  await shot(A, 's1-home.png');

  // solo first
  await js(A, `document.querySelector('#name').value='Testeur'; document.querySelector('[data-act=solo]').click()`);
  await wait(500);
  log('solo code', await js(A, `document.querySelector('.code')?.textContent`), 'selected favs', await js(A, `document.querySelectorAll('.tile.sel').length`));
  await js(A, `document.querySelector('[data-act=quit]').click()`);
  await wait(300);

  await js(A, `document.querySelector('#name').value='Testeur'; document.querySelector('[data-act=create]').click()`);
  let code;
  for (let i = 0; i < 30 && !code; i++) { await wait(500); code = await js(A, `document.querySelector('.code')?.textContent`); }
  log('room code', code);
  if (!code) return app.exit(1);
  fs.writeFileSync(path.join(OUT, 'code.txt'), code);

  await js(B, `document.querySelector('#name').value='Pote'; document.querySelector('#code').value='${code}'; document.querySelector('[data-act=join]').click()`);
  let n = 0;
  for (let i = 0; i < 60 && n < 3; i++) { await wait(500); n = await js(A, `document.querySelectorAll('.chip.on').length`); }
  log('players online', n);
  await js(A, `document.querySelector('[data-act=favs]').click()`); await wait(300); await js(A, `const h=document.querySelector('#o-hard'); h.checked=true; h.dispatchEvent(new Event('change',{bubbles:true}))`);
  await wait(4000); // let boss pictures prefetch
  log('selected', await js(A, `document.querySelectorAll('.tile.sel').length`));
  await shot(A, 's2-lobby-host.png');

  await js(A, `document.querySelector('[data-act=start]').click()`);
  await wait(800);
  await shot(B, 's4-rolling.png');
  await wait(5000);
  await shot(A, 's5-race-host.png');
  await shot(B, 's6-race-guest.png');
  log('rows on guest', await js(B, `document.querySelectorAll('section[data-pid]').length`));
  log('guest card pictures', await js(B, `(() => { const im=[...document.querySelectorAll('.card > img')]; return im.length+' cards, wiki '+im.filter(i=>i.src.includes('wikia')).length+', loaded '+im.filter(i=>i.complete&&i.naturalWidth>1).length+', hard '+document.querySelectorAll('.card.hard').length })()`));

  await js(B, `document.querySelector('[data-act=win]').click()`);
  await js(A, `document.querySelector('[data-act=lose]').click()`);
  await wait(3000);
  log('scores', await js(A, `[...document.querySelectorAll('.sc')].map(e=>e.textContent).join(' | ')`));
  for (let i = 0; i < 5; i++) { await js(A, `document.querySelector('[data-act=win]').click()`); await wait(250); }
  await wait(2000);
  log('host overlay', await js(A, `document.querySelector('.win h1')?.textContent`));
  log('guest overlay', await js(B, `document.querySelector('.win h1')?.textContent`));
  await shot(B, 's7-guest-end.png');
  app.exit(0);
});
