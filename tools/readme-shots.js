// README screenshots (English UI): lobby, boss list, race board -> assets/*.png
// node_modules\electron\dist\electron.exe tools\readme-shots.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const data = path.join(__dirname, 'solo-data');
app.setPath('userData', data);
fs.mkdirSync(data, { recursive: true });
const sf = path.join(data, 'settings.json');
fs.writeFileSync(sf, JSON.stringify({ ...(fs.existsSync(sf) ? JSON.parse(fs.readFileSync(sf)) : {}), lang: 'en', name: 'Player', roomOpts: { slots: 5, hardOnly: false, sameGames: true } }));
app.on('web-contents-created', (_e, wc) => wc.setAudioMuted(true)); // silent
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows'); app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.on('browser-window-created', (_e, w) => { w.setFocusable(false); w.setPosition(-4000, 0); w.webContents.setBackgroundThrottling(false); });
require('../main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  await wait(3000);
  const W = BrowserWindow.getAllWindows()[0];
  const js = c => W.webContents.executeJavaScript(c, true);
  const shot = async n => fs.writeFileSync(path.join(__dirname, '..', 'assets', n), (await W.webContents.capturePage()).toPNG());
  await js(`document.querySelector('[data-act=solo]').click()`);
  await wait(400);
  await js(`document.querySelector('[data-act=favs]').click()`);
  await wait(2500); await shot('lobby.png');
  await js(`document.querySelector('.tile[data-id="1030300"] [data-act=bosses]').click()`);
  await wait(2500); await shot('bosses.png');
  await js(`document.querySelector('[data-act=close]').click()`);
  await wait(400);
  await js(`document.querySelector('[data-act=start]').click()`);
  await wait(4000); await js(`document.querySelector('.summon')?.click()`); // close an IMPOSSIBLE summon if one shows
  await wait(3000); await shot('race.png');
  console.log('[shots] done');
  app.exit(0);
});
