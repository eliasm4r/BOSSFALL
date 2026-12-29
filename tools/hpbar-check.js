// The MH World health bar with a made-up hp.txt, without the game: python tools/hidden-run.py 40 node_modules/electron/dist/electron.exe tools/hpbar-check.js
// Pictures go to tools/hpbar-shots/. Checks: shown, right place, follows the health, hidden behind another window, closed after the win.
const { app, BrowserWindow, screen } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path');
const { startBar } = require('../src/hpbar.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bf-hp-')), file = path.join(dir, 'hp.txt'), shots = path.join(__dirname, 'hpbar-shots');
app.setPath('userData', dir);
app.on('window-all-closed', () => {});
const wait = ms => new Promise(r => setTimeout(r, ms));
const put = (hp, front = 1) => fs.writeFileSync(file, `${hp} 66000 0 0 1920 1080 ${front} ${process.pid} .`);
const check = (name, ok) => console.log(ok ? 'PASS' : 'FAIL', name);
app.whenReady().then(async () => {
  fs.mkdirSync(shots, { recursive: true });
  const img = require('../src/images.json')['monsterhunter|Fatalis'];
  startBar({ BrowserWindow, screen }, file, { name: 'Fatalis', img, dead: 'Vaincu', unit: 'PV', lang: 'fr-FR' });
  await wait(500); check('nothing before the fight', !BrowserWindow.getAllWindows().length);
  const shot = async name => fs.writeFileSync(path.join(shots, name + '.png'), (await win.webContents.capturePage()).toPNG());
  put(66000); await wait(4000);
  const win = BrowserWindow.getAllWindows()[0];
  check('shown', win?.isVisible());
  const b = screen.dipToScreenRect(null, win.getBounds()); check('place ' + JSON.stringify(b), Math.abs(b.x - 656) < 3 && b.y === 0 && Math.abs(b.width - 608) < 3);
  put(47520); await wait(350); await shot('hit');
  check('health read', (await win.webContents.executeJavaScript('document.querySelector(".pct").textContent')) === '72 %');
  put(12000); await wait(1800); await shot('low');
  put(12000, 0); await wait(400); check('hidden behind another window', !win.isVisible());
  put(0); await wait(1500); await shot('dead');
  await wait(4000); check('closed after the win', win.isDestroyed());
  app.exit();
});
