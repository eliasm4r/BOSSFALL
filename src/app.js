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
  const nameOf = pid => room?.players[pid]?.name || 'Joueur';
  const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;

  /* ---------- home ---------- */
  function home(err) {
    Net.close();
    role = myId = room = null;
    built = null;
    useTiers(settings.tiers); // back to my own tiers after a guest session
    // wall of game covers sliding sideways behind the home screen: 4 rows, each doubled so the loop has no seam
    const pics = db.filter(g => isSteam(g.appid)).map(g => `<img alt="" decoding="async" src="${art(g)}">`);
    const wall = [0, 1, 2, 3].map(r => { const row = pics.slice(r * 12, r * 12 + 12).join(''); return `<div class="wr">${row}${row}</div>`; }).join('');
    $('#app').innerHTML = `<div class="wall" aria-hidden="true">${wall}</div>${LOGO}
      <div class="home">
        <div class="duo"><div><label for="name">Pseudo</label><input id="name" maxlength="20" value="${esc(settings.name)}"></div>
          <div><label for="sid">SteamID ou lien de profil Steam</label><input id="sid" value="${esc(settings.steamId)}" placeholder="steamcommunity.com/id/..."></div></div>
        <div class="duo main"><button class="big" data-act="create">Créer un salon</button><button class="g" data-act="solo">Jouer en solo</button></div>
        <div class="join"><input id="code" class="code-in" maxlength="4" placeholder="CODE" aria-label="Code du salon"><button data-act="join">Rejoindre</button></div>
        <button class="g" data-act="opts">Réglages</button>
        ${err ? `<p style="color:#ff8a96">${esc(err)}</p>` : ''}
      </div>
      <button class="g setup-btn" data-act="setup">Installer</button>`;
  }

  function readHome() {
    settings.name = $('#name').value.trim().slice(0, 20);
    settings.steamId = $('#sid').value.trim();
    save();
    return settings.name || (toast('Choisis un pseudo.'), null);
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
  });

  async function create(solo) {
    if (!readHome()) return;
    if (solo) { role = 'host'; myId = HOST; room = newRoom('SOLO'); return render(); } // no network at all
    $('#app').innerHTML = `${LOGO}<p class="dim" style="text-align:center">Création du salon…</p>`;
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
          onError: e => toast('Réseau : ' + e.type),
        });
        role = 'host';
        myId = HOST;
        room = newRoom(code);
        return render();
      } catch (e) {
        Net.close();
        if (e.message !== 'taken') return home('Connexion impossible : ' + (e.type || e.message));
      }
    }
    home('Impossible de créer un salon, réessaie.');
  }

  async function join() {
    if (!readHome()) return;
    const code = $('#code').value.trim().toUpperCase();
    if (code.length !== 4) return toast('Le code fait 4 caractères.');
    $('#app').innerHTML = `${LOGO}<p class="dim" style="text-align:center">Connexion au salon…</p>`;
    try {
      await Net.join(code, {
        onMessage: (_c, m) => { if (m?.t === 'room') { room = m.room; if (room?.tiers && typeof room.tiers === 'object') useTiers(room.tiers); render(); } },
        onLeave: () => { if (role === 'guest') home('Connexion perdue avec le salon. Rejoins avec le même code pour reprendre ta partie.'); },
      });
      role = 'guest';
      myId = settings.clientId;
      Net.send({ t: 'act', a: 'hello', id: myId, name: settings.name, steamId: settings.steamId, excluded: settings.excluded });
    } catch (e) {
      home(e.message);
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
        p[pid] = { name: String(m.name || 'Joueur').slice(0, 20), steamId: String(m.steamId || '').slice(0, 200), excluded: strList(m.excluded, 5000), online: true };
        break;
      case 'excluded':
        if (p[pid]) p[pid].excluded = strList(m.list, 5000);
        break;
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
        const hostEx = p[HOST]?.excluded || []; // what the host unchecked is off for everyone
        const ex = Object.fromEntries(ids.map(id => [id, [...p[id].excluded, ...hostEx]]));
        try {
          room.race = Game.createRace(ids, games, Math.random, ex, room.opts);
          room.raceId++;
        } catch (e) {
          const who = ids.find(id => e.message.startsWith(id + ' '));
          return toast(who ? e.message.replace(who, nameOf(who)) : e.message, 5000);
        }
        break;
      }
      case 'win':
        if (room.race) room.race = Game.succeed(room.race, pid);
        break;
      case 'lose':
        if (room.race) room.race = Game.fail(room.race, pid);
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

  function sync() {
    if (role === 'host') Net.send({ t: 'room', room });
    render();
  }

  const act = m => (role === 'host' ? apply(HOST, m) : Net.send({ t: 'act', ...m }));

  /* ---------- lobby ---------- */
  function render() {
    if (!room) return;
    if (room.race) return renderRace();
    built = null;
    renderLobby();
  }

  function renderLobby() {
    const host = role === 'host';
    if (!$('#lobby')) {
      $('#app').innerHTML = `<div id="lobby">
        <div class="top bar"><h2>Salon</h2><span class="code">${esc(room.code)}</span><span class="spacer"></span><div class="who" id="who"></div>
          <button class="g" data-act="opts">Réglages</button><button class="g" data-act="quit">Quitter</button></div>
        <div class="tools">
          <input id="search" placeholder="Chercher un jeu" value="${esc(filter)}">
          ${host ? `<button class="g" data-act="steam">Jeux communs Steam</button><button class="g" data-act="favs">Favoris</button><button class="g" data-act="custom">+ Jeu perso</button><button class="g" data-act="none">Tout décocher</button>` : ''}
        </div>
        <div class="opts" id="opts">${host ? `
          <label class="opt">Boss à faire <input id="o-slots" type="number" min="1" max="10" value="${room.opts.slots}"></label>
          <label class="opt"><input id="o-hard" type="checkbox" ${room.opts.hardOnly ? 'checked' : ''}> Boss difficiles uniquement</label>
          <label class="opt"><input id="o-same" type="checkbox" ${room.opts.sameGames ? 'checked' : ''}> Mêmes jeux pour tous</label>` : ''}</div>
        <div class="grid" id="grid"></div>
        <div class="foot" id="foot"></div>
      </div>`;
    }
    const p = room.players, o = room.opts;
    if (!host) $('#opts').innerHTML = `<span class="opt">${plural(o.slots, 'boss')} à faire</span>${o.hardOnly ? '<span class="opt">Boss difficiles uniquement</span>' : ''}<span class="opt">${o.sameGames ? 'Mêmes jeux pour tous' : 'Jeux différents par joueur'}</span>`;
    $('#who').innerHTML = Object.keys(p).map(id =>
      `<span class="chip ${p[id].online ? 'on' : ''}"><i></i>${esc(p[id].name)}${id === myId ? ' (toi)' : ''}</span>`).join('');

    const mine = new Set([...(p[myId]?.excluded || []), ...(p[HOST]?.excluded || [])]);
    const q = filter.toLowerCase();
    // stable order (favourites first, then A-Z): tiles must not jump when clicked
    const games = allGames().filter(g => !q || g.name.toLowerCase().includes(q))
      .sort((a, b) => !!b.fav - !!a.fav || a.name.localeCompare(b.name));
    const html = games.map(g => {
      const ex = g.bosses.filter(b => mine.has(g.appid + ':' + b)).length;
      return `<div class="tile ${room.selected.includes(g.appid) ? 'sel' : ''}" ${host ? `data-act="toggle" tabindex="0"` : ''} data-id="${esc(g.appid)}">
        <img src="${art(g)}" alt="" decoding="async">
        <span class="ex" title="${ex ? esc(plural(ex, 'boss exclu')) : ''}">${g.bosses.length - ex}${ex ? '/' + g.bosses.length : ''} boss</span>
        <span class="n">${esc(g.name)}</span>
        <button class="b" data-act="bosses" data-id="${esc(g.appid)}">Boss</button>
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
    $('#foot').innerHTML = `<span><b>${n}</b> <span class="dim">jeu${n > 1 ? 'x' : ''} choisi${n > 1 ? 's' : ''} · ${nb} boss possible${nb > 1 ? 's' : ''} · ${plural(np, 'joueur')}</span></span><span class="spacer"></span>
      ${host ? `<button data-act="start" ${n ? '' : 'disabled'}>Lancer la course</button>` : ''}`;
  }

  async function steamImport() {
    if (!settings.steamKey) { toast('Ajoute ta clé Steam API dans Réglages.'); return opts(); }
    const withId = Object.values(room.players).filter(x => x.online && x.steamId);
    if (!withId.length) return toast('Personne n\'a renseigné de SteamID.');
    toast('Recherche des jeux communs…', 10000);
    const r = await api.steamCommon(withId.map(x => x.steamId));
    if (!r.ok) return toast(r.error, 6000);
    const list = allGames().filter(g => r.appids.includes(Number(g.appid))).map(g => g.appid);
    const missing = Object.values(room.players).filter(x => x.online && !x.steamId).map(x => x.name);
    toast(`${list.length} jeu${list.length > 1 ? 'x' : ''} en commun entre ${plural(withId.length, 'joueur')}${missing.length ? ` (sans SteamID : ${missing.join(', ')})` : ''}.`, 6000);
    act({ a: 'select', list });
  }

  /* ---------- modals ---------- */
  const modal = html => { const m = $('#modal'); m.innerHTML = `<div class="box">${html}</div>`; m.hidden = false; m.querySelector('input,button')?.focus(); };
  const closeModal = () => { $('#modal').hidden = true; $('#modal').innerHTML = ''; };

  function opts() {
    modal(`<h2>Réglages</h2>
      <label for="key">Clé Steam Web API (gratuite) — <a href="https://steamcommunity.com/dev/apikey" target="_blank">obtenir une clé</a></label>
      <input id="key" type="password" value="${esc(settings.steamKey)}" autocomplete="off">
      <p class="dim">Seul celui qui crée le salon en a besoin. Les profils Steam doivent avoir « Détails des jeux » en Public.</p>
      <label for="vol">Volume du son</label>
      <input id="vol" type="range" min="0" max="1" step="0.05" value="${settings.volume ?? 1}">
      <p class="dim">Les règles de la partie (nombre de boss, boss difficiles…) se règlent dans le salon.</p>
      <div class="row"><span class="spacer"></span><button class="g" data-act="close">Annuler</button><button data-act="saveopts">Enregistrer</button></div>`);
  }

  // "Installer": everything the mod-driven games need on this PC (mods copied automatically,
  // tModLoader through Steam, REPENTOGON from its site).
  async function setupModal(note = '') {
    const games = await api.setupStatus();
    const line = it => `<div class="boss"><span class="${it.ok ? 'ok' : 'ko'}">${it.ok ? '✓' : '✗'}</span><span style="flex:1">${esc(it.label)}</span>
      ${it.ok ? '' : it.steam ? `<button class="g mini" data-act="setsteam" data-id="${esc(it.steam)}">Installer via Steam</button>`
        : it.url ? `<button class="g mini" data-act="seturl" data-url="${esc(it.url)}">Ouvrir le site</button>` : ''}</div>`;
    modal(`<h2>Installation</h2>
      <p class="dim">Ce qu'il faut pour arriver directement devant le boss. Les jeux eux-mêmes s'installent depuis Steam.</p>
      ${games.map(g => `<h3 class="sub">${esc(g.name)}</h3>${g.items.map(line).join('')}`).join('')}
      ${note ? `<p>${esc(note)}</p>` : ''}
      <div class="row"><span class="spacer"></span><button class="g" data-act="close">Fermer</button><button data-act="setupgo">Tout installer</button></div>`);
  }

  function bossesModal(id) {
    const g = gameOf(id);
    if (!g) return;
    const ex = new Set(settings.excluded), path = settings.paths?.[g.appid], sv = settings.saves?.[g.appid] || {}, gid = esc(g.appid);
    const byHost = new Set(myId !== HOST && room?.players?.[HOST]?.excluded || []); // a guest can't put back what the host took out
    modal(`<h2>${esc(g.name)}</h2><p class="dim">Coche les boss que tu peux faire. Les autres ne te seront jamais tirés.</p>
      <div class="row" style="margin:8px 0"><button class="g" data-act="exall" data-id="${gid}">Tout cocher</button><button class="g" data-act="exnone" data-id="${gid}">Tout décocher</button></div>
      ${g.bosses.map(b => { const k = g.appid + ':' + b, host = byHost.has(k); return `<div class="boss${host ? ' off' : ''}"><label><input type="checkbox" data-ex="${esc(k)}" ${ex.has(k) || host ? '' : 'checked'} ${host ? 'disabled' : ''}><img class="bthumb" data-k="${esc(k)}" src="${esc(imgFor(g, b))}" alt=""> ${esc(b)}${host ? ' <small class="dim">(retiré par l\'hôte)</small>' : ''}</label>
        <span class="spacer"></span><select class="tier t-${tierOf(g, b)}" data-tier="${esc(g.appid + ':' + b)}" aria-label="Difficulté de ${esc(b)}">${[['normal', 'Normal'], ['hard', 'Difficile'], ['impossible', 'Impossible']].map(([v, l]) => `<option value="${v}" ${tierOf(g, b) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>${sv.dir ? `<button class="g mini ${sv.bosses?.[b] ? 'set' : ''}" data-act="picksave" data-id="${gid}" data-boss="${esc(b)}" title="${esc(sv.bosses?.[b] || '')}">${sv.bosses?.[b] ? 'Sauvegarde ✓' : 'Sauvegarde…'}</button>` : ''}</div>`; }).join('')}
      <h3 class="sub">Lancer ce jeu</h3>
      <label for="gurl">Lien navigateur (le jeu s'ouvre sur ce site)</label>
      <input id="gurl" data-id="${gid}" placeholder="https://..." value="${esc(settings.urls?.[g.appid] || '')}">
      <label>Ou un programme sur ce PC (ex. Recomp Launcher)</label>
      <div class="row"><span class="dim path">${path ? esc(path) : 'Aucun : Steam par défaut'}</span><span class="spacer"></span>
        <button class="g" data-act="pickexe" data-id="${gid}">Choisir…</button>${path ? `<button class="g" data-act="rmexe" data-id="${gid}">Retirer</button>` : ''}</div>
      <h3 class="sub">Démarrer devant le boss</h3>
      <p class="dim">Choisis le dossier de sauvegarde du jeu, puis une sauvegarde faite juste devant chaque boss. Au lancement, BOSSFALL copie tes sauvegardes actuelles de côté (les 5 dernières sont gardées) et installe celle du boss. Ferme le jeu avant de cliquer sur Jouer.</p>
      <div class="row"><span class="dim path">${sv.dir ? esc(sv.dir) : 'Aucun dossier'}</span><span class="spacer"></span>
        <button class="g" data-act="pickdir" data-id="${gid}">Dossier…</button>${sv.dir ? `<button class="g" data-act="rmdir" data-id="${gid}">Retirer</button>` : ''}</div>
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
    modal(`<h2>Jeu perso</h2>
      <label for="cname">Nom du jeu</label><input id="cname" maxlength="60">
      <label for="cboss">Boss (un par ligne)</label><textarea id="cboss"></textarea>
      <label for="cimg">Images des boss (facultatif : un lien https par ligne, dans le même ordre que les boss)</label><textarea id="cimg" placeholder="https://..."></textarea>
      <label for="capp">AppID Steam (facultatif, pour le lancer)</label><input id="capp" inputmode="numeric">
      <label for="cplay">Lien direct https (facultatif, remplace Steam)</label><input id="cplay" placeholder="https://...">
      <div class="row" style="margin-top:14px"><span class="spacer"></span><button class="g" data-act="close">Annuler</button><button data-act="savecustom">Ajouter</button></div>`);
  }

  function saveCustom() {
    const name = $('#cname').value.trim();
    const bosses = [...new Set($('#cboss').value.split('\n').map(s => s.trim()).filter(Boolean))];
    const app = $('#capp').value.trim(), play = $('#cplay').value.trim();
    if (!name || !bosses.length) return toast('Il faut un nom et au moins un boss.');
    if (app && !isSteam(app)) return toast('L\'AppID Steam est un nombre.');
    if (play && !/^https:\/\//.test(play)) return toast('Le lien doit commencer par https://');
    const g = { appid: app ? Number(app) : 'c' + Date.now(), name, wiki: '', bosses, custom: true };
    if (play) g.play = play;
    const pics = $('#cimg').value.split('\n').map(s => s.trim());
    if (pics.some(u => u && !/^https:\/\//.test(u))) return toast('Les liens d\'image doivent commencer par https://');
    bosses.forEach((b, i) => { if (pics[i]) (g.img ||= {})[b] = pics[i]; });
    if (allGames().some(x => String(x.appid) === String(g.appid))) return toast('Ce jeu est déjà dans la liste.');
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
      $('#app').innerHTML = `<div id="race"><div class="top"><h2>BOSSFALL</h2><span class="code">${esc(room.code)}</span><span class="spacer"></span><button class="g" data-act="quit">Quitter</button></div>
        ${inRace ? `<section class="player" id="me" data-pid="${esc(myId)}"><div class="head"><b>${esc(nameOf(myId))}</b><span class="sc"></span><div class="prog"></div></div>
          <div class="cards" style="--n:${r.n || 5}">${cardsHtml(true, r.n || 5)}</div>
          <div class="btns"><button data-act="play">Jouer</button><button class="g" data-act="win">Réussi</button><button class="g" data-act="lose">Raté</button></div></section>`
          : '<p class="dim" style="text-align:center">Course en cours : tu regardes.</p>'}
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
      sec.querySelector('.sc').textContent = `${pl.index}/${r.n || 5}${pl.fails ? ` · ${plural(pl.fails, 'raté')}` : ''}${off ? ' · déconnecté' : ''}`;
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
        setTimeout(() => roll(card, everyone, i * 380, mine, g, b.name), 400);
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
        $('#app').insertAdjacentHTML('beforeend', `<div class="win"><div><h1>${won ? 'Victoire' : esc(nameOf(r.winner))}</h1>
          <p>${won ? `Tu as tombé tes ${r.n || 5} boss en premier.` : `a tombé ses ${r.n || 5} boss en premier.`}</p>
          ${role === 'host' ? '<button data-act="lobby">Nouvelle partie</button>' : ''}</div></div>`);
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
      if (r === 'won') { Sfx.ok(); act({ a: 'win' }); toast(`${b.name} vaincu : validé automatiquement.`, 5000); }
      else { act({ a: 'lose' }); toast(`Perdu contre ${b.name} : raté, tout recommence.`, 5000); }
    }, 2000);
  }

  let loadoutPick = null; // resolves the open gear choice
  const gearList = lines => `<ul class="gear">${lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>`;
  const chooseLoadout = (boss, choices) => new Promise(res => {
    loadoutPick = res;
    modal(`<h2>Choisis ton stuff</h2><p class="dim">Contre ${esc(boss)}. Arme libre, le reste est tiré au sort.</p>
      ${choices.map((c, i) => `<h3 class="sub">Stuff ${i + 1}</h3>${gearList(c)}<div class="row"><span class="spacer"></span><button class="mini" data-act="pickloadout" data-i="${i}">Prendre le stuff ${i + 1}</button></div>`).join('')}
      <div class="row"><span class="spacer"></span><button class="g" data-act="close">Annuler</button></div>`);
  });

  // Launch order: my own link for this game > boss/game link from the list > my program > Steam.
  async function launchCurrent() {
    const p = room?.race?.players[myId];
    if (!p || p.index >= (room.race.n || 5)) return;
    const b = p.slots[p.index], g = gameOf(b.appid);
    const pr = await api.prepareBoss(b.appid, b.name);
    if (!pr.ok) return toast(pr.error + ' — jeu non lancé.', 7000);
    let gear = null;
    if (pr.choices) { // pick 1 of the gear sets drawn (MH World), then launch; it stays on screen to equip
      const i = await chooseLoadout(b.name, pr.choices);
      if (i == null) return;
      gear = pr.choices[i];
    }
    // a mod-driven game may need its own launcher (Terraria -> tModLoader)
    const target = pr.launch || settings.urls?.[b.appid] || g?.links?.[b.name] || g?.play || settings.paths?.[b.appid] || (isSteam(b.appid) ? b.appid : null);
    if (!target) return toast('Aucun lanceur : règle-le via le bouton « Boss » du jeu dans le salon.', 5000);
    const s = await api.applySave(b.appid, b.name);
    if (!s.ok) return toast(s.error + ' — jeu non lancé, rien n\'a été modifié.', 7000);
    if (!pr.started) api.launch(target).catch(() => toast('Impossible de lancer le jeu.'));
    if (pr.msg && !pr.manual) watchBoss(b);
    if (gear) return modal(`<h2>À équiper contre ${esc(b.name)}</h2>${gearList(gear)}<p class="dim">Avec l'arme de ton choix. Valide le boss à la main une fois battu.</p>
      <div class="row"><span class="spacer"></span><button data-act="close">OK</button></div>`);
    toast(pr.msg || (s.used ? `Sauvegarde devant ${b.name} installée. Lancement…` : `Lancement de ${g?.name || b.game}…`), pr.msg ? 8000 : 4000);
  }

  /* ---------- events ---------- */
  document.addEventListener('click', async e => {
    Sfx.unlock();
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const id = el.dataset.id, raw = gameOf(id)?.appid ?? id;
    switch (el.dataset.act) {
      case 'create': return create();
      case 'join': return join();
      case 'opts': return opts();
      case 'setup': return setupModal();
      case 'setsteam': api.launch(el.dataset.id).catch(() => {}); return toast('Steam va proposer l\'installation. Reviens ici ensuite.', 5000);
      case 'seturl': api.launch(el.dataset.url).catch(() => {}); return;
      case 'setupgo': {
        const errors = await api.setupInstall();
        // what can't be copied: open Steam / the site for it
        for (const g of await api.setupStatus()) for (const it of g.items) if (!it.ok && (it.steam || it.url)) api.launch(it.steam || it.url).catch(() => {});
        return setupModal(errors.length ? errors.join(' · ') : 'Installé. Si Steam ou un site s\'est ouvert, termine l\'installation là-bas puis rouvre cette fenêtre.');
      }
      case 'pickloadout': { const r = loadoutPick; loadoutPick = null; closeModal(); render(); return r?.(+el.dataset.i); }
      case 'close': loadoutPick?.(null); loadoutPick = null; closeModal(); return render();
      case 'saveopts': settings.steamKey = $('#key').value.trim(); save(); closeModal(); return toast('Réglages enregistrés.');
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
      case 'play': return launchCurrent();
      case 'cardplay': if (el.classList.contains('cur')) launchCurrent(); return;
      case 'win': Sfx.ok(); return act({ a: 'win' });
      case 'lose': return act({ a: 'lose' });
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
      if (v && !/^https:\/\//.test(v)) return toast('Le lien doit commencer par https://');
      if (v) settings.urls[gid] = v; else delete settings.urls[gid];
      save();
      toast('Lien enregistré.');
    }
  });

  document.addEventListener('input', e => {
    if (e.target.id === 'search') { filter = e.target.value; renderLobby(); }
  });

  document.addEventListener('keydown', e => {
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
    base = db.map(g => ({ hard: (g.hard || []).slice(), impossible: (g.impossible || []).slice() }));
    useTiers(settings.tiers);
    Sfx.setVolume(settings.volume ?? 1);
    if (!settings.clientId) { settings.clientId = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 16); save(); }
    home();
  })();
}
