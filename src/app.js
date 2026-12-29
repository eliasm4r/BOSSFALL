{
  const api = window.api;
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const isSteam = id => /^\d+$/.test(String(id));
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  // Steam art ships with the app (src/covers); the error handler below falls back to the CDN.
  const steamArt = (id, kind = 'library_600x900') => isSteam(id) ? `covers/${id}_${kind}.jpg` : BLANK;
  const art = (g, kind) => g.cover || steamArt(g.appid, kind);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const HOST = 'host';

  // Title "C": letters rise out of a blur one by one, embers drift up, red line with a diamond.
  const LOGO = `<div class="logo" role="img" aria-label="BOSSFALL">
    <div class="embers">${Array.from({ length: 24 }, () => `<i style="left:${(Math.random() * 100).toFixed(1)}%;--dx:${Math.round(Math.random() * 80 - 40)}px;animation-duration:${(3 + Math.random() * 4).toFixed(1)}s;animation-delay:${(Math.random() * 5).toFixed(1)}s"></i>`).join('')}</div>
    <div class="lt">${[...'BOSSFALL'].map((ch, i) => `<span style="animation-delay:${(0.1 + i * 0.1).toFixed(1)}s">${ch}</span>`).join('')}</div>
    <div class="line"><i></i><b></b><i></i></div>
  </div>`;

  let db = [], settings = {}, role = null, myId = null, room = null, filter = '';

  const toast = (msg, ms = 3200) => {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove('on'), ms);
  };
  const save = () => api.saveSettings(settings);
  const allGames = () => db.concat(room?.custom || []);
  const gameOf = id => allGames().find(g => String(g.appid) === String(id));
  const tierOf = (g, b) => g.impossible?.includes(b) ? 'impossible' : g.hard?.includes(b) ? 'hard' : 'normal';
  // Player's own difficulty choice for a boss (settings.tiers["appid:boss"]) overrides the built-in list.
  function applyTier(k, t) {
    const i = k.indexOf(':'), g = gameOf(k.slice(0, i)), b = k.slice(i + 1);
    if (!g || !g.bosses.includes(b)) return;
    g.hard = (g.hard || []).filter(x => x !== b);
    g.impossible = (g.impossible || []).filter(x => x !== b);
    if (t === 'hard' || t === 'impossible') g[t].push(b);
  }
  // Built-in lists, so a guest can switch to the host's tiers (room.tiers) and back to their own.
  let base = [], usedTiers = null;
  function useTiers(t) {
    const key = JSON.stringify(t || {});
    if (key === usedTiers) return;
    usedTiers = key;
    db.forEach((g, i) => { g.hard = base[i].hard.slice(); g.impossible = base[i].impossible.slice(); });
    for (const [k, v] of Object.entries(t || {})) if (typeof v === 'string') applyTier(k, v);
  }
  // UI language: settings.lang ('fr' | 'en'), picked from the system language on first run
  const tr = (fr, en) => (settings.lang === 'en' ? en : fr);
  const nameOf = pid => room?.players[pid]?.name || tr('Joueur', 'Player');
  // game.js / net.js errors are French: English versions for the toast
  const errTr = m => tr(m, m.replace(/ : aucun boss (difficile )?disponible dans les jeux sélectionnés\./, (_, h) => `: no ${h ? 'hard ' : ''}boss available in the selected games.`)
    .replace('Aucun jeu où chaque joueur a au moins un boss disponible.', 'No game where every player has at least one boss available.')
    .replace('Salon introuvable. Vérifie le code.', 'Room not found. Check the code.')
    .replace(/^Connexion impossible \((.*)\)\.$/, 'Cannot connect ($1).')
    .replace('Pas de réponse du salon.', 'No answer from the room.'));
  const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;

  /* ---------- update ---------- */
  // Never over a game: only outside a room. "Play now" leaves the install for when BOSSFALL quits.
  let upd = null, updLater = false;
  function showUpdate() {
    const box = $('#update'), on = !!upd && !room && !updLater;
    if (!on) { box.hidden = true; box.innerHTML = ''; return; }
    if (box.hidden) {
      box.innerHTML = `<h2>${tr('Mise à jour', 'Update')}</h2><div class="dim">${esc(upd.old)} → ${esc(upd.v)}</div><div class="bar"><i></i></div><div class="dim st"></div>
        <button class="g" data-act="updlater">${tr('Jouer sans attendre', 'Play now')}</button>`;
      box.hidden = false;
      closeModal();
    }
    box.querySelector('.bar i').style.transform = `scaleX(${upd.p})`;
    box.querySelector('.st').textContent = upd.ready ? tr('Installation : la nouvelle version s\'ouvre toute seule dans environ 30 s.', 'Installing: the new version opens on its own in about 30 s.') : tr(`Téléchargement ${Math.round(upd.p * 100)} %`, `Downloading ${Math.round(upd.p * 100)}%`);
    box.querySelector('button').hidden = !!upd.ready;
    if (upd.ready) api.installUpdate();
  }
  api.onUpdate(u => { upd = u; if (settings.lang) showUpdate(); });

  /* ---------- home ---------- */
  function home(err) {
    Net.close();
    role = myId = room = null;
    renderAsks();
    built = null;
    useTiers(settings.tiers); // back to my own tiers after a guest session
    document.documentElement.lang = settings.lang;
    // wall of game covers sliding sideways behind the home screen: 4 rows, each doubled so the loop has no seam
    const pics = db.filter(g => isSteam(g.appid)).map(g => `<img alt="" decoding="async" src="${art(g)}">`);
    const wall = [0, 1, 2, 3].map(r => { const row = pics.slice(r * 12, r * 12 + 12).join(''); return `<div class="wr">${row}${row}</div>`; }).join('');
    $('#app').innerHTML = `<div class="wall" aria-hidden="true">${wall}</div>${LOGO}
      <div class="home">
        <div class="duo"><div><label for="name">${tr('Pseudo', 'Nickname')}</label><input id="name" maxlength="20" value="${esc(settings.name)}"></div>
          <div><label for="sid">${tr('SteamID ou lien de profil Steam', 'SteamID or Steam profile link')}</label><input id="sid" value="${esc(settings.steamId)}" placeholder="steamcommunity.com/id/..."></div></div>
        <div class="duo main"><button class="big" data-act="create">${tr('Créer un salon', 'Create a room')}</button><button class="g" data-act="solo">${tr('Jouer en solo', 'Play solo')}</button></div>
        <div class="join"><input id="code" class="code-in" maxlength="4" placeholder="CODE" aria-label="${tr('Code du salon', 'Room code')}"><button data-act="join">${tr('Rejoindre', 'Join')}</button></div>
        <button class="g" data-act="opts">${tr('Réglages', 'Settings')}</button>
        ${err ? `<p style="color:#ff8a96">${esc(err)}</p>` : ''}
      </div>
      <button class="g setup-btn" data-act="setup">${tr('Installer', 'Install')}</button>
      <button class="g lang-btn" data-act="lang" title="${tr('Passer en anglais', 'Switch to French')}">${tr('EN', 'FR')}</button>`;
    showUpdate();
  }

  function readHome() {
    settings.name = $('#name').value.trim().slice(0, 20);
    settings.steamId = $('#sid').value.trim();
    save();
    return settings.name || (toast(tr('Choisis un pseudo.', 'Pick a nickname.')), null);
  }

  const me = () => ({ name: settings.name, steamId: settings.steamId, excluded: settings.excluded, online: true });

  const newRoom = code => ({
    code,
    players: { [HOST]: me() },
    selected: settings.lastSelected || db.filter(g => g.fav).map(g => g.appid),
    custom: settings.custom,
    tiers: settings.tiers,
    opts: { slots: 5, hardOnly: false, sameGames: true, ...settings.roomOpts },
    race: null,
    raceId: 0,
    asks: [], // what guests want unticked: { id, by, appid, boss? }, answered by the host
  });

  async function create(solo) {
    if (!readHome()) return;
    if (solo) { role = 'host'; myId = HOST; room = newRoom('SOLO'); return render(); } // no network at all
    $('#app').innerHTML = `${LOGO}<p class="dim" style="text-align:center">${tr('Création du salon…', 'Creating the room…')}</p>`;
    for (let i = 0; i < 5; i++) {
      const code = Array.from({ length: 4 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('');
      try {
        await Net.host(code, {
          onMessage: (c, m) => {
            if (m?.t !== 'act') return;
            if (m.a === 'hello') {
              const id = String(m.id || '');
              if (!/^[a-z0-9]{8,24}$/.test(id) || id === HOST) return;
              c.pid = id; // identity is bound to the connection from here on
            }
            if (c.pid) apply(c.pid, m);
          },
          onLeave: c => { if (c.pid && room?.players[c.pid]) { room.players[c.pid].online = false; sync(); } },
          onError: e => toast(tr('Réseau : ', 'Network: ') + e.type),
        });
        role = 'host';
        myId = HOST;
        room = newRoom(code);
        return render();
      } catch (e) {
        Net.close();
        if (e.message !== 'taken') return home(tr('Connexion impossible : ', 'Cannot connect: ') + (e.type || e.message));
      }
    }
    home(tr('Impossible de créer un salon, réessaie.', 'Could not create a room, try again.'));
  }

  async function join() {
    if (!readHome()) return;
    const code = $('#code').value.trim().toUpperCase();
    if (code.length !== 4) return toast(tr('Le code fait 4 caractères.', 'The code is 4 characters long.'));
    $('#app').innerHTML = `${LOGO}<p class="dim" style="text-align:center">${tr('Connexion au salon…', 'Joining the room…')}</p>`;
    try {
      await Net.join(code, {
        onMessage: (_c, m) => { if (m?.t === 'room') { room = m.room; if (room?.tiers && typeof room.tiers === 'object') useTiers(room.tiers); render(); } },
        onLeave: () => { if (role === 'guest') home(tr('Connexion perdue avec le salon. Rejoins avec le même code pour reprendre ta partie.', 'Lost connection to the room. Join again with the same code to resume your game.')); },
      });
      role = 'guest';
      myId = settings.clientId;
      Net.send({ t: 'act', a: 'hello', id: myId, name: settings.name, steamId: settings.steamId, excluded: settings.excluded });
    } catch (e) {
      home(errTr(e.message));
    }
  }

  /* ---------- host authority ---------- */
  const strList = (l, max) => (Array.isArray(l) ? l.slice(0, max).map(String) : []);

  // Every state change goes through here. pid comes from the connection, never from the message body.
  function apply(pid, m) {
    const p = room.players;
    const isHost = pid === HOST;
    switch (m.a) {
      case 'hello':
        p[pid] = { name: String(m.name || tr('Joueur', 'Player')).slice(0, 20), steamId: String(m.steamId || '').slice(0, 200), excluded: isHost ? strList(m.excluded, 5000) : [], online: true };
        break;
      case 'excluded':
        if (!isHost) return; // only the host unticks, for everyone; the others ask
        p[HOST].excluded = strList(m.list, 5000);
        break;
      case 'ask': { // a guest would like a game, or one boss, unticked
        const a = { id: Date.now() + '-' + Math.random(), by: pid, appid: String(m.appid), ...(m.boss && { boss: String(m.boss) }) };
        if (!p[pid] || room.race || !askable(a) || room.asks.some(x => x.appid === a.appid && x.boss === a.boss) || room.asks.filter(x => x.by === pid).length >= 10) return;
        room.asks.push(a);
        break;
      }
      case 'answer': {
        const a = isHost && room.asks.find(x => x.id === m.id);
        if (!a) return;
        room.asks = room.asks.filter(x => x !== a);
        room.answer = { ...a, ok: !!m.ok };
        if (!m.ok) break;
        if (!a.boss) return apply(HOST, { a: 'toggle', id: gameOf(a.appid).appid });
        return setExcluded([gameOf(a.appid).appid + ':' + a.boss], true);
      }
      case 'toggle':
        if (!isHost) return;
        room.selected = room.selected.includes(m.id) ? room.selected.filter(x => x !== m.id) : room.selected.concat(m.id);
        settings.lastSelected = room.selected;
        save();
        break;
      case 'select':
        if (!isHost) return;
        room.selected = m.list;
        settings.lastSelected = room.selected;
        save();
        break;
      case 'start': {
        if (!isHost) return;
        const games = allGames().filter(g => room.selected.includes(g.appid));
        const ids = Object.keys(p).filter(id => p[id].online);
        if (!m.go) { // every PC first says what it lacks (runCheck); the race starts by itself once nobody lacks anything
          const id = Date.now(); // never the same twice: a new room counting from 1 again was taken for a check already answered
          room.check = { id, by: {} };
          setTimeout(() => { // no answer: an older BOSSFALL, or a lost connection
            if (room?.check?.id !== id) return;
            for (const x of Object.keys(room.players)) if (room.players[x].online) room.check.by[x] ??= [{ appid: '', name: tr('pas de réponse', 'no answer'), what: tr('met BOSSFALL à jour', 'update BOSSFALL') }];
            sync();
          }, 20000);
          break;
        }
        const lacks = room.check?.by || {};
        room.check = null;
        const hostEx = p[HOST]?.excluded || []; // what the host unchecked is off for everyone
        const ex = Object.fromEntries(ids.map(id => [id, [...p[id].excluded, ...hostEx, ...games.filter(g => lacks[id]?.some(x => x.appid === String(g.appid))).flatMap(g => g.bosses.map(b => g.appid + ':' + b))]]));
        try {
          room.race = Game.createRace(ids, games, Math.random, ex, room.opts);
          room.raceId++;
        } catch (e) {
          const who = ids.find(id => e.message.startsWith(id + ' '));
          return toast(errTr(who ? e.message.replace(who, nameOf(who)) : e.message), 5000);
        }
        break;
      }
      case 'ready': // this player's answer to the check
        if (!p[pid] || !room.check || m.id !== room.check.id) return;
        room.check.by[pid] = (Array.isArray(m.missing) ? m.missing : []).slice(0, 200).map(x => ({ appid: String(x?.appid), name: String(x?.name).slice(0, 80), what: String(x?.what).slice(0, 200) }));
        if (Object.keys(p).every(id => !p[id].online || room.check.by[id]?.length === 0)) return apply(HOST, { a: 'start', go: true });
        break;
      case 'checkoff':
        if (!isHost) return;
        room.check = null;
        break;
      case 'win':
        if (room.race) room.race = Game.succeed(room.race, pid);
        break;
      case 'lose':
        if (room.race) room.race = Game.fail(room.race, pid);
        break;
      case 'reroll':
        if (room.race) room.race = Game.reroll(room.race, pid, m.i, Math.random, !!m.other);
        break;
      case 'lobby':
        if (!isHost) return;
        room.race = null;
        break;
      case 'opts': {
        if (!isHost) return;
        const o = m.opts || {};
        room.opts = { slots: Math.min(10, Math.max(1, Math.round(o.slots) || 5)), hardOnly: !!o.hardOnly, sameGames: o.sameGames !== false };
        settings.roomOpts = room.opts;
        save();
        break;
      }
      default:
        return;
    }
    sync();
  }

  // Still ticked, so it can be asked for.
  const askable = a => { const g = gameOf(a.appid); return !!g && room.selected.includes(g.appid) && (!a.boss || (g.bosses.includes(a.boss) && !room.players[HOST].excluded.includes(g.appid + ':' + a.boss))); };

  function sync() {
    if (role === 'host') room.asks = room.race ? [] : room.asks.filter(askable); // the host unticked it by hand meanwhile
    if (role === 'host') Net.send({ t: 'room', room });
    render();
  }

  const act = m => (role === 'host' ? apply(HOST, m) : Net.send({ t: 'act', ...m }));

  /* ---------- lobby ---------- */
  // Everybody sees what is asked for; only the host can answer.
  let asked = []; // asks on screen
  function renderAsks() {
    const box = $('#asks'), asks = room?.asks || [], what = a => a.boss ? `${a.boss} (${gameOf(a.appid)?.name})` : gameOf(a.appid)?.name;
    const r = room?.answer;
    if (r && asked.includes(r.id) && !asks.some(a => a.id === r.id)) toast(r.ok ? tr(`${what(r)} : décoché par l'hôte.`, `${what(r)}: unticked by the host.`) : tr(`${what(r)} : l'hôte a refusé, ça reste coché.`, `${what(r)}: the host said no, it stays ticked.`), 5000);
    if (asks.some(a => !asked.includes(a.id))) Sfx.ok();
    asked = asks.map(a => a.id);
    box.hidden = !asks.length;
    const html = asks.map(a => `<div class="ask"><p>${tr(`<b>${esc(nameOf(a.by))}</b> propose de décocher <b>${esc(what(a))}</b>`, `<b>${esc(nameOf(a.by))}</b> suggests unticking <b>${esc(what(a))}</b>`)}</p>
      <div class="row">${role === 'host' ? `<button class="mini" data-act="askyes" data-ask="${esc(a.id)}">${tr('Décocher', 'Untick')}</button><button class="g mini" data-act="askno" data-ask="${esc(a.id)}">${tr('Refuser', 'Refuse')}</button>` : `<span class="dim">${tr('En attente de l\'hôte', 'Waiting for the host')}</span>`}</div></div>`).join('');
    if (box._html !== html) box.innerHTML = box._html = html;
  }

  function render() {
    if (!room) return;
    showUpdate();
    renderAsks();
    if (room.check && room.check.id !== checked) { checked = room.check.id; runCheck(); }
    if (room.race) { if ($('#check')) closeModal(); return renderRace(); }
    built = null;
    renderLobby();
    renderCheck();
  }

  // Before the race: does every player have what the picked games need?
  let checked = 0; // last check answered
  async function runCheck() {
    const id = room.check.id;
    const wanted = allGames().filter(g => room.selected.includes(g.appid) && !settings.urls?.[g.appid] && !g.play && !g.links && (!settings.paths?.[g.appid] || g.ready)).map(g => ({ appid: String(g.appid), name: g.name }));
    const missing = await api.setupCheck(wanted).catch(e => [{ appid: '', name: 'BOSSFALL', what: e.message }]);
    act({ a: 'ready', id, missing });
  }
  function renderCheck() {
    const c = room.check, m = $('#modal');
    if (!c) { if ($('#check')) closeModal(); return; }
    if (!m.hidden && !$('#check')) return; // another window is open over it (setup): back here once it is closed
    const on = Object.keys(room.players).filter(id => room.players[id].online), all = on.every(id => c.by[id]), mine = c.by[myId]?.length;
    modal(`<div id="check"><h2>${tr('Tout le monde est prêt ?', 'Is everyone ready?')}</h2>
      ${on.map(id => { const l = c.by[id]; return `<div class="boss"><span class="${l ? (l.length ? 'ko' : 'ok') : 'dim'}">${l ? (l.length ? '✗' : '✓') : '…'}</span><b>${esc(room.players[id].name)}</b>
        <span class="dim" style="flex:1">${l ? (l.length ? l.map(x => esc(`${x.name} : ${x.what}`)).join('<br>') : tr('tout est installé', 'everything is installed')) : tr('vérification…', 'checking…')}</span></div>`; }).join('')}
      ${all ? `<p class="dim">${tr('La course démarre toute seule dès que tout est installé partout.', 'The race starts on its own once everything is installed everywhere.')}</p>` : ''}
      <div class="row">${mine ? `<button class="g" data-act="setup">${tr('Installer', 'Install')}</button><button class="g" data-act="recheck">${tr('Revérifier', 'Check again')}</button>` : ''}<span class="spacer"></span>
      ${role === 'host' ? `<button class="g" data-act="checkoff">${tr('Annuler', 'Cancel')}</button>${all ? `<button data-act="startgo">${tr('Lancer sans les jeux manquants', 'Start without the missing games')}</button>` : ''}` : ''}</div></div>`);
  }

  function renderLobby() {
    const host = role === 'host';
    if (!$('#lobby')) {
      $('#app').innerHTML = `<div id="lobby">
        <div class="top bar"><h2>${tr('Salon', 'Room')}</h2><span class="code">${esc(room.code)}</span><button class="g" data-act="copycode">${tr('Copier', 'Copy')}</button><span class="spacer"></span><div class="who" id="who"></div>
          <button class="g" data-act="opts">${tr('Réglages', 'Settings')}</button><button class="g" data-act="quit">${tr('Quitter', 'Leave')}</button></div>
        <div class="tools">
          <input id="search" placeholder="${tr('Chercher un jeu', 'Search a game')}" value="${esc(filter)}">
          ${host ? `<button class="g" data-act="steam">${tr('Jeux communs Steam', 'Shared Steam games')}</button><button class="g" data-act="favs">${tr('Favoris', 'Favourites')}</button><button class="g" data-act="custom">${tr('+ Jeu perso', '+ Custom game')}</button><button class="g" data-act="none">${tr('Tout décocher', 'Untick all')}</button>` : ''}
        </div>
        <div class="opts" id="opts">${host ? `
          <label class="opt">${tr('Boss à faire', 'Bosses to beat')} <input id="o-slots" type="number" min="1" max="10" value="${room.opts.slots}"></label>
          <label class="opt"><input id="o-hard" type="checkbox" ${room.opts.hardOnly ? 'checked' : ''}> ${tr('Boss difficiles uniquement', 'Hard bosses only')}</label>
          <label class="opt"><input id="o-same" type="checkbox" ${room.opts.sameGames ? 'checked' : ''}> ${tr('Mêmes jeux pour tous', 'Same games for everyone')}</label>` : ''}</div>
        <div class="grid" id="grid"></div>
        <div class="foot" id="foot"></div>
      </div>`;
    }
    const p = room.players, o = room.opts;
    if (!host) $('#opts').innerHTML = `<span class="opt">${o.slots} ${tr('boss à faire', o.slots > 1 ? 'bosses to beat' : 'boss to beat')}</span>${o.hardOnly ? `<span class="opt">${tr('Boss difficiles uniquement', 'Hard bosses only')}</span>` : ''}<span class="opt">${o.sameGames ? tr('Mêmes jeux pour tous', 'Same games for everyone') : tr('Jeux différents par joueur', 'Different games per player')}</span>`;
    $('#who').innerHTML = Object.keys(p).map(id =>
      `<span class="chip ${p[id].online ? 'on' : ''}"><i></i>${esc(p[id].name)}${id === myId ? tr(' (toi)', ' (you)') : ''}</span>`).join('');

    const mine = new Set([...(p[myId]?.excluded || []), ...(p[HOST]?.excluded || [])]);
    const q = filter.toLowerCase();
    // stable order (favourites first, then A-Z): tiles must not jump when clicked
    const games = allGames().filter(g => !q || g.name.toLowerCase().includes(q))
      .sort((a, b) => !!b.fav - !!a.fav || a.name.localeCompare(b.name));
    const html = games.map(g => {
      const ex = g.bosses.filter(b => mine.has(g.appid + ':' + b)).length;
      return `<div class="tile ${room.selected.includes(g.appid) ? 'sel' : ''}" data-act="${host ? 'toggle' : 'bosses'}" tabindex="0" data-id="${esc(g.appid)}">
        <img src="${art(g)}" alt="" decoding="async">
        <span class="ex" title="${ex ? esc(`${ex} ${tr(ex > 1 ? 'boss exclus' : 'boss exclu', ex > 1 ? 'bosses excluded' : 'boss excluded')}`) : ''}">${g.bosses.length - ex}${ex ? '/' + g.bosses.length : ''} ${tr('boss', 'bosses')}</span>
        <span class="n">${esc(g.name)}</span>
        <button class="b" data-act="bosses" data-id="${esc(g.appid)}">${tr('Boss', 'Bosses')}</button>
      </div>`;
    });
    // Rebuild only the tiles that changed: re-creating all 70+ images on every click made the lobby sluggish.
    const grid = $('#grid'), ids = games.map(g => g.appid).join();
    if (grid.dataset.ids !== ids) { grid.innerHTML = html.join(''); grid.dataset.ids = ids; grid.last = html; }
    else html.forEach((h, i) => { if (h !== grid.last[i]) { grid.children[i].outerHTML = h; grid.last[i] = h; } });

    // Download boss pictures of the ticked games now, so the race shows them instantly.
    room.selected.forEach(id => { const g = gameOf(id); g?.bosses.forEach(b => warm(imgFor(g, b))); });

    const n = room.selected.length, np = Object.values(p).filter(x => x.online).length;
    const nb = room.selected.reduce((t, id) => t + (gameOf(id)?.bosses.filter(b => !mine.has(id + ':' + b)).length || 0), 0);
    $('#foot').innerHTML = `<span><b>${n}</b> <span class="dim">${tr(`jeu${n > 1 ? 'x' : ''} choisi${n > 1 ? 's' : ''} · ${nb} boss possible${nb > 1 ? 's' : ''} · ${plural(np, 'joueur')}`, `game${n > 1 ? 's' : ''} picked · ${nb} possible boss${nb > 1 ? 'es' : ''} · ${plural(np, 'player')}`)}</span></span><span class="spacer"></span>
      ${host ? `<button data-act="start" ${n ? '' : 'disabled'}>${tr('Lancer la course', 'Start the race')}</button>` : ''}`;
  }

  async function steamImport() {
    if (!settings.steamKey) { toast(tr('Ajoute ta clé Steam API dans Réglages.', 'Add your Steam API key in Settings.')); return opts(); }
    const withId = Object.values(room.players).filter(x => x.online && x.steamId);
    if (!withId.length) return toast(tr('Personne n\'a renseigné de SteamID.', 'Nobody entered a SteamID.'));
    toast(tr('Recherche des jeux communs…', 'Looking for shared games…'), 10000);
    const r = await api.steamCommon(withId.map(x => x.steamId));
    if (!r.ok) return toast(r.error, 6000);
    const list = allGames().filter(g => r.appids.includes(Number(g.appid))).map(g => g.appid);
    const missing = Object.values(room.players).filter(x => x.online && !x.steamId).map(x => x.name);
    toast(tr(`${list.length} jeu${list.length > 1 ? 'x' : ''} en commun entre ${plural(withId.length, 'joueur')}${missing.length ? ` (sans SteamID : ${missing.join(', ')})` : ''}.`,
      `${plural(list.length, 'game')} shared by ${plural(withId.length, 'player')}${missing.length ? ` (no SteamID: ${missing.join(', ')})` : ''}.`), 6000);
    act({ a: 'select', list });
  }

  /* ---------- modals ---------- */
  const modal = (html, cls = '') => { const m = $('#modal'); m.innerHTML = `<div class="box ${cls}">${html}</div>`; m.hidden = false; m.querySelector('input,button')?.focus(); };
  const closeModal = () => { $('#modal').hidden = true; $('#modal').innerHTML = ''; };

  function opts() {
    modal(`<h2>${tr('Réglages', 'Settings')}</h2>
      <label for="key">${tr('Clé Steam Web API (gratuite)', 'Steam Web API key (free)')} — <a href="https://steamcommunity.com/dev/apikey" target="_blank">${tr('obtenir une clé', 'get a key')}</a></label>
      <input id="key" type="password" value="${esc(settings.steamKey)}" autocomplete="off">
      <p class="dim">${tr('Seul celui qui crée le salon en a besoin. Les profils Steam doivent avoir « Détails des jeux » en Public.', 'Only the room creator needs one. Steam profiles must have “Game details” set to Public.')}</p>
      <label for="vol">${tr('Volume du son', 'Sound volume')}</label>
      <input id="vol" type="range" min="0" max="1" step="0.05" value="${settings.volume ?? 1}">
      <label class="opt"><input id="noach" type="checkbox" ${settings.noAchievements === false ? '' : 'checked'}> ${tr('Ne pas débloquer de succès Steam pendant les combats', 'Do not unlock Steam achievements during fights')}</label>
      <p class="dim">${tr('Pour les jeux que BOSSFALL lance devant le boss. Isaac : pas pris en charge.', 'For the games BOSSFALL starts in front of the boss. Isaac: not supported.')}</p>
      <p class="dim">${tr('Les règles de la partie (nombre de boss, boss difficiles…) se règlent dans le salon.', 'Game rules (number of bosses, hard bosses…) are set in the room.')}</p>
      <div class="row"><span class="spacer"></span><button class="g" data-act="close">${tr('Annuler', 'Cancel')}</button><button data-act="saveopts">${tr('Enregistrer', 'Save')}</button></div>`);
  }

  // "Installer": everything the mod-driven games need on this PC (mods copied automatically,
  // tModLoader through Steam, REPENTOGON from its site).
  async function setupModal(note = '') {
    const games = await api.setupStatus();
    const line = it => `<div class="boss"><span class="${it.ok ? 'ok' : 'ko'}">${it.ok ? '✓' : '✗'}</span><span style="flex:1">${esc(it.label)}</span>
      ${it.ok ? '' : it.steam ? `<button class="g mini" data-act="setsteam" data-id="${esc(it.steam)}">${tr('Installer via Steam', 'Install via Steam')}</button>`
        : it.url ? `<button class="g mini" data-act="seturl" data-url="${esc(it.url)}">${tr('Ouvrir le site', 'Open the website')}</button>` : ''}</div>`;
    modal(`<h2>${tr('Installation', 'Setup')}</h2>
      <p class="dim">${tr('Ce qu\'il faut pour arriver directement devant le boss. Les jeux eux-mêmes s\'installent depuis Steam.', 'What you need to start right in front of the boss. The games themselves install from Steam.')}</p>
      ${games.map(g => `<h3 class="sub">${esc(g.name)}</h3>${g.items.map(line).join('')}`).join('')}
      ${note ? `<p>${esc(note)}</p>` : ''}
      <div class="row"><span class="spacer"></span><button class="g" data-act="close">${tr('Fermer', 'Close')}</button><button data-act="setupgo">${tr('Tout installer', 'Install all')}</button></div>`);
  }

  function bossesModal(id) {
    const g = gameOf(id);
    if (!g) return;
    const ex = new Set(settings.excluded), path = settings.paths?.[g.appid], sv = settings.saves?.[g.appid] || {}, gid = esc(g.appid);
    const guest = role === 'guest', off = new Set(room?.players?.[HOST]?.excluded || []), on = room?.selected.includes(g.appid); // a guest only sees what the host ticked, and can ask
    modal(`<h2>${esc(g.name)}</h2><p class="dim">${guest ? tr('Seul l\'hôte peut décocher. Tu peux lui proposer : tout le salon verra ta proposition.', 'Only the host can untick. You can suggest it: the whole room will see it.') : tr('Les boss décochés ne sortiront pour personne dans le salon.', 'Unticked bosses are not drawn for anyone in the room.')}</p>
      <div class="row" style="margin:8px 0">${guest ? (on ? `<button class="g" data-act="ask" data-id="${gid}">${tr('Proposer de décocher ce jeu', 'Suggest unticking this game')}</button>` : `<span class="dim">${tr('Ce jeu n\'est pas coché.', 'This game is not ticked.')}</span>`) : `<button class="g" data-act="exall" data-id="${gid}">${tr('Tout cocher', 'Tick all')}</button><button class="g" data-act="exnone" data-id="${gid}">${tr('Tout décocher', 'Untick all')}</button>`}</div>
      ${g.bosses.map(b => { const k = g.appid + ':' + b, gone = guest && off.has(k); return `<div class="boss${gone ? ' off' : ''}"><label><input type="checkbox" data-ex="${esc(k)}" ${(guest ? off : ex).has(k) ? '' : 'checked'} ${guest ? 'disabled' : ''}><img class="bthumb" data-k="${esc(k)}" src="${esc(imgFor(g, b))}" alt=""> ${esc(b)}${gone ? ` <small class="dim">${tr('(retiré par l\'hôte)', '(removed by the host)')}</small>` : ''}</label>${guest && on && !gone ? `<button class="g mini" data-act="ask" data-id="${gid}" data-boss="${esc(b)}">${tr('Proposer de décocher', 'Suggest unticking')}</button>` : ''}
        <span class="spacer"></span><select class="tier t-${tierOf(g, b)}" data-tier="${esc(g.appid + ':' + b)}" aria-label="${tr('Difficulté de', 'Difficulty of')} ${esc(b)}">${[['normal', 'Normal'], ['hard', tr('Difficile', 'Hard')], ['impossible', 'Impossible']].map(([v, l]) => `<option value="${v}" ${tierOf(g, b) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>${sv.dir ? `<button class="g mini ${sv.bosses?.[b] ? 'set' : ''}" data-act="picksave" data-id="${gid}" data-boss="${esc(b)}" title="${esc(sv.bosses?.[b] || '')}">${sv.bosses?.[b] ? tr('Sauvegarde ✓', 'Save ✓') : tr('Sauvegarde…', 'Save…')}</button>` : ''}</div>`; }).join('')}
      <h3 class="sub">${tr('Lancer ce jeu', 'Launching this game')}</h3>
      <label for="gurl">${tr('Lien navigateur (le jeu s\'ouvre sur ce site)', 'Browser link (the game opens on this website)')}</label>
      <input id="gurl" data-id="${gid}" placeholder="https://..." value="${esc(settings.urls?.[g.appid] || '')}">
      <label>${tr('Ou un programme sur ce PC (ex. Recomp Launcher)', 'Or a program on this PC (e.g. Recomp Launcher)')}</label>
      <div class="row"><span class="dim path">${path ? esc(path) : tr('Aucun : Steam par défaut', 'None: Steam by default')}</span><span class="spacer"></span>
        <button class="g" data-act="pickexe" data-id="${gid}">${tr('Choisir…', 'Browse…')}</button>${path ? `<button class="g" data-act="rmexe" data-id="${gid}">${tr('Retirer', 'Remove')}</button>` : ''}</div>
      <h3 class="sub">${tr('Démarrer devant le boss', 'Start in front of the boss')}</h3>
      <p class="dim">${tr('Choisis le dossier de sauvegarde du jeu, puis une sauvegarde faite juste devant chaque boss. Au lancement, BOSSFALL copie tes sauvegardes actuelles de côté (les 5 dernières sont gardées) et installe celle du boss. Ferme le jeu avant de cliquer sur Jouer.', 'Pick the game\'s save folder, then a save made right in front of each boss. On launch, BOSSFALL sets your current saves aside (the last 5 are kept) and puts the boss save in place. Close the game before clicking Play.')}</p>
      <div class="row"><span class="dim path">${sv.dir ? esc(sv.dir) : tr('Aucun dossier', 'No folder')}</span><span class="spacer"></span>
        <button class="g" data-act="pickdir" data-id="${gid}">${tr('Dossier…', 'Folder…')}</button>${sv.dir ? `<button class="g" data-act="rmdir" data-id="${gid}">${tr('Retirer', 'Remove')}</button>` : ''}</div>
      <div class="row" style="margin-top:14px"><span class="spacer"></span><button data-act="close">OK</button></div>`);
  }

  function setExcluded(keys, excluded) {
    const s = new Set(settings.excluded);
    keys.forEach(k => (excluded ? s.add(k) : s.delete(k)));
    settings.excluded = [...s];
    save();
    act({ a: 'excluded', list: settings.excluded });
  }

  function customModal() {
    modal(`<h2>${tr('Jeu perso', 'Custom game')}</h2>
      <label for="cname">${tr('Nom du jeu', 'Game name')}</label><input id="cname" maxlength="60">
      <label for="cboss">${tr('Boss (un par ligne)', 'Bosses (one per line)')}</label><textarea id="cboss"></textarea>
      <label for="cimg">${tr('Images des boss (facultatif : un lien https par ligne, dans le même ordre que les boss)', 'Boss pictures (optional: one https link per line, in the same order as the bosses)')}</label><textarea id="cimg" placeholder="https://..."></textarea>
      <label for="capp">${tr('AppID Steam (facultatif, pour le lancer)', 'Steam AppID (optional, to launch it)')}</label><input id="capp" inputmode="numeric">
      <label for="cplay">${tr('Lien direct https (facultatif, remplace Steam)', 'Direct https link (optional, replaces Steam)')}</label><input id="cplay" placeholder="https://...">
      <div class="row" style="margin-top:14px"><span class="spacer"></span><button class="g" data-act="close">${tr('Annuler', 'Cancel')}</button><button data-act="savecustom">${tr('Ajouter', 'Add')}</button></div>`);
  }

  function saveCustom() {
    const name = $('#cname').value.trim();
    const bosses = [...new Set($('#cboss').value.split('\n').map(s => s.trim()).filter(Boolean))];
    const app = $('#capp').value.trim(), play = $('#cplay').value.trim();
    if (!name || !bosses.length) return toast(tr('Il faut un nom et au moins un boss.', 'A name and at least one boss are needed.'));
    if (app && !isSteam(app)) return toast(tr('L\'AppID Steam est un nombre.', 'The Steam AppID is a number.'));
    if (play && !/^https:\/\//.test(play)) return toast(tr('Le lien doit commencer par https://', 'The link must start with https://'));
    const g = { appid: app ? Number(app) : 'c' + Date.now(), name, wiki: '', bosses, custom: true };
    if (play) g.play = play;
    const pics = $('#cimg').value.split('\n').map(s => s.trim());
    if (pics.some(u => u && !/^https:\/\//.test(u))) return toast(tr('Les liens d\'image doivent commencer par https://', 'Picture links must start with https://'));
    bosses.forEach((b, i) => { if (pics[i]) (g.img ||= {})[b] = pics[i]; });
    if (allGames().some(x => String(x.appid) === String(g.appid))) return toast(tr('Ce jeu est déjà dans la liste.', 'This game is already in the list.'));
    settings.custom = (settings.custom || []).concat(g);
    save();
    room.custom = settings.custom;
    room.selected = room.selected.concat(g.appid);
    closeModal();
    sync();
  }

  /* ---------- boss images ---------- */
  const imgs = {}, pending = new Set(), warmed = new Map();
  // Keep a reference so the browser really downloads and keeps the picture.
  const warm = src => { if (src && src !== BLANK && !warmed.has(src)) { const i = new Image(); i.src = src; warmed.set(src, i); } };
  function imgFor(g, boss) {
    const k = g.appid + ':' + boss;
    if (/^https:\/\//.test(g.img?.[boss] || '')) return g.img[boss]; // picture given as a link (custom game, or picked by hand)
    if (g.img?.[boss] === '-') return art(g); // no right picture exists: the game's own picture beats a wrong one
    if (imgs[k]) return imgs[k];
    if (g.wiki && !(k in imgs) && !pending.has(k)) {
      pending.add(k);
      api.bossImage(g.wiki, boss, g.img?.[boss]).then(u => {
        pending.delete(k);
        imgs[k] = u;
        if (!u) return;
        warm(u);
        document.querySelectorAll('.card, .bthumb').forEach(c => { if (c.dataset.k === k && !c._roll) (c.tagName === 'IMG' ? c : c.querySelector('img')).src = u; });
      });
    }
    return art(g);
  }

  /* ---------- race ---------- */
  let built = null, shown = {};
  const isImpossible = (g, boss) => !!g.impossible?.includes(boss);
  const isHard = (g, boss) => !isImpossible(g, boss) && !!g.hard?.includes(boss);

  // IMPOSSIBLE boss: full-screen summon (black screen, rays, title slam), opened when the first
  // impossible boss is revealed by its reel. Impossible bosses revealed while it is open join the
  // same summon, side by side. Click to close.
  let summoning = null; // { el, row, t }
  function summon(g, boss) {
    const item = first => `<div class="sc-item"><div class="sc-card" style="animation-delay:${first ? 1.3 : 0.05}s"><img alt="" src="${esc(imgFor(g, boss))}"></div>
      <div class="sc-name" style="animation-delay:${first ? 2.1 : 0.7}s"><small>${esc(g.name)}</small>${esc(boss)}</div></div>`;
    if (summoning) {
      summoning.row.insertAdjacentHTML('beforeend', item(false));
      summoning.el.classList.remove('hit');
      void summoning.el.offsetWidth;
      summoning.el.classList.add('hit'); // quake again
      Sfx.impact();
      summoning.fx.burst(summoning.row.lastElementChild.querySelector('.sc-card'));
      clearTimeout(summoning.t);
      summoning.t = setTimeout(endSummon, 3400);
      return;
    }
    const el = document.createElement('div');
    el.className = 'summon';
    el.innerHTML = `<div class="rays"></div>
      <div class="sc-title">${[...'IMPOSSIBLE'].map((c, i) => `<span style="animation-delay:${(1.32 + i * 0.05).toFixed(2)}s">${c}</span>`).join('')}</div>
      <div class="sc-row">${item(true)}</div>`;
    document.body.appendChild(el);
    Sfx.impossible();
    summoning = { el, row: el.querySelector('.sc-row'), fx: SummonFX.start(el), t: setTimeout(endSummon, 5600) };
    el.addEventListener('click', endSummon);
  }
  function endSummon() {
    if (!summoning) return;
    const { el, t, fx } = summoning;
    summoning = null;
    clearTimeout(t);
    setTimeout(fx.stop, 600);
    el.classList.add('out');
    setTimeout(() => el.remove(), 600);
  }

  function setCard(card, g, boss, final) {
    card.querySelector('small').textContent = g.name;
    card.querySelector('h3').textContent = boss;
    card.querySelector('img').src = imgFor(g, boss);
    if (final) {
      card.dataset.k = g.appid + ':' + boss;
      card.classList.toggle('hard', isHard(g, boss));
      card.classList.toggle('impossible', isImpossible(g, boss));
    }
  }

  // Casino reel: a vertical strip of boss tiles scrolls inside the card and lands on the real boss
  // with a small overshoot. Only pictures already loaded go on the strip, so it never shows holes.
  function roll(card, cands, delay, sound, g, boss) {
    const token = {};
    card._roll = token;
    card.querySelector('.reel')?.remove();
    if (reduce || !cands.length) { card._roll = null; return setCard(card, g, boss, true); }
    card.classList.remove('hard', 'impossible', 'lock');
    const h = card.clientHeight || 300;
    const ready = cands.filter(([cg, cb]) => imgs[cg.appid + ':' + cb]);
    const src = ready.length >= 4 ? ready : cands;
    const n = 16 + Math.round(delay / 70);
    const pick = () => src[Math.floor(Math.random() * src.length)];
    const tiles = Array.from({ length: n }, pick).concat([[g, boss], pick()]); // last one covers the overshoot
    const reel = document.createElement('div');
    reel.className = 'reel';
    reel.style.setProperty('--h', h + 'px');
    reel.innerHTML = tiles.map(([tg, tb]) => `<div class="rt"><img alt="" src="${esc(imgFor(tg, tb))}"><div class="t"><small>${esc(tg.name)}</small><h3>${esc(tb)}</h3></div></div>`).join('');
    card.appendChild(reel);
    card.classList.add('rolling');
    const dur = 1000 + delay;
    reel.getBoundingClientRect();
    reel.style.transition = `transform ${dur}ms cubic-bezier(.12,.68,.22,1.06)`;
    reel.style.transform = `translateY(${-n * h}px)`;

    let last = 0;
    const frame = () => {
      if (card._roll !== token) return;
      const y = new DOMMatrix(getComputedStyle(reel).transform).m42;
      const i = Math.floor(-y / h);
      if (i !== last) { last = i; if (sound && !summoning) Sfx.tick(); }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);

    setTimeout(() => {
      if (card._roll !== token) return;
      card._roll = null;
      setCard(card, g, boss, true);
      reel.remove();
      card.classList.remove('rolling', 'shake');
      void card.offsetWidth;
      card.classList.add('lock');
      if (sound && isImpossible(g, boss) && !reduce) summon(g, boss);
      else if (sound && !summoning) (isHard(g, boss) ? Sfx.hard() : Sfx.stop());
    }, dur + 40);
  }

  const cardsHtml = (mine, n) => Array.from({ length: n }, (_, i) => i).map(i => `${i ? '<span class="arrow">›</span>' : ''}<div class="slot"><div class="aura"><i></i></div><div class="card" data-i="${i}" ${mine ? 'data-act="cardplay"' : ''}><img alt=""><div class="t"><small></small><h3></h3></div></div></div>`).join('');

  function renderRace() {
    const r = room.race;
    const inRace = myId in r.players;
    const others = Object.keys(r.players).filter(id => id !== myId);
    if (built !== room.raceId || !$('#race')) {
      built = room.raceId;
      shown = {};
      closeModal();
      $('#app').innerHTML = `<div id="race"><div class="top"><h2>BOSSFALL</h2><span class="code">${esc(room.code)}</span><span class="spacer"></span><button class="g" data-act="quit">${tr('Quitter', 'Leave')}</button></div>
        ${inRace ? `<section class="player" id="me" data-pid="${esc(myId)}"><div class="head"><b>${esc(nameOf(myId))}</b><span class="sc"></span><div class="prog"></div></div>
          <div class="cards" style="--n:${r.n || 5}">${cardsHtml(true, r.n || 5)}</div>
          <div class="btns"><button data-act="play">${tr('Jouer', 'Play')}</button><button class="g" data-act="win">${tr('Réussi', 'Beaten')}</button><button class="g" data-act="lose">${tr('Raté', 'Failed')}</button></div></section>`
          : `<p class="dim" style="text-align:center">${tr('Course en cours : tu regardes.', 'Race in progress: you are watching.')}</p>`}
        <div class="others">${others.map(pid => `<section class="player him" data-pid="${esc(pid)}"><div class="head"><b>${esc(nameOf(pid))}</b><span class="sc"></span><div class="prog"></div></div><div class="cards" style="--n:${r.n || 5}">${cardsHtml(false, r.n || 5)}</div></section>`).join('')}</div>
      </div>`;
      // warm boss pictures of the 5 drawn games so the roll shows real faces
      new Set(r.games.map(x => String(x.appid))).forEach(id => { const g = gameOf(id); g?.bosses.forEach(b => warm(imgFor(g, b))); });
    }

    // shared games, or (own games per player) every game anyone drew
    const raceIds = r.games.length ? r.games.map(x => x.appid) : Object.values(r.players).flatMap(p => p.slots.map(b => b.appid));
    const raceGames = [...new Set(raceIds.map(String))].map(gameOf).filter(Boolean);
    const everyone = raceGames.flatMap(g => g.bosses.map(b => [g, b]));
    for (const pid of Object.keys(r.players)) {
      const pl = r.players[pid];
      const sec = [...document.querySelectorAll('section[data-pid]')].find(s => s.dataset.pid === pid);
      if (!sec) continue;
      const off = room.players[pid] && !room.players[pid].online;
      sec.querySelector('.sc').textContent = `${pl.index}/${r.n || 5}${pl.fails ? ` · ${plural(pl.fails, tr('raté', 'fail'))}` : ''}${off ? tr(' · déconnecté', ' · offline') : ''}`;
      sec.querySelector('.prog').innerHTML = Array.from({ length: r.n || 5 }, (_, i) => `<i class="${i < pl.index ? 'ok' : i === pl.index && !r.winner ? 'now' : ''}"></i>`).join('');
      const first = !shown[pid], mine = pid === myId;
      // a failed boss restarts the run: the fail counter went up, every reel spins again
      const restart = !first && pl.fails !== shown[pid].fails;
      if (restart && mine) Sfx.fail();
      sec.querySelectorAll('.card').forEach((card, i) => {
        const b = pl.slots[i], g = gameOf(b.appid) || { appid: b.appid, name: b.game, bosses: [b.name] }, k = b.appid + ':' + b.name;
        card.classList.toggle('done', i < pl.index);
        card.classList.toggle('cur', i === pl.index && !r.winner);
        if (!first && !restart && shown[pid][i] === k) return;
        if (first) return roll(card, everyone, i * 380, mine, g, b.name); // reels stop left to right
        card.classList.add('shake');
        setTimeout(() => roll(card, everyone, restart ? i * 380 : 0, mine, g, b.name), 400);
      });
      shown[pid] = pl.slots.map(b => b.appid + ':' + b.name);
      shown[pid].fails = pl.fails;
    }

    const my = r.players[myId];
    const over = !!r.winner || !my || my.index >= (r.n || 5);
    document.querySelectorAll('#me .btns button').forEach(b => (b.disabled = over));

    if (r.winner && !$('.win')) {
      const won = r.winner === myId;
      setTimeout(() => {
        if (!room?.race?.winner || $('.win')) return;
        if (won) Sfx.win();
        $('#app').insertAdjacentHTML('beforeend', `<div class="win"><div><h1>${won ? tr('Victoire', 'Victory') : esc(nameOf(r.winner))}</h1>
          <p>${won ? tr(`Tu as tombé tes ${r.n || 5} boss en premier.`, `You beat your ${r.n || 5} bosses first.`) : tr(`a tombé ses ${r.n || 5} boss en premier.`, `beat their ${r.n || 5} bosses first.`)}</p>
          ${role === 'host' ? `<button data-act="lobby">${tr('Nouvelle partie', 'New game')}</button>` : ''}</div></div>`);
      }, 900);
    }
  }

  // Mod-driven games report the fight: same as clicking "Réussi" / "Raté".
  let watching = null;
  function watchBoss(b) {
    clearInterval(watching);
    watching = setInterval(async () => {
      const p = room?.race?.players[myId], cur = p && p.slots[p.index];
      if (!cur || cur.appid !== b.appid || cur.name !== b.name) return clearInterval(watching);
      const r = await api.bossResult(b.appid, b.name);
      if (!r) return;
      clearInterval(watching);
      if (r === 'won') { Sfx.ok(); act({ a: 'win' }); toast(tr(`${b.name} vaincu : validé automatiquement.`, `${b.name} beaten: validated automatically.`), 5000); }
      else { act({ a: 'lose' }); toast(tr(`Perdu contre ${b.name} : raté, tout recommence.`, `Lost to ${b.name}: failed, everything restarts.`), 5000); }
    }, 2000);
  }

  let loadoutPick = null; // resolves the open choice (weapon class, then gear)
  const EL = { fire: ['Feu', 'Fire'], water: ['Eau', 'Water'], ice: ['Glace', 'Ice'], thunder: ['Foudre', 'Thunder'], dragon: ['Dragon', 'Dragon'], poison: ['Poison', 'Poison'], paralysis: ['Paralysie', 'Paralysis'], sleep: ['Sommeil', 'Sleep'], blast: ['Explosion', 'Blast'] };
  const gearView = g => `<div class="gear"><figure class="weapon"><img src="${esc(g.weapon.img)}" alt=""><figcaption><b>${esc(g.weapon.name)}</b>
      <span>${tr('Attaque', 'Attack')} ${g.weapon.attack}${g.weapon.affinity ? ` · ${tr('Affinité', 'Affinity')} ${g.weapon.affinity} %` : ''}${g.weapon.ammo ? ` · ${tr('tire des munitions de glace', 'use freeze ammo')}` : g.weapon.el ? ` · ${tr(...EL[g.weapon.el])}` : ''}</span></figcaption></figure>
    ${g.armor.map(p => `<figure><img class="${p.whole ? 'p-' + p.part : ''}" src="${esc(p.img)}" alt=""><figcaption><span>${esc(p.label)}</span>${esc(p.name)}</figcaption></figure>`).join('')}</div>
    <ul class="jewels">${g.jewels.map(j => `<li><img src="${esc(g.jewelImg)}" alt=""><div>${esc(j.name)}<span>${esc(j.skill)}</span></div></li>`).join('')}</ul>`;
  const choose = html => new Promise(res => {
    loadoutPick = res;
    modal(`${html}<div class="row"><span class="spacer"></span><button class="g" data-act="close">${tr('Annuler', 'Cancel')}</button></div>`, 'wide');
  });
  const chooseClass = (boss, classes, hero) => choose(`<h2>${hero ? tr('Choisis ton personnage', 'Pick your Nightfarer') : tr('Choisis ta classe d\'arme', 'Pick your weapon class')}</h2><p class="dim">${hero ? tr(`Contre ${esc(boss)}. Les armes, les talismans et les objets sont ensuite tirés au sort.`, `Against ${esc(boss)}. Weapons, talismans and items are then drawn at random.`) : tr(`Contre ${esc(boss)}. L'arme et le reste du stuff sont ensuite tirés au sort.`, `Against ${esc(boss)}. The weapon and the rest of the gear are then drawn at random.`)}</p>
      <div class="classes">${classes.map((c, i) => `<button class="g" data-act="pickloadout" data-i="${i}"><img src="${esc(c.img)}" alt="">${esc(c.name)}</button>`).join('')}</div>`);
  const chooseLoadout = (boss, choices) => choose(`<h2>${tr('Choisis ton stuff', 'Pick your gear')}</h2><p class="dim">${tr(`Contre ${esc(boss)}.`, `Against ${esc(boss)}.`)}</p>
      ${choices.map((c, i) => `<div class="sub row"><h3>${tr('Stuff', 'Gear')} ${i + 1}</h3><span class="spacer"></span><button class="mini" data-act="pickloadout" data-i="${i}">${tr(`Prendre le stuff ${i + 1}`, `Take gear ${i + 1}`)}</button></div>${gearView(c)}`).join('')}`);

  // Launch order: my own link for this game > boss/game link from the list > my program > Steam.
  async function launchCurrent() {
    const p = room?.race?.players[myId];
    if (!p || p.index >= (room.race.n || 5)) return;
    const b = p.slots[p.index], g = gameOf(b.appid);
    const attempt = JSON.stringify([p.fails, p.index, p.slots.map(s => s.name)]); // closed or cancelled and opened again: the same gear
    const pr = await api.prepareBoss(b.appid, b.name, attempt);
    if (!pr.ok) return toast(pr.error + tr(' — jeu non lancé.', ' — game not launched.'), 7000);
    let gear = null;
    if (pr.classes) { // MH World: a weapon class, then 1 of the gear sets drawn; the mod equips it, or it stays on screen to equip by hand
      const cls = await chooseClass(b.name, pr.classes, pr.hero);
      if (cls == null) return;
      if (pr.hero) { // Nightreign: the gear is drawn for that Nightfarer, then the game starts
        const g = await api.pickGear(b.appid, b.name, cls, attempt);
        if (!g.ok) return toast(g.error + tr(' — jeu non lancé.', ' — game not launched.'), 7000);
        Object.assign(pr, g);
      } else {
        const choices = await api.drawGear(b.appid, b.name, cls, attempt);
        const i = await chooseLoadout(b.name, choices);
        if (i == null) return;
        gear = choices[i];
        const g = pr.inGame ? await api.pickGear(b.appid, b.name, i, attempt) : { ok: true };
        if (!g.ok) return toast(g.error + tr(' — jeu non lancé.', ' — game not launched.'), 7000);
      }
    }
    // a mod-driven game may need its own launcher (Terraria -> tModLoader)
    const target = pr.launch || settings.urls?.[b.appid] || g?.links?.[b.name] || g?.play || settings.paths?.[b.appid] || (isSteam(b.appid) ? b.appid : null);
    if (!target) return toast(tr('Aucun lanceur : règle-le via le bouton « Boss » du jeu dans le salon.', 'No launcher: set one with the game\'s “Bosses” button in the room.'), 5000);
    const s = await api.applySave(b.appid, b.name);
    if (!s.ok) return toast(s.error + tr(' — jeu non lancé, rien n\'a été modifié.', ' — game not launched, nothing was changed.'), 7000);
    if (!pr.started) api.launch(target).catch(() => toast(tr('Impossible de lancer le jeu.', 'Could not launch the game.')));
    if ((pr.msg || pr.inGame) && !pr.manual) watchBoss(b);
    if (gear) return modal(`<h2>${pr.inGame ? tr('Ton stuff contre', 'Your gear against') : tr('À équiper contre', 'Equip against')} ${esc(b.name)}</h2>${gearView(gear)}
      ${pr.inGame ? `<p>${tr('Ne touche à rien : le jeu passe l\'écran titre et le village tout seul, puis te met devant le monstre avec ce stuff, le ventre plein et le sac rempli (potions, pièges, bombes, charmes et griffes de force et d\'armure), plus un collier de vitalité.', 'Hands off: the game goes through the title screen and the village on its own, then puts you in front of the monster with this gear, a full meal and a full pouch (potions, traps, bombs, power and armor charms and talons), plus a health charm.')}</p>
      <p class="dim">${tr('Victoire et défaite sont détectées toutes seules. Le jeu reste hors ligne et rien n\'est enregistré : ta sauvegarde reste comme avant.', 'Wins and losses are detected on their own. The game stays offline and nothing is saved: your save stays as it was.')}</p>`
    : `<p class="dim">${tr('Valide le boss à la main une fois battu.', 'Validate the boss by hand once beaten.')}</p>`}
      <div class="row"><span class="spacer"></span><button data-act="close">OK</button></div>`, 'wide');
    toast(pr.msg || (s.used ? tr(`Sauvegarde devant ${b.name} installée. Lancement…`, `Save in front of ${b.name} in place. Launching…`) : tr(`Lancement de ${g?.name || b.game}…`, `Launching ${g?.name || b.game}…`)), pr.msg ? 8000 : 4000);
  }

  /* ---------- events ---------- */
  // Right click on one of my bosses still to beat: another boss of the same game (a fight that bugs), or of another game. Any click closes it.
  document.addEventListener('contextmenu', e => {
    $('#ctx')?.remove();
    const card = e.target.closest('#me .card:not(.done):not(.rolling)');
    if (!card || room?.race?.winner) return;
    e.preventDefault();
    document.body.insertAdjacentHTML('beforeend', `<div id="ctx" style="left:${Math.min(e.clientX, innerWidth - 230)}px;top:${Math.min(e.clientY, innerHeight - 110)}px"><button data-act="reroll" data-i="${card.dataset.i}">${tr('Reroll : même jeu', 'Reroll: same game')}</button><button data-act="reroll" data-other data-i="${card.dataset.i}">${tr('Reroll : autre jeu', 'Reroll: another game')}</button></div>`);
    $('#ctx button').focus();
  });
  document.addEventListener('click', async e => {
    Sfx.unlock();
    const el = e.target.closest('[data-act]');
    $('#ctx')?.remove();
    if (!el) return;
    const id = el.dataset.id, raw = gameOf(id)?.appid ?? id;
    switch (el.dataset.act) {
      case 'create': return create();
      case 'join': return join();
      case 'opts': return opts();
      case 'copycode': return navigator.clipboard.writeText(room.code).then(() => toast(tr('Code copié.', 'Code copied.')), () => toast(tr('Copie impossible.', 'Could not copy.')));
      case 'ask': act({ a: 'ask', appid: id, boss: el.dataset.boss }); el.disabled = true; return toast(tr('Proposition envoyée à l\'hôte.', 'Suggestion sent to the host.'));
      case 'askyes': case 'askno': return act({ a: 'answer', id: el.dataset.ask, ok: el.dataset.act === 'askyes' });
      case 'updlater': updLater = true; return showUpdate();
      case 'setup': return setupModal();
      case 'lang': settings.lang = settings.lang === 'en' ? 'fr' : 'en'; save(); return home();
      case 'setsteam': api.launch(el.dataset.id).catch(() => {}); return toast(tr('Steam va proposer l\'installation. Reviens ici ensuite.', 'Steam will offer to install it. Come back here afterwards.'), 5000);
      case 'seturl': api.launch(el.dataset.url).catch(() => {}); return;
      case 'setupgo': {
        const errors = await api.setupInstall();
        // what can't be copied: open Steam / the site for it
        for (const g of await api.setupStatus()) for (const it of g.items) if (!it.ok && (it.steam || it.url)) api.launch(it.steam || it.url).catch(() => {});
        return setupModal(errors.length ? errors.join(' · ') : tr('Installé. Si Steam ou un site s\'est ouvert, termine l\'installation là-bas puis rouvre cette fenêtre.', 'Installed. If Steam or a website opened, finish the install there, then reopen this window.'));
      }
      case 'pickloadout': { const r = loadoutPick; loadoutPick = null; closeModal(); render(); return r?.(+el.dataset.i); }
      case 'close': loadoutPick?.(null); loadoutPick = null; closeModal(); return render();
      case 'saveopts': settings.steamKey = $('#key').value.trim(); settings.noAchievements = $('#noach').checked; save(); closeModal(); return toast(tr('Réglages enregistrés.', 'Settings saved.'));
      case 'quit': return home();
      case 'toggle': return act({ a: 'toggle', id: raw });
      case 'bosses': e.stopPropagation(); return bossesModal(id);
      case 'exall': case 'exnone': {
        const g = gameOf(id);
        setExcluded(g.bosses.map(b => g.appid + ':' + b), el.dataset.act === 'exnone');
        return bossesModal(id);
      }
      case 'pickexe': {
        const p = await api.pick('exe');
        if (p) { settings.paths = { ...settings.paths, [raw]: p }; await save(); }
        return bossesModal(id);
      }
      case 'rmexe': delete settings.paths[raw]; await save(); return bossesModal(id);
      case 'pickdir': {
        const d = await api.pick('folder');
        if (d) { settings.saves[raw] = { ...settings.saves[raw], dir: d, bosses: settings.saves[raw]?.bosses || {} }; await save(); }
        return bossesModal(id);
      }
      case 'rmdir': delete settings.saves[raw]; await save(); return bossesModal(id);
      case 'picksave': {
        const f = await api.pick('save');
        if (f) { settings.saves[raw].bosses[el.dataset.boss] = f; await save(); }
        return bossesModal(id);
      }
      case 'solo': return create(true);
      case 'steam': return steamImport();
      case 'favs': return act({ a: 'select', list: allGames().filter(g => g.fav).map(g => g.appid) });
      case 'custom': return customModal();
      case 'savecustom': return saveCustom();
      case 'none': return act({ a: 'select', list: [] });
      case 'start': return act({ a: 'start' });
      case 'startgo': return act({ a: 'start', go: true });
      case 'checkoff': return act({ a: 'checkoff' });
      case 'recheck': return runCheck();
      case 'play': return launchCurrent();
      case 'cardplay': if (el.classList.contains('cur')) launchCurrent(); return;
      case 'win': Sfx.ok(); return act({ a: 'win' });
      case 'lose': return act({ a: 'lose' });
      case 'reroll': {
        if (!room?.race?.players[myId]?.slots[+el.dataset.i]) return;
        const other = 'other' in el.dataset;
        if (Game.reroll(room.race, myId, +el.dataset.i, Math.random, other) === room.race) return toast(other ? tr('Pas d\'autre jeu disponible pour cette course.', 'No other game available for this race.') : tr('Pas d\'autre boss disponible dans ce jeu.', 'No other boss available in this game.'));
        return act({ a: 'reroll', i: +el.dataset.i, other });
      }
      case 'lobby': return act({ a: 'lobby' });
    }
  });

  document.addEventListener('change', e => {
    const k = e.target.dataset?.ex;
    if (k) setExcluded([k], !e.target.checked);
    const tk = e.target.dataset?.tier;
    if (tk) {
      settings.tiers[tk] = e.target.value;
      applyTier(tk, e.target.value);
      e.target.className = 'tier t-' + e.target.value;
      if (role === 'host' && room) Net.send({ t: 'room', room }); // guests see the host's tiers
      return save();
    }
    if (/^o-/.test(e.target.id)) {
      return act({ a: 'opts', opts: { slots: +$('#o-slots').value, hardOnly: $('#o-hard').checked, sameGames: $('#o-same').checked } });
    }
    if (e.target.id === 'vol') { settings.volume = +e.target.value; Sfx.setVolume(settings.volume); Sfx.stop(); return save(); }
    if (e.target.id === 'gurl') {
      const v = e.target.value.trim(), gid = gameOf(e.target.dataset.id)?.appid;
      if (v && !/^https:\/\//.test(v)) return toast(tr('Le lien doit commencer par https://', 'The link must start with https://'));
      if (v) settings.urls[gid] = v; else delete settings.urls[gid];
      save();
      toast(tr('Lien enregistré.', 'Link saved.'));
    }
  });

  document.addEventListener('input', e => {
    if (e.target.id === 'search') { filter = e.target.value; renderLobby(); }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') $('#ctx')?.remove();
    if (e.key === 'Escape' && !$('#modal').hidden) { loadoutPick?.(null); loadoutPick = null; closeModal(); return render(); }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.tile[data-act]')) { e.preventDefault(); e.target.click(); }
    if (e.key === 'Enter' && e.target.id === 'code') join();
  });

  // Small pictures are pixel-art sprites (Deltarune, Isaac...): keep their pixels sharp when blown up on a card.
  document.addEventListener('load', e => {
    const img = e.target;
    if (img.tagName === 'IMG' && img.closest('.card') && img.naturalWidth && img.naturalWidth < 256) img.style.imageRendering = 'pixelated';
  }, true);

  // Broken picture (no wiki image) -> fall back to the game's Steam art, then nothing.
  document.addEventListener('error', e => {
    const img = e.target;
    if (img.tagName !== 'IMG') return;
    const appid = img.closest('.card')?.dataset.k?.split(':')[0];
    const s = img.src, local = s.match(/covers\/(\d+)_/);
    if (local && s.includes('_library')) img.src = s.replace('_library_600x900', '_header'); // no portrait art: use the banner
    else if (local) img.src = `https://cdn.cloudflare.steamstatic.com/steam/apps/${local[1]}/header.jpg`;
    else if (appid && isSteam(appid) && !s.includes('steamstatic')) img.src = steamArt(appid);
    else if (img.src !== BLANK) img.src = BLANK;
  }, true);

  (async () => {
    db = (await api.getDb()).filter(g => g.ready); // shortcut: games without a working launch path are hidden; set "ready" in bosses.json once one works
    const cache = await api.getImages();
    for (const g of db) for (const b of g.bosses) { const u = cache[g.wiki + '|' + (g.img?.[b] || b)]; if (u) imgs[g.appid + ':' + b] = u; }
    settings = (await api.getSettings()) || {};
    settings.excluded ||= [];
    settings.custom ||= [];
    settings.paths ||= {};
    settings.urls ||= {};
    settings.saves ||= {};
    settings.tiers ||= {};
    if (!settings.lang) { settings.lang = navigator.language.startsWith('fr') ? 'fr' : 'en'; save(); }
    base = db.map(g => ({ hard: (g.hard || []).slice(), impossible: (g.impossible || []).slice() }));
    useTiers(settings.tiers);
    Sfx.setVolume(settings.volume ?? 1);
    if (!settings.clientId) { settings.clientId = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 16); save(); }
    home();
  })();
}
