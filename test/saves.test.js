const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { applySave } = require('../src/saves.js');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bf-'));

test('applySave backs up the game save folder, then copies the boss save into it', () => {
  const game = tmp(), backups = tmp(), src = tmp();
  fs.writeFileSync(path.join(game, 'user1.dat'), 'MY REAL PROGRESS');
  fs.writeFileSync(path.join(game, 'other.cfg'), 'cfg');
  const save = path.join(src, 'user1.dat');
  fs.writeFileSync(save, 'BEFORE BOSS');

  applySave(game, save, backups);

  assert.strictEqual(fs.readFileSync(path.join(game, 'user1.dat'), 'utf8'), 'BEFORE BOSS');
  assert.strictEqual(fs.readFileSync(path.join(game, 'other.cfg'), 'utf8'), 'cfg');
  const [b] = fs.readdirSync(backups);
  assert.strictEqual(fs.readFileSync(path.join(backups, b, 'user1.dat'), 'utf8'), 'MY REAL PROGRESS');
});

test('applySave keeps only the newest backups', () => {
  const game = tmp(), backups = tmp(), src = tmp();
  const save = path.join(src, 's.sav');
  fs.writeFileSync(save, 'x');
  for (let i = 0; i < 7; i++) applySave(game, save, backups, 5);
  assert.strictEqual(fs.readdirSync(backups).length, 5);
});

test('applySave refuses missing folders/files and touches nothing', () => {
  const game = tmp(), backups = tmp();
  fs.writeFileSync(path.join(game, 'a'), 'keep');
  assert.throws(() => applySave(game, path.join(game, 'nope.sav'), backups), /introuvable/);
  assert.throws(() => applySave(path.join(game, 'nodir'), path.join(game, 'a'), backups), /introuvable/);
  assert.strictEqual(fs.readFileSync(path.join(game, 'a'), 'utf8'), 'keep');
  assert.strictEqual(fs.readdirSync(backups).length, 0);
});
