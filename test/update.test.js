const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { EventEmitter } = require('node:events');
const { startUpdates, clearOld } = require('../src/update.js');

// A BOSSFALL.exe in a folder of its own, and a GitHub with one release.
function setup({ tag = 'v0.2.0', digest, tries = {}, code = 0, opens = true, name = 'BOSSFALL.exe', cuts = 0, onLaunch } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bossfall-upd-')), exe = path.join(dir, 'BOSSFALL.exe'), body = Buffer.from('new version');
  fs.writeFileSync(exe, 'old version');
  const s = { dir, exe, sent: [], tries, quits: 0, launched: null, started: '0.1.0', read: () => fs.readFileSync(exe, 'utf8') };
  const asset = { name, size: body.length, digest: digest ?? 'sha256:' + crypto.createHash('sha256').update(body).digest('hex'), browser_download_url: 'file' };
  s.up = startUpdates({
    version: '0.1.0', exe, within: 300, pause: 1, log() {}, send: m => s.sent.push(m), readTries: () => s.tries, writeTries: t => { s.tries = t; }, started: () => s.started, quit: () => s.quits++,
    fetch: async url => url === 'file' ? new Response(cuts-- > 0 ? 'cut' : body) : Response.json({ tag_name: tag, assets: [asset] }),
    launch: (...a) => { s.launched = a; onLaunch?.(s); if (opens) s.started = '0.2.0'; const p = Object.assign(new EventEmitter(), { unref() {} }); setImmediate(() => p.emit('exit', code)); return p; },
  });
  return s;
}

test('update found: downloaded, checked, BOSSFALL.exe replaced, the new one started, then this one quits', async () => {
  const s = setup();
  await s.up.checking;
  assert.deepStrictEqual([s.sent[0], s.sent.at(-1)], [{ old: '0.1.0', v: '0.2.0', p: 0 }, { old: '0.1.0', v: '0.2.0', p: 1, ready: true }]);
  assert.strictEqual(s.read(), 'old version');
  await s.up.install();
  assert.deepStrictEqual([s.read(), s.launched[0], s.launched[1], s.quits], ['new version', s.exe, ['--updated'], 1]);
  s.up.onQuit();
  assert.strictEqual(s.read(), 'new version');
});

test('a new version that does not open is taken back', async () => {
  for (const o of [{ opens: false }, { opens: false, code: 1 }]) {
    const s = setup(o);
    await s.up.checking;
    await s.up.install();
    assert.deepStrictEqual([s.read(), s.quits, s.sent.at(-1), s.tries], ['old version', 0, null, { v: '0.2.0', n: 1 }]);
  }
});

test('play now: replaced when BOSSFALL quits, without starting it', async () => {
  const s = setup();
  await s.up.checking;
  s.up.onQuit();
  assert.deepStrictEqual([s.read(), s.launched], ['new version', null]);
});

test('nothing is installed: same or older version, damaged file, other file, 3 failures', async () => {
  for (const o of [{ tag: 'v0.1.0' }, { tag: 'v0.0.9' }, { digest: 'sha256:00' }, { name: 'BOSSFALL-Setup.exe' }, { tries: { v: '0.2.0', n: 3 } }]) {
    const s = setup(o);
    await s.up.checking;
    await s.up.install();
    s.up.onQuit();
    assert.deepStrictEqual([s.read(), fs.readdirSync(s.dir), s.sent.at(-1) ?? null], ['old version', ['BOSSFALL.exe'], null]);
  }
  const s = setup({ tag: 'v0.10.0', tries: { v: '0.2.0', n: 3 } });
  await s.up.checking;
  assert.strictEqual(s.sent.at(-1).ready, true);
});

test('a cut download is tried again', async () => {
  const s = setup({ cuts: 2 });
  await s.up.checking;
  assert.strictEqual(s.sent.at(-1).ready, true);
});

test('there is always a BOSSFALL.exe, even with the old one deleted meanwhile', async () => {
  const s = setup({ opens: false, onLaunch: s => fs.rmSync(s.exe + '.old') });
  await s.up.checking;
  await s.up.install();
  assert.deepStrictEqual([s.read(), s.sent.at(-1)], ['new version', null]);
});

test('a newer version being unpacked is never touched by the clean-up', () => {
  const s = fs.mkdtempSync(path.join(os.tmpdir(), 'bossfall-new-'));
  for (const f of ['BOSSFALL.exe', 'app/0.3.2/a', 'app/app-0.3.3.tmp5/a', 'app/app-0.3.4/a', 'app/app-0.3.10/a', 'app/app-0.3.11.tmp7/a']) { fs.mkdirSync(path.dirname(path.join(s, f)), { recursive: true }); fs.writeFileSync(path.join(s, f), ''); }
  clearOld(fs, path.join(s, 'BOSSFALL.exe'), path.join(s, 'app/app-0.3.4'));
  assert.deepStrictEqual(fs.readdirSync(s + '/app').sort(), ['app-0.3.10', 'app-0.3.11.tmp7', 'app-0.3.4']);
});

test('leftovers of the previous version are deleted, nothing else', () => {
  const s = fs.mkdtempSync(path.join(os.tmpdir(), 'bossfall-old-'));
  for (const f of ['x/BOSSFALL.exe', 'x/BOSSFALL.exe.old', 'x/BOSSFALL.exe.old2', 'x/photo.old', 'app/0.1.0/a', 'app/0.2.0/a', 'app/0.1.5.tmp12/a', 'app/saves/a']) { fs.mkdirSync(path.dirname(path.join(s, f)), { recursive: true }); fs.writeFileSync(path.join(s, f), ''); }
  clearOld(fs, path.join(s, 'x/BOSSFALL.exe'), path.join(s, 'app/0.2.0'));
  assert.deepStrictEqual([fs.readdirSync(s + '/x'), fs.readdirSync(s + '/app')], [['BOSSFALL.exe', 'photo.old'], ['0.2.0', 'saves']]);
});
