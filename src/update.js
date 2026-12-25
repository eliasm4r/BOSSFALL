// Auto-update from the GitHub releases, after Onyx's: looked for at startup then every 6 h, downloaded next to BOSSFALL.exe,
// checked (SHA-256 given by GitHub), then BOSSFALL.exe is replaced: when the page says no game is going on, else when BOSSFALL quits.
// The new version is watched while it starts: if it does not open, the previous one comes back.
// `tries` ({ v, n }) counts installs of one version: after 3 that did not take, that version is left alone.
const crypto = require('crypto'), path = require('path'), { spawn } = require('child_process');
const EVERY = 6 * 3600 * 1000, MAX_TRIES = 3, ASSET = 'BOSSFALL.exe';
const LATEST = 'https://api.github.com/repos/eliasm4r/BOSSFALL/releases/latest';
const wait = ms => new Promise(r => setTimeout(r, ms));
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number), i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i]; };

// A running .exe can be renamed: it is set aside as .old (deleted by the next start), and there is always a BOSSFALL.exe.
function swap(fs, exe) {
  let old = exe + '.old';
  for (let n = 2; fs.existsSync(old); n++) old = exe + '.old' + n;
  fs.renameSync(exe, old);
  try { fs.renameSync(exe + '.new', exe); } catch (e) { fs.renameSync(old, exe); throw e; }
  return old;
}

// started(): the version that last opened its window (each version writes it), so that the old one knows the new one works.
function startUpdates({ version, exe, send, readTries, writeTries, started, quit, fs = require('fs'), fetch = globalThis.fetch, launch = spawn, every = EVERY, within = 180000 }) {
  let v = null, ready = false;
  const fail = e => { console.error('update', e?.message); v = null; ready = false; fs.rmSync(exe + '.new', { force: true }); send(null); };
  const count = () => { const t = readTries(); writeTries({ v, n: t.v === v ? t.n + 1 : 1 }); };

  async function download(asset) {
    const r = await fetch(asset.browser_download_url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const hash = crypto.createHash('sha256'), f = await fs.promises.open(exe + '.new', 'w');
    let done = 0, shown = 0;
    try {
      for await (const part of r.body) {
        hash.update(part); await f.writeFile(part); done += part.length;
        if (done / asset.size - shown >= 0.01) send({ old: version, v, p: Math.min(shown = done / asset.size, 1) });
      }
      await f.sync(); // on the disk before the renames: a power cut never leaves an empty exe
    } finally { await f.close(); }
    if ('sha256:' + hash.digest('hex') !== asset.digest) throw new Error('checksum mismatch');
  }

  async function check() {
    if (v) return;
    try {
      const r = await fetch(LATEST, { headers: { 'User-Agent': 'BOSSFALL' } });
      if (!r.ok) return;
      const rel = await r.json(), found = rel.tag_name.replace(/^v/, ''), asset = rel.assets.find(a => a.name === ASSET), t = readTries();
      if (!asset || !newer(found, version) || (t.v === found && t.n >= MAX_TRIES)) return;
      v = found;
      send({ old: version, v, p: 0 });
      await download(asset);
      ready = true;
      send({ old: version, v, p: 1, ready: true });
    } catch (e) { if (v) fail(e); } // offline: tried again later
  }

  const checking = check();
  setInterval(check, every).unref?.();
  return {
    checking,
    async install() {
      if (!ready) return;
      ready = false;
      count();
      let old;
      try {
        for (let i = 0; !old; i++) try { old = swap(fs, exe); } catch (e) { if (i === 20) throw e; await wait(500); } // the antivirus often holds a file just downloaded
        let code = null;
        const p = launch(exe, ['--updated'], { detached: true, stdio: 'ignore', cwd: path.dirname(exe) });
        p.on('error', () => { code = 1; }).on('exit', c => { code = c; }); // BOSSFALL.exe itself leaves with 0 once the app is started
        p.unref();
        for (const end = Date.now() + within; started() !== v; await wait(200)) if (code || Date.now() > end) throw new Error('the new version did not open');
        quit();
      } catch (e) {
        if (old) { fs.rmSync(exe + '.bad', { force: true }); fs.renameSync(exe, exe + '.bad'); fs.renameSync(old, exe); }
        fail(e);
      }
    },
    // "Play now" was chosen: the new version is there at the next start.
    onQuit() {
      if (!ready) return;
      ready = false;
      count();
      try { swap(fs, exe); } catch (e) { console.error('update', e.message); }
    },
  };
}

// What the previous version left: BOSSFALL.exe.old, and its unpacked folder (dir: the one of this version).
function clearOld(fs, exe, dir) {
  const rm = p => { try { fs.rmSync(p, { recursive: true, force: true }); } catch {} }; // still in use: next time
  for (const f of fs.readdirSync(path.dirname(exe))) if (f.startsWith(path.basename(exe) + '.old') || f === path.basename(exe) + '.bad') rm(path.join(path.dirname(exe), f));
  for (const f of fs.readdirSync(path.dirname(dir))) if (/^\d+\.\d+\.\d+(\.tmp\d+)?$/.test(f) && f !== path.basename(dir)) rm(path.join(path.dirname(dir), f));
}

module.exports = { startUpdates, clearOld };
