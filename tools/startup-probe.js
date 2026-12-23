// Startup time of the app, packaged or not, through remote debugging. Always run it hidden:
//   python tools/hidden-run.py node tools/startup-probe.js <exe> <port> [app folder] --user-data-dir=<temp folder> [chromium switches]
// SHOT=<file.png> also saves a picture of the window. The app is closed at the end.
const { spawn } = require('child_process');
const [, , exe, port, ...args] = process.argv;
const wait = ms => new Promise(r => setTimeout(r, ms)), t0 = Date.now(), left = () => Date.now() - t0 < 45000;
const p = spawn(exe, [...args, '--remote-debugging-port=' + port, '--mute-audio', '--disable-features=CalculateNativeWinOcclusion'], { stdio: 'ignore' });
(async () => {
  let pg;
  while (!pg && left()) { try { pg = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === 'page'); } catch {} await wait(20); }
  const ws = new WebSocket(pg.webSocketDebuggerUrl), w = {};
  await new Promise(r => ws.onopen = r);
  let id = 0;
  ws.onmessage = m => { const j = JSON.parse(m.data); w[j.id]?.(j.result); };
  const cmd = (method, params) => new Promise(r => { w[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
  const ev = async e => (await cmd('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }))?.result?.value;
  while (left() && !await ev(`!!document.querySelector('#name')`)) await wait(20);
  console.log('home', Date.now() - t0, 'ms after the program was started');
  await wait(1500);
  console.log('page', await ev(`(()=>{const o=performance.timeOrigin-${t0};return JSON.stringify({pageStart:Math.round(o),paint:performance.getEntriesByType('paint').map(x=>x.name+' '+Math.round(o+x.startTime)),slowest:performance.getEntriesByType('resource').map(r=>[Math.round(r.duration),r.name.split('/').pop().slice(0,30)]).sort((a,b)=>b[0]-a[0]).slice(0,4)})})()`));
  if (process.env.SHOT) require('fs').writeFileSync(process.env.SHOT, Buffer.from((await cmd('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await Promise.race([cmd('Browser.close'), wait(2000)]);
  p.kill(); process.exit();
})();
