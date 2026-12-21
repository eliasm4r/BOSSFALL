// Canvas effects of the IMPOSSIBLE summon, timed with Sfx.impossible():
//   0-1.3 s  the call: heartbeat pulses (0.25 / 0.62 s), glowing cracks tearing out of the centre,
//            embers sucked into the centre faster and faster
//   1.32 s   impact: white flash, shockwaves, stone shards blown outwards
//   after    presence: lightning around the cards, smoke spiralling around them, embers rising, red fog
// SummonFX.start(root) -> { burst(card), stop() }. burst() replays the impact on a card that joins later.
window.SummonFX = (() => {
  const IMPACT = 1.32, BEATS = [0.25, 0.62];
  const rnd = (a, b) => a + Math.random() * (b - a);

  function start(root) {
    const cv = document.createElement('canvas');
    cv.className = 'sc-fx';
    root.prepend(cv);
    const ctx = cv.getContext('2d');
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    let W, H, cx, cy;
    const size = () => { W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); cx = W / 2; cy = H * 0.55; };
    size();
    addEventListener('resize', size);

    const t0 = performance.now();
    let last = t0, raf = 0, impacted = false, nextBolt = IMPACT + 0.25, flash = 0;
    const embers = [], shards = [], rings = [], smoke = [], bolts = [];

    // Cracks: jagged branches from the centre, drawn progressively before the impact.
    const cracks = Array.from({ length: 9 }, (_, i) => {
      let a = (i / 9) * Math.PI * 2 + rnd(-0.2, 0.2), x = 0, y = 0;
      const pts = [[0, 0]];
      const len = rnd(0.35, 0.6) * Math.max(innerWidth, innerHeight);
      for (let d = 0; d < len; d += rnd(18, 40)) { a += rnd(-0.45, 0.45); x += Math.cos(a) * 30; y += Math.sin(a) * 30; pts.push([x, y]); }
      return pts;
    });

    const cards = () => [...root.querySelectorAll('.sc-card')].map(c => c.getBoundingClientRect()).filter(r => r.width);

    function shardBurst(x, y, n, power) {
      for (let i = 0; i < n; i++) {
        const a = rnd(0, Math.PI * 2), v = rnd(0.3, 1) * power;
        shards.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - rnd(0, power * 0.3), r: rnd(0, 6.28), vr: rnd(-12, 12),
          s: rnd(3, 11), life: rnd(1.2, 2.4), age: 0, hot: Math.random() < 0.4 });
      }
    }
    function impact(x, y, big) {
      flash = big ? 1 : 0.55;
      rings.push({ x, y, r: 10, v: big ? 2600 : 1800, w: big ? 26 : 16, age: 0 }, { x, y, r: 0, v: big ? 1400 : 1000, w: 8, age: 0 });
      shardBurst(x, y, big ? 170 : 80, big ? 1300 : 900);
    }

    // Lightning: midpoint displacement between two points, with a few forks.
    function bolt(x1, y1, x2, y2, rough) {
      let pts = [[x1, y1], [x2, y2]];
      for (let k = 0; k < 6; k++) {
        const next = [];
        for (let i = 0; i < pts.length - 1; i++) {
          const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
          next.push(pts[i], [(ax + bx) / 2 + rnd(-rough, rough), (ay + by) / 2 + rnd(-rough, rough)]);
        }
        next.push(pts[pts.length - 1]); pts = next; rough /= 1.9;
      }
      return pts;
    }
    function strike() {
      const rs = cards();
      if (!rs.length) return;
      const r = rs[Math.floor(Math.random() * rs.length)];
      const side = Math.random() < 0.5 ? -1 : 1;
      const x1 = r.left + r.width / 2 + side * r.width * rnd(0.45, 0.7), y1 = r.top + rnd(0, r.height);
      const x2 = x1 + side * rnd(80, 260), y2 = y1 + rnd(-180, 180);
      bolts.push({ pts: bolt(x1, y1, x2, y2, 60), age: 0, life: rnd(0.12, 0.25) });
      if (Math.random() < 0.5) bolts.push({ pts: bolt(x1, y1, x1 + side * rnd(40, 140), y1 + rnd(-120, 120), 35), age: 0, life: 0.15 });
      window.Sfx?.crackle?.();
    }

    function frame(now) {
      const t = (now - t0) / 1000, dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, W, H);

      // Red fog breathing behind everything (grows after the impact).
      const fog = (t < IMPACT ? t / IMPACT * 0.35 : 0.55) * (0.85 + 0.15 * Math.sin(t * 3.2));
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.7);
      g.addColorStop(0, `rgba(120,0,12,${fog})`); g.addColorStop(0.5, `rgba(40,0,4,${fog * 0.6})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

      // Heartbeats: a red ring + glow on each beat.
      for (const b of BEATS) {
        const k = (t - b) / 0.7;
        if (k > 0 && k < 1) {
          ctx.strokeStyle = `rgba(255,26,46,${(1 - k) * 0.7})`; ctx.lineWidth = 6 * (1 - k) + 1;
          ctx.beginPath(); ctx.arc(cx, cy, 40 + k * Math.min(W, H) * 0.45, 0, Math.PI * 2); ctx.stroke();
        }
      }

      // Cracks grow from 0.55 s to the impact, then glow and fade.
      if (t > 0.55 && t < IMPACT + 2.5) {
        const grow = Math.min(1, (t - 0.55) / (IMPACT - 0.55)), fade = t > IMPACT ? Math.max(0, 1 - (t - IMPACT) / 2.5) : 1;
        ctx.save(); ctx.translate(cx, cy); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (const pts of cracks) {
          const n = Math.max(2, Math.floor(pts.length * grow));
          for (const [w, c] of [[9, `rgba(255,26,46,${0.25 * fade})`], [2.2, `rgba(255,170,150,${0.9 * fade})`]]) {
            ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(0, 0);
            for (let i = 1; i < n; i++) ctx.lineTo(pts[i][0], pts[i][1]);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // Embers: sucked into the centre before the impact, rising after.
      const want = t < IMPACT ? 140 : 90;
      while (embers.length < want) {
        if (t < IMPACT) { const a = rnd(0, 6.28), d = rnd(0.4, 0.8) * Math.max(W, H); embers.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, in: true, s: rnd(1, 2.6) }); }
        else embers.push({ x: rnd(0, W), y: H + 10, vy: -rnd(40, 140), vx: rnd(-20, 20), s: rnd(1, 2.8), in: false, ph: rnd(0, 6.28) });
      }
      for (let i = embers.length - 1; i >= 0; i--) {
        const e = embers[i];
        if (e.in) {
          if (t >= IMPACT) { embers.splice(i, 1); continue; }
          const k = 2 + t * 6; e.x += (cx - e.x) * k * dt; e.y += (cy - e.y) * k * dt;
          if (Math.hypot(cx - e.x, cy - e.y) < 12) { embers.splice(i, 1); continue; }
        } else {
          e.y += e.vy * dt; e.x += (e.vx + Math.sin(t * 2 + e.ph) * 25) * dt;
          if (e.y < -10) { embers.splice(i, 1); continue; }
        }
        ctx.fillStyle = `rgba(255,${80 + (e.s * 30) | 0},40,0.85)`; ctx.shadowColor = '#ff3a1a'; ctx.shadowBlur = 8;
        ctx.fillRect(e.x, e.y, e.s, e.s);
      }
      ctx.shadowBlur = 0;

      // The impact itself.
      if (!impacted && t >= IMPACT) { impacted = true; impact(cx, cy, true); }

      // Smoke spiralling around the cards.
      if (impacted) {
        for (const r of cards()) if (Math.random() < 0.6) {
          const a = rnd(0, 6.28), d = r.width * rnd(0.7, 1.1);
          smoke.push({ ox: r.left + r.width / 2, oy: r.top + r.height / 2, a, d, va: rnd(0.6, 1.4) * (Math.random() < 0.5 ? -1 : 1), s: rnd(30, 70), age: 0, life: rnd(1.5, 2.8) });
        }
      }
      for (let i = smoke.length - 1; i >= 0; i--) {
        const p = smoke[i]; p.age += dt;
        if (p.age > p.life) { smoke.splice(i, 1); continue; }
        p.a += p.va * dt; p.d *= 1 - 0.25 * dt;
        const x = p.ox + Math.cos(p.a) * p.d, y = p.oy + Math.sin(p.a) * p.d * 1.25, k = p.age / p.life;
        const sg = ctx.createRadialGradient(x, y, 0, x, y, p.s);
        sg.addColorStop(0, `rgba(10,0,2,${0.5 * Math.sin(k * Math.PI)})`); sg.addColorStop(1, 'rgba(10,0,2,0)');
        ctx.fillStyle = sg; ctx.fillRect(x - p.s, y - p.s, p.s * 2, p.s * 2);
      }

      // Shockwaves.
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i]; r.age += dt; r.r += r.v * dt; r.v *= 1 - 1.6 * dt;
        const a = Math.max(0, 1 - r.age / 0.9);
        if (!a) { rings.splice(i, 1); continue; }
        ctx.strokeStyle = `rgba(255,${120 + 100 * a | 0},${120 * a | 0},${a})`; ctx.lineWidth = r.w * a + 1;
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
      }

      // Stone shards with gravity; the hot ones glow.
      for (let i = shards.length - 1; i >= 0; i--) {
        const s = shards[i]; s.age += dt;
        if (s.age > s.life) { shards.splice(i, 1); continue; }
        s.vy += 1400 * dt; s.vx *= 1 - 0.8 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.r += s.vr * dt;
        const a = 1 - s.age / s.life;
        ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.r); ctx.globalAlpha = a;
        ctx.fillStyle = s.hot ? '#ff5a2a' : '#2a1416';
        if (s.hot) { ctx.shadowColor = '#ff2a10'; ctx.shadowBlur = 10; }
        ctx.beginPath(); ctx.moveTo(-s.s, -s.s * 0.4); ctx.lineTo(s.s * 0.8, -s.s * 0.6); ctx.lineTo(s.s * 0.3, s.s * 0.7); ctx.closePath(); ctx.fill();
        ctx.restore();
      }

      // Lightning around the cards.
      if (impacted && t > nextBolt) { strike(); nextBolt = t + rnd(0.25, 0.9); }
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i]; b.age += dt;
        if (b.age > b.life) { bolts.splice(i, 1); continue; }
        const a = (1 - b.age / b.life) * (Math.random() < 0.3 ? 0.4 : 1); // flicker
        for (const [w, c] of [[7, `rgba(255,26,46,${0.35 * a})`], [1.6, `rgba(255,235,235,${a})`]]) {
          ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(b.pts[0][0], b.pts[0][1]);
          for (const [x, y] of b.pts) ctx.lineTo(x, y);
          ctx.stroke();
        }
      }

      // White flash on impact.
      if (flash > 0) { ctx.fillStyle = `rgba(255,240,235,${flash})`; ctx.fillRect(0, 0, W, H); flash = Math.max(0, flash - dt * 2.6); }

      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    return {
      // A card joining the summon later gets its own (smaller) impact.
      burst(card) { const r = card.getBoundingClientRect(); impact(r.left + r.width / 2, r.top + r.height / 2, false); },
      stop() { cancelAnimationFrame(raf); removeEventListener('resize', size); },
    };
  }

  return { start };
})();
