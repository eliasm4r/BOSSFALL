const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const { startUpdates } = require('../src/update.js');

function setup(tries = {}) {
  const u = Object.assign(new EventEmitter(), {
    checks: 0, downloads: 0, installs: 0,
    async checkForUpdates() { this.checks++; }, async downloadUpdate() { this.downloads++; }, quitAndInstall(...a) { this.installs++; this.args = a; },
  });
  const s = { u, sent: [], tries };
  s.up = startUpdates(u, { version: '0.1.0', send: m => s.sent.push(m), readTries: () => s.tries, writeTries: t => { s.tries = t; } });
  return s;
}

test('update found: progress is sent, installed only once downloaded, then restarted', () => {
  const { u, up, sent, ...s } = setup();
  assert.strictEqual(u.checks, 1);
  u.emit('update-available', { version: '0.2.0' });
  up.install();
  assert.strictEqual(u.installs, 0);
  u.emit('download-progress', { percent: 40 });
  u.emit('update-downloaded');
  assert.deepStrictEqual(sent, [{ old: '0.1.0', v: '0.2.0', p: 0 }, { old: '0.1.0', v: '0.2.0', p: 0.4 }, { old: '0.1.0', v: '0.2.0', p: 1, ready: true }]);
  up.install();
  assert.deepStrictEqual([u.installs, u.args], [1, [true, true]]);
});

test('a version whose install failed 3 times is left alone, a newer one is not', () => {
  const s = setup({ v: '0.2.0', n: 2 });
  s.u.emit('update-available', { version: '0.2.0' });
  s.u.emit('update-downloaded');
  s.up.install();
  assert.deepStrictEqual(s.tries, { v: '0.2.0', n: 3 });
  const t = setup(s.tries);
  t.u.emit('update-available', { version: '0.2.0' });
  assert.strictEqual(t.u.downloads, 0);
  t.u.emit('update-available', { version: '0.3.0' });
  assert.strictEqual(t.u.downloads, 1);
});

test('an error frees the page and never installs', () => {
  const s = setup();
  s.u.emit('update-available', { version: '0.2.0' });
  s.u.emit('error', new Error('offline'));
  assert.strictEqual(s.sent.at(-1), null);
  s.up.install();
  assert.strictEqual(s.u.installs, 0);
});
