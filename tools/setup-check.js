// Screenshot of the "Installer" button and window (read-only: does not click "Tout installer").
// Run: node_modules\electron\dist\electron.exe tools\setup-check.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
app.setPath('userData', path.join(__dirname, 'solo-data'));
require('../main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  await wait(2500);
  const W = BrowserWindow.getAllWindows()[0];
  const js = c => W.webContents.executeJavaScript(c, true);
  const shot = async n => fs.writeFileSync(path.join(__dirname, n), (await W.webContents.capturePage()).toPNG());
  await shot('setup-home.png');
  await js(`document.querySelector('[data-act=setup]').click()`);
  await wait(800);
  await shot('setup-modal.png');
  console.log('[setup]', await js(`[...document.querySelectorAll('#modal .boss')].map(b => b.textContent.replace(/\\s+/g, ' ').trim()).join(' | ')`));
  app.exit(0);
});
