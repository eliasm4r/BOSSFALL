// Check: a guest cannot untick, suggests it instead; everybody sees the suggestion and only the host answers.
// Run: python tools/hidden-run.py 55 node_modules/electron/dist/electron.exe tools/asks-check.js [folder for the pictures]   (temp profile, muted, needs the PeerJS server)
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..'), OUT = process.argv.at(-1).endsWith('.js') ? null : process.argv.at(-1);
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'bossfall-asks-')));
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.on('web-contents-created', (_e, wc) => { wc.setAudioMuted(true); wc.on('console-message', e => { if (e.level === 'error') console.log('page error', e.message); }); });
require('../main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const js = (w, code) => w.webContents.executeJavaScript(`(() => { ${code} })()`, true);
let ok = true;
const eq = (what, a, b) => { if (a !== b) ok = false; console.log(a === b ? 'ok  ' : 'FAIL', what, a === b ? '' : `got ${a}, want ${b}`); };
const until = async (w, code) => { for (let i = 0; i < 60; i++) { const v = await js(w, code); if (v) return v; await wait(250); } };
app.whenReady().then(async () => {
  const A = BrowserWindow.getAllWindows()[0], open = async () => { const w = new BrowserWindow({ show: false, width: 1440, height: 900, webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true } }); await w.loadFile(path.join(ROOT, 'src', 'index.html')); return w; };
  await until(A, `return !!document.querySelector('#name')`);
  await js(A, `document.querySelector('#name').value='Hote'; document.querySelector('[data-act=create]').click()`);
  const code = await until(A, `return document.querySelector('#lobby .code')?.textContent`);
  if (!code) { console.log('FAIL no room'); return app.exit(1); }
  await js(A, `document.querySelector('[data-act=none]').click()`); await wait(200);
  for (const id of [1245620, 814380]) { await js(A, `document.querySelector('.tile[data-id="${id}"]').click()`); await wait(200); }
  const guests = [await open(), await open()], [B, C] = guests;
  for (const [i, w] of guests.entries()) { // same profile: another player id for the second one
    await until(w, `return !!document.querySelector('#name')`);
    if (i) { await w.webContents.executeJavaScript(`api.getSettings().then(s => api.saveSettings({ ...s, clientId: 'guestnumber2' }))`, true); await w.webContents.reload(); await wait(1500); await until(w, `return !!document.querySelector('#name')`); }
    await js(w, `document.querySelector('#name').value='Pote${i + 1}'; document.querySelector('#code').value='${code}'; document.querySelector('[data-act=join]').click()`);
    await until(w, `return !!document.querySelector('#lobby')`);
  }
  eq('players', await until(A, `return document.querySelectorAll('.chip.on').length === 3 && 3`), 3);
  const asks = w => js(w, `const b=document.querySelector('#asks'); return b.hidden ? 0 : b.querySelectorAll('.ask').length`);
  const modal = (w, id) => js(w, `document.querySelector('.tile[data-id="${id}"]').click()`);
  await modal(B, 1245620); await wait(300);
  eq('guest boxes are locked', await js(B, `return [...document.querySelectorAll('[data-ex]')].every(x => x.disabled) && !document.querySelector('[data-act=exnone]')`), true);
  if (OUT) fs.writeFileSync(path.join(OUT, 'asks-guest-modal.png'), (await B.webContents.capturePage()).toPNG());
  await js(B, `document.querySelector('[data-act=ask][data-boss="Fire Giant"]').click(); document.querySelector('[data-act=ask][data-boss="Fire Giant"]').click(); document.querySelector('[data-act=ask]:not([data-boss])').click(); document.querySelector('[data-act=close]').click()`);
  await until(C, `return document.querySelectorAll('.ask').length === 2`);
  eq('host sees both, no duplicate', await asks(A), 2); eq('the other guest too', await asks(C), 2);
  eq('only the host has buttons', [await js(A, `return document.querySelectorAll('[data-act=askyes]').length`), await js(C, `return document.querySelectorAll('[data-act=askyes]').length`)].join(), '2,0');
  if (OUT) { fs.writeFileSync(path.join(OUT, 'asks-host.png'), (await A.webContents.capturePage()).toPNG()); fs.writeFileSync(path.join(OUT, 'asks-guest.png'), (await C.webContents.capturePage()).toPNG()); }
  await js(A, `document.querySelectorAll('[data-act=askyes]')[0].click()`);
  await until(C, `return document.querySelectorAll('.ask').length === 1`);
  eq('everybody is told', await js(C, `return /Fire Giant/.test(document.querySelector('#toast').textContent)`), true);
  eq('one boss less for all', [await js(A, `return document.querySelector('.tile[data-id="1245620"] .ex').textContent`), await js(C, `return document.querySelector('.tile[data-id="1245620"] .ex').textContent`)].map(x => x.split('/')[0]).join(), '21,21');
  await js(A, `document.querySelector('[data-act=askno]').click()`); await wait(700);
  eq('refused: still ticked', await js(C, `return document.querySelector('.tile[data-id="1245620"]').classList.contains('sel') && document.querySelector('#asks').hidden`), true);
  await modal(C, 814380); await wait(300); await js(C, `document.querySelector('[data-act=ask]:not([data-boss])').click(); document.querySelector('[data-act=close]').click()`);
  await until(A, `return !!document.querySelector('[data-act=askyes]')`); await js(A, `document.querySelector('[data-act=askyes]').click()`); await wait(700);
  eq('accepted: game unticked for all', await js(B, `return document.querySelector('.tile[data-id="814380"]').classList.contains('sel')`), false);
  console.log(ok ? 'PASS' : 'FAILED'); app.exit(ok ? 0 : 1);
});
