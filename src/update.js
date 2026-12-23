// Auto-update from the GitHub releases (package.json build.publish), after Onyx's: looked for at startup then every 6 h,
// downloaded in the background, installed by the page when no game is going on (else when BOSSFALL quits).
// `tries` ({ v, n }) counts installs of one version: after 3 that did not take, that version is left alone.
const EVERY = 6 * 3600 * 1000, MAX_TRIES = 3;

function startUpdates(updater, { version, send, readTries, writeTries, every = EVERY }) {
  let v = null, ready = false;
  const fail = e => { console.error('update', e?.message); v = null; ready = false; send(null); };
  updater.autoDownload = false;
  updater.on('error', fail);
  updater.on('update-available', info => {
    const t = readTries();
    if (t.v === info.version && t.n >= MAX_TRIES) return;
    v = info.version;
    send({ old: version, v, p: 0 });
    updater.downloadUpdate().catch(() => {}); // reported by the 'error' event
  });
  updater.on('download-progress', d => send({ old: version, v, p: d.percent / 100 }));
  updater.on('update-downloaded', () => { ready = true; send({ old: version, v, p: 1, ready: true }); });
  const check = () => { if (!v) updater.checkForUpdates().catch(() => {}); };
  check();
  setInterval(check, every).unref?.();
  return {
    install() {
      if (!ready) return;
      ready = false;
      const t = readTries();
      writeTries({ v, n: t.v === v ? t.n + 1 : 1 });
      updater.quitAndInstall(true, true); // silent, then starts the new version
    },
  };
}

module.exports = { startUpdates };
