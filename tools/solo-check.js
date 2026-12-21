// Solo visual check: hard-only race, force an impossible boss in slot 1, capture summon + auras.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
app.setPath('userData', path.join(__dirname, 'solo-data'));
const log = (...a) => console.log('[solo]', ...a);
app.on('web-contents-created', (_e, wc) => { wc.setAudioMuted(true); wc.on('console-message', (_ev, _l, m) => log('boot console', m)); }); // tests stay silent
// never in front of the user: off screen, unfocusable, still painting
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows'); app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.on('browser-window-created', (_e, w) => { w.setFocusable(false); w.setPosition(-4000, 0); w.webContents.setBackgroundThrottling(false); });
require('E:/BossRush/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  await wait(3000);
  const W = BrowserWindow.getAllWindows()[0];
  log('home rendered', await W.webContents.executeJavaScript(`!!document.querySelector('#name')`), await W.webContents.executeJavaScript(`(document.querySelector('#app')?.innerText || '').slice(0, 80)`));
  const js = c => W.webContents.executeJavaScript(c, true);
  const shot = async n => { try { fs.writeFileSync(path.join(__dirname, n), (await W.webContents.capturePage()).toPNG()); } catch (e) { log('capture failed', e.message); } };
  await wait(1500); await shot('v-home.png');
  await js(`document.querySelector('#name').value='Testeur'; document.querySelector('[data-act=solo]').click()`);
  await wait(400);
  await js(`document.querySelector('[data-act=favs]').click()`);
  await wait(300);
  await js(`const h=document.querySelector('#o-hard'); h.checked=true; h.dispatchEvent(new Event('change',{bubbles:true}))`);
  await wait(1500); await shot('v0-lobby.png'); log('tiles', await js(`[...document.querySelectorAll('.tile img')].filter(i=>i.naturalWidth>1).length + '/' + document.querySelectorAll('.tile img').length`), 'kirby', await js(`document.querySelector('.tile[data-id=kirby-forgotten-land] img')?.naturalWidth`)); await js(`document.querySelector('.tile[data-id="367520"] [data-act=bosses]')?.click()`); await wait(600); await shot('v0-modal.png'); log('tier selects', await js(`document.querySelectorAll('select.tier').length`)); await js(`document.querySelector('[data-act=close]')?.click()`); await wait(500);
  await js(`document.querySelector('[data-act=start]').click()`);
  await wait(700); await shot('v1-reel.png');
  await wait(2300); await shot('v2-after.png');
  log('summon visible', await js(`!!document.querySelector('.summon')`), 'impossible cards', await js(`document.querySelectorAll('.card.impossible').length`), 'hard', await js(`document.querySelectorAll('.card.hard').length`));
  await wait(2200); await shot('v3-summon.png');
  await wait(4500); await shot('v4-board.png');
  log('pictures', await js(`[...document.querySelectorAll('.card > img')].map(i => (i.src.includes('wikia') ? 'wiki' : 'cover') + ':' + (i.naturalWidth > 1)).join(' ')`));
  app.exit(0);
});
