// Pure race logic: no DOM, no network. Loaded by node tests and by the page.
// Both players play the same game per slot; each draws their own boss in it.
(function () {
  const SLOTS = 5;
  const key = b => b.appid + ':' + b.name;
  const rand = (arr, rng) => arr[Math.floor(rng() * arr.length)];

  // Pick from `items` avoiding `used`; if all are used, allow repeats.
  function pick(items, used, rng) {
    const fresh = items.filter(x => !used.has(x));
    return rand(fresh.length ? fresh : items, rng);
  }

  // Fully random: each slot picks any eligible game, so a game can come up several times. But Monster Hunter: World once per run: its fights are long.
  const ONCE = new Set(['582010']), spent = (g, seq) => ONCE.has(String(g.appid)) && seq.some(x => String(x.appid) === String(g.appid));
  function seqOf(eligible, n, rng) {
    const seq = [];
    while (seq.length < n) { const left = eligible.filter(g => !spent(g, seq)); seq.push(rand(left.length ? left : eligible, rng)); }
    return seq;
  }

  // excluded: { [playerId]: ["appid:boss", ...] } — bosses that player can't do yet.
  // opts: { slots: 1..10 (5), hardOnly: only bosses listed in game.hard, sameGames: true }
  function createRace(playerIds, games, rng = Math.random, excluded = {}, opts = {}) {
    const n = Math.min(10, Math.max(1, Math.round(opts.slots) || SLOTS));
    const same = opts.sameGames !== false;
    const avail = {}; // avail[id][appid] = boss names that player can do
    for (const id of playerIds) {
      const skip = new Set(excluded[id] || []);
      avail[id] = {};
      for (const g of games) avail[id][g.appid] = g.bosses.filter(b => !skip.has(g.appid + ':' + b) && (!opts.hardOnly || g.hard?.includes(b) || g.impossible?.includes(b)));
      if (!Object.values(avail[id]).some(l => l.length)) throw new Error(`${id} : aucun boss ${opts.hardOnly ? 'difficile ' : ''}disponible dans les jeux sélectionnés.`);
    }
    let shared = null, pool = null;
    if (same) {
      const eligible = games.filter(g => playerIds.every(id => avail[id][g.appid].length));
      if (!eligible.length) throw new Error('Aucun jeu où chaque joueur a au moins un boss disponible.');
      shared = seqOf(eligible, n, rng);
      pool = eligible.map(g => ({ appid: g.appid, name: g.name }));
    }

    const players = {};
    for (const id of playerIds) {
      const own = games.filter(g => avail[id][g.appid].length).map(g => ({ appid: g.appid, name: g.name }));
      const seq = shared || seqOf(own, n, rng);
      players[id] = { slots: drawSlots(seq, avail[id], null, rng), avail: avail[id], own, index: 0, fails: 0 };
    }
    return { n, games: (shared || []).map(g => ({ appid: g.appid, name: g.name })), pool, players, winner: null };
  }

  function succeed(state, id) {
    const p = state.players[id];
    if (state.winner || !p) return state;
    const index = p.index + 1;
    return {
      ...state,
      players: { ...state.players, [id]: { ...p, index } },
      winner: index >= (state.n || SLOTS) ? id : null,
    };
  }

  // Draw one boss per game of `seq`, avoiding the previous run's boss at that position when possible.
  function drawSlots(seq, avail, prev, rng) {
    const slots = [];
    seq.forEach((g, i) => {
      const used = new Set(slots.filter(b => b.appid === g.appid).map(b => b.name));
      if (prev?.[i]?.appid === g.appid) used.add(prev[i].name);
      slots.push({ game: g.name, appid: g.appid, name: pick(avail[g.appid], used, rng) });
    });
    return slots;
  }

  // A failed boss restarts the whole run: index back to 0, every boss redrawn.
  // Games are redrawn too: from the games everyone can play (pool), or the player's own games.
  function fail(state, id, rng = Math.random) {
    const p = state.players[id];
    if (state.winner || !p) return state;
    const seq = seqOf(state.pool?.length ? state.pool : p.own, state.n || SLOTS, rng);
    const slots = drawSlots(seq, p.avail, p.slots, rng);
    return { ...state, players: { ...state.players, [id]: { ...p, slots, index: 0, fails: p.fails + 1 } } };
  }

  // One boss swapped for another of the same game (a buggy fight), or of another game: the rest of the run stays. No other boss there: nothing changes.
  function reroll(state, id, i, rng = Math.random, otherGame = false) {
    const p = state.players[id], b = p?.slots[i];
    if (state.winner || !b || i < p.index) return state;
    const games = (state.pool?.length ? state.pool : p.own).filter(g => String(g.appid) !== String(b.appid) && p.avail[g.appid]?.length && !spent(g, p.slots));
    if (otherGame && !games.length) return state;
    const g = otherGame ? rand(games, rng) : { appid: b.appid, name: b.game };
    const others = (p.avail[g.appid] || []).filter(n => otherGame || n !== b.name);
    if (!others.length) return state;
    const used = new Set(p.slots.filter(s => s.appid === g.appid).map(s => s.name));
    const slots = p.slots.slice();
    slots[i] = { game: g.name, appid: g.appid, name: pick(others, used, rng) };
    return { ...state, players: { ...state.players, [id]: { ...p, slots } } };
  }

  const api = { createRace, succeed, fail, reroll, key, SLOTS };
  if (typeof module !== 'undefined') module.exports = api;
  else window.Game = api;
})();
