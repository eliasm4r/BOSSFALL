const { app, BrowserWindow, ipcMain, shell, dialog, screen } = require('electron');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const { resolveSteamId, ownedGames, commonAppids, findInstallDir, currentSteamId } = require('./src/steam.js');
const { prepareBoss, drawGear, pickGear, bossResult, exeOf, setupStatus, setupInstall, setupCheck } = require('./src/prep.js');
const { execFileSync, execFile } = require('child_process');
const { bossImage } = require('./src/wiki.js');
const { startBar } = require('./src/hpbar.js');
const { applySave } = require('./src/saves.js');
const { setLang, tr } = require('./src/tr.js');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const file = name => path.join(app.getPath('userData'), name);
const readJson = (name, def) => { try { return JSON.parse(fs.readFileSync(file(name), 'utf8')); } catch { return def; } };
const writeJson = (name, v) => fs.writeFileSync(file(name), JSON.stringify(v, null, 1));
setLang(readJson('settings.json', {}).lang);

ipcMain.handle('db:get', () => require('./src/bosses.json'));
ipcMain.handle('settings:get', () => readJson('settings.json', {}));
ipcMain.handle('settings:save', (_, s) => { writeJson('settings.json', s); setLang(s?.lang); return true; });

// Returns appids owned by every given profile. Errors become readable messages.
ipcMain.handle('steam:common', async (_, ids) => {
  const { steamKey } = readJson('settings.json', {});
  try {
    const libs = [];
    for (const raw of ids) libs.push(await ownedGames(await resolveSteamId(raw, steamKey), steamKey));
    return { ok: true, appids: commonAppids(libs) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});

// Boss pictures: cached on disk forever; wiki lookups run 6 at a time so a big selection
// doesn't hammer the wiki (and the first ones come back fast).
let imgCache = null, running = 0, saveTimer = null;
const queue = [];
const slot = () => new Promise(r => (running < 6 ? (running++, r()) : queue.push(r)));
const release = () => (queue.length ? queue.shift()() : running--);
// Shipped cache (src/images.json, resolved at build time) + what this PC found since.
const loadImgCache = () => (imgCache = imgCache || { ...readJson('images.json', {}), ...require('./src/images.json') });
ipcMain.handle('images:get', () => loadImgCache());
ipcMain.handle('boss:image', async (_, wiki, boss, query) => {
  loadImgCache();
  const k = wiki + '|' + (query || boss); // games sharing a wiki can reuse boss names (FNAF "Night 5")
  if (k in imgCache) return imgCache[k];
  if (/^https:\/\//.test(query)) return query; // picture picked by hand in bosses.json
  await slot();
  try {
    const url = await bossImage(wiki, boss, fetch, query || boss);
    if (url) { // don't cache misses: may be offline
      imgCache[k] = url;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => writeJson('images.json', imgCache), 500);
    }
    return url;
  } finally {
    release();
  }
});

// Only numeric Steam appids, https URLs, or a program the user picked himself (saved in settings).
ipcMain.handle('launch', async (_, target) => {
  const t = String(target);
  if (/^\d+$/.test(t)) return shell.openExternal('steam://rungameid/' + t);
  if (/^https:\/\//.test(t)) return shell.openExternal(t);
  const paths = Object.values(readJson('settings.json', {}).paths || {});
  if (paths.includes(t)) {
    const err = await shell.openPath(t);
    if (err) throw new Error(err);
    return;
  }
  throw new Error(tr('Lien refusé', 'Link refused'));
});

const PICK = () => ({
  exe: { title: tr('Programme pour lancer ce jeu', 'Program to launch this game'), properties: ['openFile'], filters: [{ name: tr('Programmes', 'Programs'), extensions: ['exe', 'lnk', 'bat', 'url'] }, { name: tr('Tous', 'All'), extensions: ['*'] }] },
  folder: { title: tr('Dossier de sauvegarde du jeu', 'Game save folder'), properties: ['openDirectory'] },
  save: { title: tr('Sauvegarde placée devant ce boss', 'Save made in front of this boss'), properties: ['openFile'] },
});
ipcMain.handle('pick', async (e, kind) => {
  const opt = PICK()[kind];
  if (!opt) return null;
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), opt);
  return r.canceled ? null : r.filePaths[0];
});

// Before launching: if this player prepared a save in front of this boss, swap it in (after a backup).
// Paths come only from this PC's settings, never from the room.
ipcMain.handle('save:apply', (_, appid, boss) => {
  const s = readJson('settings.json', {}).saves?.[appid];
  const file = s?.bosses?.[boss];
  if (!s?.dir || !file) return { ok: true, used: false };
  try {
    applySave(s.dir, file, path.join(app.getPath('userData'), 'backups', String(appid).replace(/[^a-z0-9-]/gi, '')));
    return { ok: true, used: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});

// Game folder: the program the player picked for this game, else its Steam install folder.
const steamRoot = () => { try { return execFileSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { encoding: 'utf8' }).match(/SteamPath\s+REG_SZ\s+(.+)/)[1].trim(); } catch { return null; } };
const gameDir = appid => { const p = readJson('settings.json', {}).paths?.[appid]; return p ? path.dirname(p) : findInstallDir(appid, steamRoot()); };
const activeUser = () => { try { return +execFileSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam\\ActiveProcess', '/v', 'ActiveUser'], { encoding: 'utf8' }).match(/REG_DWORD\s+(0x[0-9a-f]+)/i)[1]; } catch { return 0; } };
// AZERTY keyboards (French, Belgian, Luxembourg, Monaco): games get ZQSD instead of WASD.
let azertyMemo;
const azerty = () => azertyMemo ??= (() => { try { return /\b0000(040c|080c|140c|180c)\b/i.test(execFileSync('reg', ['query', 'HKCU\\Keyboard Layout\\Preload', '/v', '1'], { encoding: 'utf8' })); } catch { return false; } })();
// Same attempt = same gear, whatever the number of launches. The salt: another gear the next time BOSSFALL opens.
const salt = crypto.randomUUID();
const prepCtx = attempt => ({ get steamRoot() { return steamRoot(); }, seed: attempt && crypto.createHash('sha1').update(salt + attempt).digest().readUInt32LE() % 0x7FFFFFFE + 1, get steamId() { return currentSteamId(steamRoot(), activeUser()); }, noAchievements: readJson('settings.json', {}).noAchievements !== false, gameDir, azerty: azerty(), docs: app.getPath('documents'), appData: app.getPath('appData'), modsSrc: path.join(__dirname, 'src', 'mods') });
// A game started by its own mod launcher (Elden Ring: Mod Engine 2); the command comes from prep.js, never from the page.
function started({ run, ...r } = {}) {
  if (run) execFile(run.file, run.args, { cwd: path.dirname(run.file), windowsHide: !run.window, env: { ...process.env, ...run.env } }, () => {});
  return { ok: true, ...r, started: !!run };
}
let stopBar = null; // the health bar over MH World
ipcMain.handle('boss:prepare', (_, appid, boss, attempt) => {
  try {
    return started(prepareBoss(prepCtx(attempt), appid, boss) || {});
  } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('boss:draw', (_, appid, boss, cls, attempt) => drawGear(prepCtx(), appid, boss, cls, attempt));
ipcMain.handle('boss:gear', (_, appid, boss, i, attempt) => {
  try {
    const r = pickGear(prepCtx(attempt), appid, boss, i) || {};
    stopBar?.(); stopBar = null;
    if (r.hpFile) stopBar = startBar({ BrowserWindow, screen }, r.hpFile, { name: boss, img: loadImgCache()['monsterhunter|' + boss] || '', dead: tr('Vaincu', 'Slain'), unit: tr('PV', 'HP'), lang: tr('fr-FR', 'en-US') });
    return started(r);
  } catch (e) { return { ok: false, error: e.message }; }
});
ipcMain.handle('setup:status', () => setupStatus(prepCtx()));
ipcMain.handle('setup:install', () => setupInstall(prepCtx()));
ipcMain.handle('setup:check', (_, wanted) => setupCheck(prepCtx(), wanted.filter(g => /^\d+$/.test(g.appid)).map(g => ({ appid: String(g.appid), name: String(g.name) }))));

// Fight over in game (won or lost): close the game (politely, then forced) and tell the page.
ipcMain.handle('boss:result', (_, appid, boss) => {
  const r = bossResult(prepCtx(), appid, boss), exe = exeOf(appid); // games without exe close themselves (their mod does)
  if (r && exe) execFile('taskkill', ['/IM', exe], () => setTimeout(() => execFile('taskkill', ['/F', '/IM', exe], () => {}), 3000));
  return r;
});

let updates = null, cleaning;
ipcMain.handle('update:install', () => { clearTimeout(cleaning); return updates?.install(); }); // the .old exe must stay until the new version has opened

// Put on the desktop once: deleted by the player, it does not come back; else it follows BOSSFALL.exe when it is moved.
function desktopShortcut(exe) {
  const lnk = path.join(app.getPath('desktop'), 'BOSSFALL.lnk');
  if (readJson('shortcut2.json', false) && // 2: once more for those who lost it to the updates before 0.3.3
    !fs.existsSync(lnk)) return;
  if (shell.writeShortcutLink(lnk, { target: exe, cwd: path.dirname(exe), icon: exe, iconIndex: 0, description: 'BOSSFALL', appUserModelId: 'local.bossfall' })) writeJson('shortcut2.json', true);
}

app.setAppUserModelId('local.bossfall'); // same id as the desktop shortcut: taskbar groups under the BOSSFALL icon
app.whenReady().then(() => {
  const win = new BrowserWindow({
    icon: path.join(__dirname, 'build', 'icon.png'),
    width: 1440, height: 900, minWidth: 900, minHeight: 640,
    backgroundColor: '#050505', autoHideMenuBar: true, title: 'BOSSFALL',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }, // behind a fullscreen game the page still has to see the fight end
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.on('closed', () => stopBar?.()); // else the bar's window keeps the app open
  // after the page is up, so that looking for an update never delays the start
  const exe = process.env.BOSSFALL_EXE; // the file the player starts (build/bossfall.nsi)
  if (app.isPackaged && exe) win.webContents.once('did-finish-load', () => {
    const fs = require('original-fs'), { startUpdates, clearOld } = require('./src/update.js'); // original-fs: Electron's own takes app.asar for a folder
    writeJson('started.json', app.getVersion());
    fs.rmSync(path.join(path.dirname(process.execPath), 'starting'), { force: true }); // it opened (build/bossfall.nsi)
    desktopShortcut(exe);
    cleaning = setTimeout(() => clearOld(fs, exe, path.dirname(process.execPath)), 30000);
    updates = startUpdates({
      version: app.getVersion(), exe, fs, log: m => { try { fs.appendFileSync(file('update.log'), `${new Date().toISOString()} ${m}\n`); } catch {} }, quit: () => app.quit(),
      send: u => { if (!win.isDestroyed()) win.webContents.send('update', u); },
      readTries: () => readJson('update.json', {}), writeTries: t => writeJson('update.json', t), started: () => readJson('started.json', null),
    });
  });
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => updates?.onQuit());
