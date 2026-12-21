// Check: a guest sees the host's boss tiers during a room, and gets their own back afterwards.
// Run: node_modules\electron\dist\electron.exe tools\tiers-check.js   (temp profile, muted, needs the PeerJS server)
const { app, BrowserWindow } = require('electron');
const os = require('os');
const path = require('path');
app.setPath('userData', require('fs').mkdtempSync(path.join(os.tmpdir(), 'bossfall-tiers-')));
app.on('web-contents-created', (_e, wc) => wc.setAudioMuted(true));
require('E:/BossRush/main.js');

const wait = ms => new Promise(r => setTimeout(r, ms));
const js = (w, code) => w.webContents.executeJavaScript(code, true);
const KEY = '814380:Lady Butterfly'; // impossible in bosses.json
const tierIn = w => js(w, `(async () => {
  document.querySelector('[data-act=bosses][data-id="814380"]').click();
  await new Promise(r => setTimeout(r, 300));
  const v = document.querySelector('select[data-tier="${KEY}"]')?.value;
  document.querySelector('[data-act=close]')?.click();
  return v;
})()`);
let ok = true;
const check = (what, got, want) => { console.log(`[tiers] ${what}: ${got} (want ${want})`); if (got !== want) ok = false; };

app.whenReady().then(async () => {
  await wait(1500);
  const A = BrowserWindow.getAllWindows()[0];
  const B = new BrowserWindow({ show: false, width: 1440, height: 900, webPreferences: { preload: 'E:/BossRush/preload.js', contextIsolation: true } });
  await B.loadFile('E:/BossRush/src/index.html');
  await wait(1500);
  await js(A, `document.querySelector('#name').value='Hote'; document.querySelector('[data-act=create]').click()`);
  let code;
  for (let i = 0; i < 30 && !code; i++) { await wait(500); code = await js(A, `document.querySelector('.code')?.textContent`); }
  if (!code) { console.log('[tiers] no room'); return app.exit(1); }
  await js(B, `document.querySelector('#name').value='Invite'; document.querySelector('#code').value='${code}'; document.querySelector('[data-act=join]').click()`);
  for (let i = 0; i < 30 && !(await js(B, `!!document.querySelector('#lobby')`)); i++) await wait(500);

  check('guest before host change', await tierIn(B), 'impossible');
  // host sets Lady Butterfly to normal from its Boss window
  await js(A, `(async () => {
    document.querySelector('[data-act=bosses][data-id="814380"]').click();
    await new Promise(r => setTimeout(r, 300));
    const s = document.querySelector('select[data-tier="${KEY}"]');
    s.value = 'normal'; s.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('[data-act=close]').click();
  })()`);
  await wait(1500);
  check('guest after host change', await tierIn(B), 'normal');

  await js(B, `document.querySelector('[data-act=quit]').click()`);
  await wait(500);
  await js(B, `document.querySelector('[data-act=solo]').click()`);
  await wait(500);
  check('guest back in solo (own tiers)', await tierIn(B), 'impossible');
  console.log(ok ? '[tiers] PASS' : '[tiers] FAIL');
  app.exit(ok ? 0 : 1);
});
