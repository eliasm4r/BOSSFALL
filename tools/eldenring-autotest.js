// Self-test of the Elden Ring mod: node tools/eldenring-autotest.js ["Boss:win" ...]
// Launches the game through Mod Engine 2 (offline), off screen and never focused; in autotest the mod's fake pad
// gets past the title screen. Then it waits for the mod's result, screenshots the arrival, closes the game. Muted in the Windows mixer.
// The player's real save (ER0000.sl2) must come out unchanged: checked at the end.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile, execFileSync, spawn } = require('child_process');
const { eldenring } = require('../src/prep.js');
const { findInstallDir, currentSteamId } = require('../src/steam.js');

const steamRoot = execFileSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { encoding: 'utf8' }).match(/SteamPath\s+REG_SZ\s+(.+)/)[1].trim();
const ctx = { lend: !!process.env.LEND, steamId: currentSteamId(steamRoot), /* LEND=1: as a player without a save */ noAchievements: true, gameDir: id => findInstallDir(id, steamRoot), appData: process.env.APPDATA, docs: '', modsSrc: path.join(__dirname, '..', 'src', 'mods') };
const OUT = path.join(__dirname, 'er-shots');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ps = cmd => { try { return execFileSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8' }); } catch { return ''; } }; // the window can vanish mid-call
const running = () => /eldenring\.exe/i.test(execFileSync('tasklist', { encoding: 'utf8' }));
const sl2Hashes = () => { const root = path.join(ctx.appData, 'EldenRing'); return fs.readdirSync(root).filter(d => fs.existsSync(path.join(root, d, 'ER0000.sl2'))).map(d => crypto.createHash('sha1').update(fs.readFileSync(path.join(root, d, 'ER0000.sl2'))).digest('hex')).join(','); };

// Real key presses (scan codes): the game ignores SendKeys.
const KEYS = `Add-Type @'
using System; using System.Runtime.InteropServices;
public class BfKb {
  [StructLayout(LayoutKind.Sequential)] struct KI { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit, Size = 40)] struct IN { [FieldOffset(0)] public uint type; [FieldOffset(8)] public KI ki; }
  [DllImport("user32.dll")] static extern uint SendInput(uint n, IN[] i, int size);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  public static void Press(ushort scan) { var a = new IN[1]; a[0].type = 1; a[0].ki.scan = scan; a[0].ki.flags = 8; SendInput(1, a, 40); System.Threading.Thread.Sleep(80); a[0].ki.flags = 10; SendInput(1, a, 40); }
}
'@
Add-Type -AssemblyName System.Drawing
$p = Get-Process eldenring -ErrorAction SilentlyContinue | Select-Object -First 1`;
const shot = file => ps(KEYS + `\nif ($p) { $b = New-Object System.Drawing.Bitmap 1920, 1080; $g = [System.Drawing.Graphics]::FromImage($b); $dc = $g.GetHdc(); [BfKb]::PrintWindow($p.MainWindowHandle, $dc, 2) | Out-Null; $g.ReleaseHdc($dc); (New-Object System.Drawing.Bitmap $b, 960, 540).Save('${file.replace(/'/g, "''")}') }`);

async function run(boss, mode) {
  const r = eldenring.prepare(ctx, boss, mode);
  const dir = eldenring.folder(ctx), log = path.join(dir, 'bossfall.log'), res = path.join(dir, 'result.json');
  execFile(r.run.file, r.run.args, { cwd: dir }, () => {});
  // never in front: the window goes off screen without focus (the mod's fake pad gets past the title screen)
  execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'bg-window.ps1'), 'eldenring', '120'], () => {});
  const t0 = Date.now(), read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
  let shotTaken = false, result = '';
  while (Date.now() - t0 < 6 * 60000) {
    await sleep(3000);
    const l = read(log);
    if (!shotTaken && /after travel/.test(l)) { shot(path.join(OUT, boss.replace(/[^\w]+/g, '_') + '_' + mode + '.png')); shotTaken = true; }
    if ((result = read(res))) break;
  }
  const lines = read(log).split(/\r?\n/).filter(x => /flags set|items given|equipped|not equipped|crashed|in bag|refused|level|flask|needs|autotest pad|warp|after travel|result|WARN|not redirected|pattern/.test(x)).map(x => x.slice(11)).join(' | ');
  try { execFileSync('taskkill', ['/F', '/IM', 'eldenring.exe'], { stdio: 'ignore' }); } catch {} // already closed (or crashed)
  for (let i = 0; i < 20 && running(); i++) await sleep(1000);
  console.log(`${boss} [${mode}] -> ${result || 'NO RESULT'} | ${lines}`);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const before = sl2Hashes();
  const mute = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'mute-app.ps1'), 'eldenring', '7200'], { stdio: 'ignore' });
  await sleep(2000);
  const args = process.argv.slice(2);
  const list = args.length ? args : Object.keys(require('../src/eldenring.json').bosses).map(b => b + ':win').concat(['Margit, the Fell Omen:lose']);
  try { for (const a of list) { const i = a.lastIndexOf(':'); await run(a.slice(0, i), a.slice(i + 1)); } }
  finally { mute.kill(); execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'unmute-games.ps1')]); }
  console.log(sl2Hashes() === before ? 'REAL SAVE UNCHANGED' : 'REAL SAVE CHANGED!');
})();
