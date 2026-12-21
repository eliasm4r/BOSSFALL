// Renders the BOSSFALL icon (512x512 PNG with transparency) to E:/BossRush/build/icon.png
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const html = `<!DOCTYPE html><html><head><style>
@import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500&display=block');
html,body{margin:0;background:transparent;overflow:hidden}svg{display:block}
</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="50%" cy="42%" r="70%"><stop offset="0" stop-color="#2a0008"/><stop offset=".55" stop-color="#0b0204"/><stop offset="1" stop-color="#000"/></radialGradient>
    <radialGradient id="glow" cx="50%" cy="46%" r="38%"><stop offset="0" stop-color="#ff1a2e" stop-opacity=".55"/><stop offset="1" stop-color="#ff1a2e" stop-opacity="0"/></radialGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="10"/></filter>
    <linearGradient id="line" x1="0" x2="1"><stop offset="0" stop-color="#ff1a2e" stop-opacity="0"/><stop offset=".5" stop-color="#ff1a2e"/><stop offset="1" stop-color="#ff1a2e" stop-opacity="0"/></linearGradient>
  </defs>
  <rect x="16" y="16" width="480" height="480" rx="96" fill="url(#bg)"/>
  <rect x="16.5" y="16.5" width="479" height="479" rx="95.5" fill="none" stroke="#ff1a2e" stroke-opacity=".55" stroke-width="3"/>
  <circle cx="256" cy="236" r="200" fill="url(#glow)"/>
  <text x="256" y="350" text-anchor="middle" font-family="Cormorant Garamond" font-weight="500" font-size="340" fill="#ff1a2e" filter="url(#blur)">B</text>
  <text x="256" y="350" text-anchor="middle" font-family="Cormorant Garamond" font-weight="500" font-size="340" fill="#fff">B</text>
  <rect x="96" y="398" width="320" height="5" fill="url(#line)"/>
  <rect x="247" y="391" width="18" height="18" transform="rotate(45 256 400)" fill="#ff1a2e"/>
</svg></body></html>`;
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, useContentSize: true });
  await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  await w.webContents.executeJavaScript('document.fonts.ready.then(() => new Promise(r => setTimeout(r, 800)))');
  const img = await w.webContents.capturePage({ x: 0, y: 0, width: 512, height: 512 });
  fs.mkdirSync('E:/BossRush/build', { recursive: true });
  fs.writeFileSync('E:/BossRush/build/icon.png', img.resize({ width: 512, height: 512 }).toPNG());
  console.log('[icon] written', img.getSize());
  app.exit(0);
});
