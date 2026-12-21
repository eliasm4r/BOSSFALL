// Measures time until the home screen is drawn: node_modules\electron\dist\electron.exe tools\startup-time.js
const { app, BrowserWindow } = require('electron');
const path = require('path');
app.setPath('userData', path.join(__dirname, 'solo-data'));
app.on('web-contents-created', (_e, wc) => wc.setAudioMuted(true)); // tests stay silent
const t0 = Date.now();
require('../main.js');
app.whenReady().then(() => {
  console.log('[t] ready', Date.now() - t0);
  const W = BrowserWindow.getAllWindows()[0];
  W.webContents.on('did-finish-load', () => console.log('[t] loaded', Date.now() - t0));
  const poll = setInterval(async () => {
    if (await W.webContents.executeJavaScript(`!!document.querySelector('#name')`)) { console.log('[t] home', Date.now() - t0); clearInterval(poll); app.exit(0); }
    if (Date.now() - t0 > 30000) { console.log('[t] timeout'); app.exit(1); }
  }, 50);
});
