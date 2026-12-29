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
function startUpdates({ version, exe, send, readTries, writeTries, started, quit, log = console.error, fs = require('fs'), fetch = globalThis.fetch, launch = spawn, every = EVERY, within = 180000, pause = 2000 }) {
  let v = null, ready = false;
  const fail = e => { log('update ' + v + ': ' + e?.message); v = null; ready = false; fs.rmSync(exe + '.new', { force: true }); send(null); };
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
      for (let i = 1; ; i++) try { await download(asset); break; } catch (e) { if (i === 3) throw e; await wait(pause); } // a cut connection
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
        let end = Date.now() + within, left = false;
        for (; started() !== v; await wait(200)) {
          if (code === 0 && !left) { left = true; end = Math.min(end, Date.now() + within / 3); } // unpacked: only the start is left
          if (code || Date.now() > end) throw new Error('the new version did not open');
        }
        quit();
      } catch (e) {
        try {
          if (old && fs.existsSync(old)) { fs.rmSync(exe + '.bad', { force: true }); fs.renameSync(exe, exe + '.bad'); fs.renameSync(old, exe); } // no old one left: the new one stays, never no BOSSFALL.exe
        } catch (e) { log('update back: ' + e.message); if (!fs.existsSync(exe)) fs.renameSync(exe + '.bad', exe); }
        fail(e);
      }
    },
    // "Play now" was chosen: the new version is there at the next start.
    onQuit() {
      if (!ready) return;
      ready = false;
      count();
      try { swap(fs, exe); } catch (e) { log('update ' + v + ': ' + e.message); }
    },
  };
}

// What the previous versions left: BOSSFALL.exe.old, and their unpacked folders (dir: the one of this version). Never a newer one: it may
// be unpacking. A folder is renamed first, which fails while it is in use: it is deleted whole or not at all.
function clearOld(fs, exe, dir) {
  const rm = p => { try { fs.rmSync(p, { recursive: true, force: true }); } catch {} }; // still in use: next time
  for (const f of fs.readdirSync(path.dirname(exe))) if (f.startsWith(path.basename(exe) + '.old') || f === path.basename(exe) + '.bad') rm(path.join(path.dirname(exe), f));
  const base = path.dirname(dir), ver = f => /^(?:app-)?(\d+\.\d+\.\d+)(?:\.(?:tmp\d+|bad|del))?$/.exec(f)?.[1], mine = ver(path.basename(dir));
  for (const f of fs.readdirSync(base)) {
    if (f === path.basename(dir) || !ver(f) || !mine || newer(ver(f), mine)) continue;
    const p = path.join(base, f), del = f.endsWith('.del') ? p : p + '.del';
    try { if (p !== del) fs.renameSync(p, del); } catch { continue; }
    rm(del);
  }
}

module.exports = { startUpdates, clearOld };
