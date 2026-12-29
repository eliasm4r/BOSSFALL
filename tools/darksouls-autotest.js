// Self-test of the Dark Souls Remastered mod: node tools/darksouls-autotest.js ["Boss:win" ...] (win, lose, or look: only arrives, for the screenshot)
// Launches the game minimized (dinput8.dll mod; in autotest the mod presses OK itself on the title screen, no focus needed),
// waits for the mod's result, screenshots the arrival, closes the game. Muted in the Windows mixer from launch.
// The player's real save (DRAKS0005.sl2) must come out unchanged: checked at the end.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile, execFileSync, spawn } = require('child_process');
const { darksouls } = require('../src/prep.js');
const { findInstallDir, currentSteamId } = require('../src/steam.js');

const steamRoot = execFileSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { encoding: 'utf8' }).match(/SteamPath\s+REG_SZ\s+(.+)/)[1].trim();
const docs = execFileSync('powershell', ['-NoProfile', '-Command', "[Environment]::GetFolderPath('MyDocuments')"], { encoding: 'utf8' }).trim();
const ctx = { lend: !!process.env.LEND, steamId: currentSteamId(steamRoot), /* LEND=1: as a player without a save */ noAchievements: true, gameDir: id => findInstallDir(id, steamRoot), appData: process.env.APPDATA, docs, modsSrc: path.join(__dirname, '..', 'src', 'mods') };
const OUT = path.join(__dirname, 'dsr-shots');
const PROC = 'DarkSoulsRemastered';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const drive = (...a) => { try { execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'drive.ps1'), PROC, ...a], { stdio: 'ignore' }); } catch {} };
const running = () => new RegExp(PROC + '\\.exe', 'i').test(execFileSync('tasklist', { encoding: 'utf8' }));
const sl2Hashes = () => { const root = darksouls.saves(ctx); return fs.readdirSync(root).filter(d => fs.existsSync(path.join(root, d, 'DRAKS0005.sl2'))).map(d => crypto.createHash('sha1').update(fs.readFileSync(path.join(root, d, 'DRAKS0005.sl2'))).digest('hex')).join(','); };

async function run(boss, mode) {
  darksouls.prepare(ctx, boss, mode);
  const game = darksouls.dir(ctx), dir = path.join(game, 'BossFall'), log = path.join(dir, 'bossfall.log'), res = path.join(dir, 'result.json');
  fs.rmSync(log, { force: true }); // the previous fight's log would be read as this one's
  // Never brought to the front; SteamAppId as if started by Steam (no relaunch through Steam).
  execFile('powershell', ['-NoProfile', '-Command', `Start-Process -FilePath '${path.join(game, PROC + '.exe').replace(/'/g, "''")}' -WorkingDirectory '${game.replace(/'/g, "''")}' -WindowStyle Minimized`], { env: { ...process.env, SteamAppId: '570940' } }, () => {});
  // a minimized game pauses: restore it off screen, behind everything, still without focus
  execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'bg-window.ps1'), PROC, '90'], () => {});
  const t0 = Date.now(), read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
  let shotTaken = false, result = '';
  while (Date.now() - t0 < +(process.env.WAIT || 100) * 1000) {
    await sleep(1000);
    const l = read(log);
    if (!shotTaken && /after travel/.test(l)) { await sleep(2000); /* the camera settles behind the character */ drive('shot', path.join(OUT, boss.replace(/[^\w]+/g, '_') + '_' + mode + '.png')); shotTaken = true; }
    if ((result = read(res))) break;
  }
  const lines = read(log).split(/\r?\n/).filter(x => /items given|unknown|not in|estus|fog gate|landed|after travel|not found/.test(x)).join(' | ');
  try { execFileSync('taskkill', ['/F', '/IM', PROC + '.exe'], { stdio: 'ignore' }); } catch {} // already closed (or crashed)
  for (let i = 0; i < 20 && running(); i++) await sleep(1000);
  console.log(`${boss} [${mode}] -> ${result || 'NO RESULT'} | ${lines}`);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const before = sl2Hashes();
  const mute = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'mute-app.ps1'), PROC, '7200'], { stdio: ['ignore', fs.openSync(path.join(OUT, 'mute.log'), 'w'), 'ignore'] });
  await sleep(3000); // mute script running before the game starts
  const args = process.argv.slice(2);
  const list = args.length ? args : Object.keys(require('../src/darksouls.json').bosses).map(b => b + ':win').concat(['Asylum Demon:lose']);
  try { for (const a of list) { const i = a.lastIndexOf(':'); await run(a.slice(0, i), a.slice(i + 1)); } }
  finally { mute.kill(); execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'unmute-games.ps1')]); }
  console.log(sl2Hashes() === before ? 'REAL SAVE UNCHANGED' : 'REAL SAVE CHANGED!');
})();
