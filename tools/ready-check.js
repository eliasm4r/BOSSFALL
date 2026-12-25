// Checks "Is everyone ready?" with a host and a guest: python tools/hidden-run.py 60 node_modules/electron/dist/electron.exe tools/ready-check.js
// The answers of each PC are made up here, so no game folder is touched.
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'bf-ready-'));
app.setPath('userData', data);
app.on('web-contents-created', (_e, wc) => wc.setAudioMuted(true));
require('../main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const js = (w, code) => w.webContents.executeJavaScript(code, true).catch(e => { throw new Error(code + ' : ' + e.message); });
const until = async (w, code) => { for (let i = 0; i < 60; i++) { const v = await js(w, code); if (v) return v; await wait(250); } throw new Error('never: ' + code); };
const click = (w, act) => js(w, `document.querySelector('[data-act=${act}]').click()`);
const text = w => js(w, `document.querySelector('#check')?.innerText || ''`);
app.whenReady().then(async () => {
  try {
    await wait(1500);
    const A = BrowserWindow.getAllWindows()[0];
    const B = new BrowserWindow({ width: 1280, height: 800, webPreferences: { preload: path.join(__dirname, '../preload.js'), contextIsolation: true } });
    await B.loadFile(path.join(__dirname, '../src/index.html'));
    let lacking = true;
    ipcMain.removeHandler('setup:check');
    ipcMain.handle('setup:check', (e, wanted) => (lacking && e.sender === B.webContents ? [{ ...wanted[0], what: 'tModLoader' }] : []));
    await js(A, `document.querySelector('#name').value='Hote'`); await click(A, 'create');
    const code = await until(A, `document.querySelector('.code')?.textContent`);
    await js(B, `document.querySelector('#name').value='Invite'; document.querySelector('#code').value='${code}'`); await click(B, 'join');
    await until(A, `document.querySelectorAll('.chip.on').length === 2`);
    await click(A, 'none'); await js(A, `[...document.querySelectorAll('.tile')].slice(0, 2).forEach(t => t.click())`);
    const games = await js(A, `[...document.querySelectorAll('.tile')].slice(0, 2).map(t => t.dataset.id)`);

    await click(A, 'start');
    await until(A, `!!document.querySelector('[data-act=startgo]')`);
    console.log('host sees:', (await text(A)).replace(/\n+/g, ' / '));
    fs.writeFileSync(path.join(__dirname, 'ready-host.png'), (await A.webContents.capturePage()).toPNG());
    assert.match(await text(A), /Invite[\s\S]*tModLoader/);
    assert.ok(await until(B, `!!document.querySelector('#check [data-act=recheck]')`));
    assert.ok(!(await js(B, `!!document.querySelector('#check [data-act=startgo]')`)), 'a guest cannot start');
    await click(A, 'checkoff'); await until(B, `!document.querySelector('#check')`);

    await click(A, 'start'); await until(A, `!!document.querySelector('[data-act=startgo]')`); await click(A, 'startgo');
    await until(B, `!!document.querySelector('section[data-pid]')`); // without the missing game: only the other one is drawn
    const drawn = await js(A, `document.querySelector('section[data-pid]').innerText`); assert.ok(drawn);
    for (let i = 0; i < 5; i++) { await until(A, `!!document.querySelector('[data-act=win]')`); await click(A, 'win'); await wait(300); }
    await until(A, `!!document.querySelector('[data-act=lobby]')`); await click(A, 'lobby'); await until(A, `!!document.querySelector('#lobby')`);

    await click(A, 'start'); await until(B, `!!document.querySelector('#check [data-act=recheck]')`);
    lacking = false; await click(B, 'recheck'); // installed meanwhile: the race starts on its own
    await until(A, `!!document.querySelector('section[data-pid]') && !document.querySelector('#check')`);
    console.log('PASS', games.join());
  } catch (e) { console.log('FAIL', e.stack); }
  app.exit(0);
});
app.on('quit', () => { try { fs.rmSync(data, { recursive: true, force: true }); } catch {} });
