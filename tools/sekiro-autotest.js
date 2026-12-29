// Self-test of the Sekiro mod: node tools/sekiro-autotest.js ["Boss:win" ...] (win, lose, or look: only arrives, for the screenshot)
// In autotest the mod keeps the window off screen without focus, plays no sound and presses the title buttons itself.
// Waits for the mod's result, screenshots the arrival, closes the game. Also muted in the Windows mixer from launch.
// The player's real save (S0000.sl2) and video settings must come out unchanged: checked at the end.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile, execFileSync, spawn } = require('child_process');
const { sekiro } = require('../src/prep.js');
const { findInstallDir, currentSteamId } = require('../src/steam.js');

const steamRoot = execFileSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { encoding: 'utf8' }).match(/SteamPath\s+REG_SZ\s+(.+)/)[1].trim();
const docs = execFileSync('powershell', ['-NoProfile', '-Command', "[Environment]::GetFolderPath('MyDocuments')"], { encoding: 'utf8' }).trim();
const ctx = { lend: !!process.env.LEND, steamId: currentSteamId(steamRoot), /* LEND=1: as a player without a save */ noAchievements: true, gameDir: id => findInstallDir(id, steamRoot), appData: process.env.APPDATA, docs, modsSrc: path.join(__dirname, '..', 'src', 'mods') };
const OUT = path.join(__dirname, 'sekiro-shots');
const PROC = 'sekiro';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const drive = (...a) => { try { execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'drive.ps1'), PROC, ...a], { stdio: 'ignore' }); } catch {} };
const running = () => new RegExp(PROC + '\\.exe', 'i').test(execFileSync('tasklist', { encoding: 'utf8' }));
const realFiles = () => fs.readdirSync(sekiro.saves(ctx), { recursive: true }).filter(f => /\.(sl2|xml)$/.test(f)).map(f => f + crypto.createHash('sha1').update(fs.readFileSync(path.join(sekiro.saves(ctx), f))).digest('hex')).join();

// The mod makes the game read this copy of the video settings: a small window instead of full screen.
function windowed() {
  const xml = fs.readFileSync(path.join(sekiro.saves(ctx), 'GraphicsConfig.xml'), 'utf16le');
  const w = xml.replace(/<ScreenMode>\w+</, '<ScreenMode>WINDOW<').replace(/(WindowScreenWidth>)\d+/, (m, a) => a + 1280).replace(/(WindowScreenHeight>)\d+/, (m, a) => a + 720);
  if (!w.includes('<ScreenMode>WINDOW<')) throw new Error('cannot make the game windowed');
  fs.writeFileSync(path.join(sekiro.saves(ctx), 'GraphicsConfig.bf2'), w, 'utf16le');
}

async function run(boss, mode) {
  sekiro.prepare(ctx, boss, mode);
  const game = sekiro.dir(ctx), dir = path.join(game, 'BossFall'), log = path.join(dir, 'bossfall.log');
  fs.rmSync(log, { force: true }); // the previous fight's log would be read as this one's
  // Never brought to the front; SteamAppId as if started by Steam (no relaunch through Steam).
  execFile('powershell', ['-NoProfile', '-Command', `Start-Process -FilePath '${path.join(game, PROC + '.exe').replace(/'/g, "''")}' -WorkingDirectory '${game.replace(/'/g, "''")}' -WindowStyle Minimized`], { env: { ...process.env, SteamAppId: '814380' } }, () => {});
  const t0 = Date.now(), read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
  let shotTaken = false, result = '';
  while (Date.now() - t0 < +(process.env.WAIT || 100) * 1000) {
    await sleep(1000);
    const l = read(log);
    if (!shotTaken && /after travel/.test(l)) { await sleep(2000); /* the camera settles behind the character */ drive('shot', path.join(OUT, boss.replace(/[^\w]+/g, '_') + '_' + mode + '.png')); shotTaken = true; }
    if ((result = sekiro.result(ctx, boss))) break; // what the app itself reads
  }
  try { fs.copyFileSync(log, path.join(OUT, boss.replace(/[^\w]+/g, '_') + '_' + mode + '.log')); } catch {}
  const lines = read(log).split(/\r?\n/).filter(x => /not in|NOT EQUIPPED|no hook|refused|matches|flag \d+ = 1|after travel|not found/.test(x)).join(' | ');
  try { execFileSync('taskkill', ['/F', '/IM', PROC + '.exe'], { stdio: 'ignore' }); } catch {} // already closed (or crashed)
  for (let i = 0; i < 20 && running(); i++) await sleep(1000);
  console.log(`${boss} [${mode}] -> ${result || 'NO RESULT'} | ${lines}`);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  if (running()) throw new Error('Sekiro is already running');
  windowed();
  const before = realFiles();
  const mute = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'mute-app.ps1'), PROC, '7200'], { stdio: ['ignore', fs.openSync(path.join(OUT, 'mute.log'), 'w'), 'ignore'] });
  await sleep(3000); // mute script running before the game starts
  const args = process.argv.slice(2);
  const list = args.length ? args : Object.keys(require('../src/sekiro.json').bosses).map(b => b + ':win').concat(['Gyoubu Oniwa:lose']);
  try { for (const a of list) { const i = a.lastIndexOf(':'); await run(a.slice(0, i), a.slice(i + 1)); } }
  finally { mute.kill(); execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'unmute-games.ps1')]); }
  console.log(realFiles() === before ? 'REAL FILES UNCHANGED' : 'REAL FILES CHANGED!');
})();
