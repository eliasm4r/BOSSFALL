// Screenshots of the IMPOSSIBLE summon (silent): builds the same overlay as app.js summon() and shoots it
// before, at and after the impact. Run: node_modules\electron\dist\electron.exe tools\summon-check.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
app.setPath('userData', path.join(__dirname, 'solo-data'));
require('../main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  await wait(2500);
  const W = BrowserWindow.getAllWindows()[0];
  W.webContents.setAudioMuted(true);
  W.webContents.setBackgroundThrottling(false);
  W.showInactive(); // painting needs a visible window; inactive so it doesn't steal focus
  const js = c => W.webContents.executeJavaScript(c, true);
  const shot = async n => fs.writeFileSync(path.join(__dirname, n), (await W.webContents.capturePage()).toPNG());
  await js(`(() => {
    Sfx.crackle = () => {};
    const item = d => '<div class="sc-item"><div class="sc-card" style="animation-delay:' + d + 's"><img src="' + (document.querySelector('.card img, img')?.src || '') + '"></div><div class="sc-name" style="animation-delay:' + (d + .8) + 's"><small>Jeu</small>Boss impossible</div></div>';
    const el = document.createElement('div'); el.className = 'summon';
    el.innerHTML = '<div class="rays"></div><div class="sc-title">' + [...'IMPOSSIBLE'].map((c, i) => '<span style="animation-delay:' + (1.32 + i * .05).toFixed(2) + 's">' + c + '</span>').join('') + '</div><div class="sc-row">' + item(1.3) + '</div>';
    document.body.appendChild(el);
    window._fx = SummonFX.start(el);
  })()`);
  for (const [ms, n] of [[1000, 'summon-1-call.png'], [400, 'summon-2-impact.png'], [1600, 'summon-3-after.png']]) { await wait(ms); await shot(n); }
  console.log('[summon]', await js(`JSON.stringify({n: document.querySelectorAll('.summon').length, op: getComputedStyle(document.querySelector('.summon')).opacity, canvas: !!document.querySelector('.sc-fx'), card: getComputedStyle(document.querySelector('.sc-card')).opacity, hidden: document.hidden})`));
  app.exit(0);
});
