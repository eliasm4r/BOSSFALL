// Right click on a boss: both rerolls, in the real page (invisible window). Run: npx electron tools/reroll-check.js
const { app, BrowserWindow } = require('electron'), path = require('path'), fs = require('fs'), os = require('os');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'bossfall-')));
app.on('browser-window-created', (_, w) => { w.setOpacity(0); w.setSkipTaskbar(true); w.blur(); });
require('../main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  await wait(2000);
  const W = BrowserWindow.getAllWindows()[0], js = c => W.webContents.executeJavaScript(c, true);
  W.webContents.setAudioMuted(true);
  await js(`document.querySelector('#name').value='Test';document.querySelector('[data-act=solo]').click()`); await wait(500);
  await js(`document.querySelector('[data-act=start]').click()`); await wait(7000);
  const card = i => js(`(c=>[c.querySelector('small').textContent,c.querySelector('h3').textContent])(document.querySelectorAll('#me .card')[${i}])`);
  const click = async (i, sel) => {
    await js(`document.querySelector('.summon')?.click();document.querySelectorAll('#me .card')[${i}].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:400,clientY:300}))`);
    const n = await js(`document.querySelectorAll('#ctx button').length`);
    if (i === 1) { await wait(200); fs.writeFileSync(path.join(__dirname, '..', 'wip', 'ctx.png'), (await W.webContents.capturePage()).toPNG()); }
    await js(`document.querySelector('${sel}').click()`); await wait(5000);
    return n;
  };
  const a = await card(1), n = await click(1, '#ctx [data-other]'), b = await card(1), closed = !(await js(`!!document.querySelector('#ctx')`));
  const c = await card(2); await click(2, '#ctx button:not([data-other])'); const d = await card(2);
  console.log(n === 2 && a[0] !== b[0] ? 'PASS' : 'FAIL', 'another game', a, b);
  console.log(c[0] === d[0] && c[1] !== d[1] ? 'PASS' : 'FAIL', 'same game', c, d);
  console.log(closed ? 'PASS' : 'FAIL', 'menu closed');
  app.exit();
});
