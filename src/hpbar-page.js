// Draws the monster's health; src/hpbar.js calls setHp(current, max) each time the game reports a change.
const k = document.getElementById('k'), q = s => k.querySelector(s), info = new URLSearchParams(location.search);
const fmt = n => Math.round(n).toLocaleString(info.get('lang'));
q('.name').textContent = info.get('name');
q('.dead').textContent = info.get('dead');
q('img').src = info.get('img');
q('img').onerror = () => q('img').remove();

let hp = null;
function fly(cls, text, x, y, dx, dy, ms) {
  const e = document.createElement('div');
  e.className = cls; e.textContent = text; e.style.left = x + '%'; e.style.top = y + '%';
  k.append(e);
  e.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translate(${dx}px,${dy}px)` }], { duration: ms, easing: 'ease-out', fill: 'forwards' }).onfinish = () => e.remove();
}
function setHp(now, max) {
  const lost = hp === null ? 0 : hp - now, v = Math.min(1, Math.max(0, now / max)), part = lost / max;
  hp = now;
  k.style.setProperty('--v', v);
  q('.pct').innerHTML = Math.ceil(v * 100) + '<small> %</small>';
  q('.hp').textContent = `${fmt(now)} / ${fmt(max)} ${info.get('unit')}`;
  k.classList.toggle('low', v > 0 && v < .25);
  k.classList.toggle('over', v <= 0);
  if (lost < 1) return;
  const x = 21 + 74.5 * v;
  fly('dmg', '-' + fmt(lost), Math.min(x, 82), 66, 14, 44, 1100);
  for (let i = 0; i < Math.min(40, 6 + part * 200); i++) fly('sp', '', x, 56, (Math.random() - .3) * 110, (Math.random() - .6) * 90, 400 + Math.random() * 600);
  if (part < .004) return; // small hits: no shake
  const s = Math.min(12, 2 + part * 60);
  k.animate([0, 1, -1, .6, -.4, 0].map(n => ({ transform: `translate(${n * s}px,${-n * s * .4}px)` })), { duration: 260 });
  q('.plate').animate([{ filter: 'brightness(2.2)' }, { filter: 'none' }], 240);
}
