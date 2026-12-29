// The monster's health over Monster Hunter: World: a see-through window on top of the game that lets every click through.
// The mod writes hp.txt: "<health> <max> <x> <y> <width> <height of the game's picture, in pixels> <1 when the game is in front> <its process> ." (the dot: complete).
// Over a borderless or windowed game only: nothing can be drawn over exclusive fullscreen.
const fs = require('fs');
const path = require('path');

function readHp(file) {
  try {
    const m = /^(\d+) (\d+) (-?\d+) (-?\d+) (\d+) (\d+) ([01]) (\d+) \.$/.exec(fs.readFileSync(file, 'utf8').trim());
    if (!m || !+m[2]) return null;
    const [hp, max, x, y, width, height, front, pid] = m.slice(1).map(Number);
    return { hp, max, x, y, width, height, front: !!front, pid };
  } catch { return null; }
}
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

// info = { name, img, dead, unit, lang }. Returns stop().
function startBar({ BrowserWindow, screen }, file, info) {
  let win = null, last = '', place = '', closing;
  const stop = () => { clearInterval(timer); clearTimeout(closing); if (win && !win.isDestroyed()) win.destroy(); win = null; };
  const timer = setInterval(() => {
    const s = readHp(file);
    if (!s) return;
    if (!alive(s.pid)) return stop();
    if (!win) {
      win = new BrowserWindow({ show: false, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, hasShadow: false, webPreferences: { contextIsolation: true, backgroundThrottling: false } });
      win.setIgnoreMouseEvents(true);
      win.setAlwaysOnTop(true, 'screen-saver');
      win.loadFile(path.join(__dirname, 'hpbar.html'), { query: info });
      win.webContents.once('did-finish-load', () => { win.ready = true; });
    }
    if (win.isDestroyed()) return stop();
    if (!win.ready) return;
    if (!s.front || !s.height) return win.hide(); // another window in front, or the game minimized
    const u = s.height / 720, box = { x: Math.round(s.x + s.width / 2 - 270 * u), y: s.y, width: Math.round(540 * u), height: Math.round(130 * u) };
    if (JSON.stringify(box) !== place) { place = JSON.stringify(box); win.setBounds(screen.screenToDipRect(null, box)); }
    if (`${s.hp} ${s.max}` !== last) { last = `${s.hp} ${s.max}`; win.webContents.executeJavaScript(`setHp(${s.hp}, ${s.max})`).catch(() => {}); }
    if (!win.isVisible()) win.showInactive();
    if (!s.hp) closing ??= setTimeout(stop, 4000); // time to read "beaten"
  }, 100);
  return stop;
}
module.exports = { startBar, readHp };
