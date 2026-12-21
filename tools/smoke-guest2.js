// Third player in a separate process with its own settings (like another PC).
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
app.setPath('userData', path.join(__dirname, 'guest2-data'));
app.on('web-contents-created', (_e, wc) => wc.setAudioMuted(true)); // tests stay silent
require('E:/BossRush/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  await wait(1500);
  const W = BrowserWindow.getAllWindows()[0];
  const codeFile = path.join(__dirname, 'code.txt');
  let code;
  for (let i = 0; i < 60 && !code; i++) { await wait(500); code = fs.existsSync(codeFile) && fs.readFileSync(codeFile, 'utf8').trim(); }
  await W.webContents.executeJavaScript(`document.querySelector('#name').value='Troisième'; document.querySelector('#code').value='${code}'; document.querySelector('[data-act=join]').click()`);
  await wait(60000);
  app.exit(0);
});
