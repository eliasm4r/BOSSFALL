// Synthesized casino sounds (no audio files). Everything goes through one master bus with a
// compressor, so overlapping sounds never stack into a harsh mess.
window.Sfx = (() => {
  let ctx, bus, vol = 1;
  const ac = () => {
    try {
      if (!ctx) {
        ctx = new AudioContext();
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -24; comp.ratio.value = 8;
        bus = ctx.createGain();
        bus.gain.value = 0.55 * vol;
        bus.connect(comp).connect(ctx.destination);
      }
      if (ctx.state === 'suspended') ctx.resume();
    } catch { ctx = null; }
    return ctx;
  };
  let muted = false;

  const voice = (type, f0, f1, dur, peak, when = 0, lp = 3000) => {
    const c = ac(); if (!c || muted) return;
    const t = c.currentTime + when, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    f.type = 'lowpass'; f.frequency.value = lp;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(bus);
    o.start(t); o.stop(t + dur + 0.02);
  };

  // Reel ratchet: one shared ticker for all reels, soft wooden click.
  let lastTick = 0;
  function tick() {
    const now = performance.now();
    if (now - lastTick < 55) return;
    lastTick = now;
    voice('triangle', 1400, 700, 0.03, 0.05, 0, 2200);
  }

  // Reel stops: muted "clack" (short low thump + small click on top).
  let lastStop = 0;
  function stop() {
    const now = performance.now();
    if (now - lastStop < 90) return;
    lastStop = now;
    voice('sine', 180, 70, 0.16, 0.32, 0, 900);
    voice('triangle', 2400, 1600, 0.02, 0.04, 0, 4000);
  }

  // Hard boss: slow sub swell, two detuned lows beating together.
  function hard() {
    voice('sine', 70, 42, 1.6, 0.4, 0, 400);
    voice('sine', 73, 44, 1.6, 0.25, 0.05, 400);
    voice('triangle', 110, 55, 1.1, 0.06, 0.1, 500);
  }

  // Failed attempt: two soft falling notes.
  function fail() {
    voice('triangle', 330, 320, 0.14, 0.08, 0, 1500);
    voice('triangle', 247, 240, 0.22, 0.08, 0.13, 1500);
  }

  // Boss cleared ("Réussi"): quick bright two-note chime.
  function ok() {
    voice('triangle', 784, 784, 0.12, 0.1, 0, 4000);
    voice('triangle', 1175, 1175, 0.25, 0.1, 0.08, 4000);
  }

  // Win: three rising notes.
  function win() {
    [523, 659, 784].forEach((f, i) => voice('triangle', f, f, 0.35, 0.09, i * 0.12, 3000));
  }

  // Filtered noise with a frequency sweep (whooshes, rumbles).
  const noise = (dur, f0, f1, peak, when = 0, type = 'bandpass') => {
    const c = ac(); if (!c || muted) return;
    const t = c.currentTime + when;
    const src = c.createBufferSource(), b = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const f = c.createBiquadFilter(), g = c.createGain();
    f.type = type; f.Q.value = 1.2;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + dur * 0.85); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.buffer = b;
    src.connect(f).connect(g).connect(bus);
    src.start(t);
  };

  // IMPOSSIBLE summon (timed with the black-screen animation):
  // two heartbeats in the dark, a rising whoosh, then a huge impact at 1.3 s.
  function impossible() {
    voice('sine', 62, 38, 0.3, 0.55, 0.25, 300);
    voice('sine', 62, 38, 0.3, 0.55, 0.62, 300);
    noise(0.75, 150, 2400, 0.22, 0.6);
    impact(1.32);
  }
  // The slam of a summoned card (also used for each extra impossible boss joining the summon).
  function impact(when = 0) {
    voice('sine', 95, 28, 2.4, 0.7, when, 400);
    voice('sawtooth', 55, 41, 2.2, 0.05, when, 600);
    voice('sawtooth', 58.3, 43, 2.2, 0.05, when, 600);
    noise(1.6, 900, 80, 0.3, when - 0.02 < 0 ? 0 : when - 0.02, 'lowpass');
  }

  // Lightning crackle around the summoned cards: short bright noise burst, quiet.
  function crackle() { noise(0.12, 6000, 1800, 0.08, 0); }

  // v: 0..1 (0 = muted)
  const setVolume = v => { vol = Math.min(1, Math.max(0, +v || 0)); muted = vol === 0; if (bus) bus.gain.value = 0.55 * vol; };

  return { tick, stop, hard, fail, ok, win, impossible, impact, crackle, unlock: ac, setVolume, lock: stop };
})();
