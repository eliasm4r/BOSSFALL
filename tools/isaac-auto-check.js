// End-to-end check of the Isaac auto-validation, app side: solo race on Isaac only, click "Jouer"
// (installs the mod, launches Isaac), fake the mod's "boss beaten" report, expect the boss validated and Isaac closed.
// Run: node_modules\electron\dist\electron.exe tools\isaac-auto-check.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
app.setPath('userData', path.join(__dirname, 'solo-data'));
const log = (...a) => console.log('[isaac]', ...a);
require('../main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const isaacRunning = () => execFileSync('tasklist', ['/FI', 'IMAGENAME eq isaac-ng.exe']).toString().includes('isaac-ng.exe');
app.whenReady().then(async () => {
  await wait(3000);
  const W = BrowserWindow.getAllWindows()[0];
  const js = c => W.webContents.executeJavaScript(c, true);
  await js(`document.querySelector('#name').value='Test'; document.querySelector('[data-act=solo]').click()`);
  await wait(500);
  await js(`document.querySelector('[data-act=none]').click()`); // the test profile may have other games ticked
  await wait(300);
  await js(`document.querySelector('.tile[data-id="250900"]').click()`);
  log('selected', await js(`[...document.querySelectorAll('.tile.sel')].map(t => t.dataset.id).join()`));
  if (await js(`[...document.querySelectorAll('.tile.sel')].map(t => t.dataset.id).join()`) !== '250900') { log('ABORT: not Isaac only'); return app.exit(1); }
  await wait(300);
  await js(`document.querySelector('[data-act=start]').click()`);
  await wait(9000); // reels + possible summon
  await js(`document.querySelector('.summon')?.click()`);
  await wait(1500);
  const boss = await js(`document.querySelector('#me .card.cur h3')?.textContent`);
  log('current boss', boss, 'score', await js(`document.querySelector('#me .sc').textContent`));
  await js(`document.querySelector('[data-act=play]').click()`);
  for (let i = 0; i < 60 && !isaacRunning(); i++) await wait(1000);
  log('isaac running', isaacRunning());
  await wait(15000);
  const dir = 'F:/steam/steamapps/common/The Binding of Isaac Rebirth/data/bossfall';
  log('request', fs.readFileSync(path.join(dir, 'save1.dat'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'save1.dat'), JSON.stringify({ done: boss })); // what the mod writes on the kill
  await wait(8000);
  log('score after', await js(`document.querySelector('#me .sc').textContent`), 'isaac running', isaacRunning());
  app.exit(0);
});
