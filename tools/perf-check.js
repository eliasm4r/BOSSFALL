// Frame-time probe (node_modules\electron\dist\electron.exe tools\perf-check.js): solo hard-only race with an impossible boss; prints long frames and long JS tasks per phase.
// Window occlusion is switched off: a covered test window stops drawing and looks like a freeze.
const { app, BrowserWindow } = require('electron'); const path = require('path');
app.setPath('userData', path.join('E:/BossRush/tools', 'solo-data'));
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion'); app.commandLine.appendSwitch('disable-renderer-backgrounding'); app.commandLine.appendSwitch('disable-background-timer-throttling');
app.on('web-contents-created', (_e, wc) => wc.setAudioMuted(true)); // tests stay silent
require('E:/BossRush/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  await wait(6000);
  const W = BrowserWindow.getAllWindows()[0]; const js = c => W.webContents.executeJavaScript(c, true);
  W.show(); W.focus(); W.webContents.setBackgroundThrottling(false);
  await js(`window.P={frames:[],tasks:[],phase:'home'};let l=performance.now();(function f(t){const d=t-l;l=t;P.frames.push([P.phase,d]);if(d>100)(P.big=P.big||[]).push([Math.round(t-(P.t0||0)),Math.round(d),!!document.querySelector('.summon'),document.querySelectorAll('.card.rolling').length]);requestAnimationFrame(f)})(l);
    new PerformanceObserver(es=>es.getEntries().forEach(e=>P.tasks.push([P.phase,Math.round(e.duration)]))).observe({entryTypes:['longtask']});`);
  const phase = async (n, ms) => { await js(`P.phase='${n}'`); await wait(ms); };
  await phase('home', 4000);
  await js(`document.querySelector('#name').value='Testeur'; document.querySelector('[data-act=solo]').click()`);
  await phase('lobby', 300);
  await js(`document.querySelector('[data-act=favs]').click()`);
  await js(`const h=document.querySelector('#o-hard'); h.checked=true; h.dispatchEvent(new Event('change',{bubbles:true}))`);
  await phase('lobby', 3000);
  await js(`P.t0=performance.now();document.querySelector('[data-act=start]').click()`);
  await phase('roll+summon', 9000);
  await phase('board', 5000);
  const r = await js(`(()=>{const o={};for(const [p,d] of P.frames){const x=o[p]=o[p]||{n:0,slow:0,worst:0,sum:0};x.n++;x.sum+=d;if(d>34)x.slow++;x.worst=Math.max(x.worst,d)}
    for(const [p,d] of P.tasks){const x=o[p];x.tasks=(x.tasks||[]);x.tasks.push(d)}
    return Object.entries(o).map(([p,x])=>p+': '+x.n+' frames, avg '+(x.sum/x.n).toFixed(1)+'ms, >34ms: '+x.slow+', worst '+x.worst.toFixed(0)+'ms, longtasks '+JSON.stringify(x.tasks||[])).join('\\n')})()`);
  console.log('[perf]\n' + r + '\nbig frames [ms after start, duration, summon open, reels rolling]: ' + JSON.stringify(await js('P.big')));
  app.exit(0);
});
