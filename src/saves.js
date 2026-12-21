// "Start in front of the boss": swap in a save the player prepared, after backing up the real one.
const fs = require('fs');
const path = require('path');
const { tr } = require('./tr.js');

function applySave(gameDir, saveFile, backupRoot, keep = 5) {
  if (!gameDir || !fs.existsSync(gameDir) || !fs.statSync(gameDir).isDirectory()) throw new Error(tr('Dossier de sauvegarde du jeu introuvable : ', 'Game save folder not found: ') + gameDir);
  if (!saveFile || !fs.existsSync(saveFile) || !fs.statSync(saveFile).isFile()) throw new Error(tr('Sauvegarde du boss introuvable : ', 'Boss save not found: ') + saveFile);

  // Backup first: never overwrite real progress without a copy.
  fs.mkdirSync(backupRoot, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-') + '-' + process.hrtime.bigint().toString().slice(-6);
  fs.cpSync(gameDir, path.join(backupRoot, stamp), { recursive: true });

  fs.copyFileSync(saveFile, path.join(gameDir, path.basename(saveFile)));

  const all = fs.readdirSync(backupRoot).sort();
  for (const old of all.slice(0, Math.max(0, all.length - keep))) fs.rmSync(path.join(backupRoot, old), { recursive: true, force: true });
}

module.exports = { applySave };
