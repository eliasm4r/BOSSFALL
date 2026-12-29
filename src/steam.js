// Steam Web API, called from the main process (key stays local).
const { tr } = require('./tr.js');
const API = 'https://api.steampowered.com';

function needKey(key) {
  if (!key) throw new Error(tr('Clé Steam API manquante (Réglages → steamcommunity.com/dev/apikey).', 'Steam API key missing (Settings → steamcommunity.com/dev/apikey).'));
}

async function getJson(url, fetchFn) {
  const r = await fetchFn(url);
  if (r.status === 401 || r.status === 403) throw new Error(tr('Clé Steam API refusée.', 'Steam API key refused.'));
  if (!r.ok) throw new Error(tr('Steam ne répond pas (', 'Steam is not answering (') + r.status + ').');
  return r.json();
}

async function resolveSteamId(input, key, fetchFn = fetch) {
  const s = String(input || '').trim();
  if (/^\d{17}$/.test(s)) return s;
  const prof = s.match(/profiles\/(\d{17})/);
  if (prof) return prof[1];
  const vanity = (s.match(/\/id\/([^/?#]+)/) || [, s])[1];
  if (!vanity) throw new Error('SteamID vide.');
  needKey(key);
  const j = await getJson(`${API}/ISteamUser/ResolveVanityURL/v1/?key=${encodeURIComponent(key)}&vanityurl=${encodeURIComponent(vanity)}`, fetchFn);
  if (j.response?.success !== 1) throw new Error(tr(`Profil Steam « ${vanity} » introuvable.`, `Steam profile “${vanity}” not found.`));
  return j.response.steamid;
}

async function ownedGames(steamId, key, fetchFn = fetch) {
  needKey(key);
  const j = await getJson(`${API}/IPlayerService/GetOwnedGames/v1/?key=${encodeURIComponent(key)}&steamid=${steamId}&include_played_free_games=1`, fetchFn);
  if (!j.response?.games) throw new Error(tr('Profil privé : mets « Détails des jeux » en Public dans la confidentialité Steam.', 'Private profile: set “Game details” to Public in Steam privacy settings.'));
  return j.response.games.map(g => g.appid);
}

function commonAppids(libs) {
  return libs.reduce((acc, l) => acc.filter(a => l.includes(a)));
}

// Install folder of a Steam game: look in every Steam library listed in libraryfolders.vdf.
function findInstallDir(appid, steamRoot, fs = require('fs'), path = require('path')) {
  if (!steamRoot) return null;
  let vdf = '';
  try { vdf = fs.readFileSync(path.join(steamRoot, 'steamapps', 'libraryfolders.vdf'), 'utf8'); } catch {}
  const libs = [steamRoot, ...[...vdf.matchAll(/"path"\s+"([^"]+)"/g)].map(m => m[1].replace(/\\\\/g, '\\'))];
  for (const lib of libs) {
    try {
      const acf = fs.readFileSync(path.join(lib, 'steamapps', `appmanifest_${appid}.acf`), 'utf8');
      const dir = path.join(lib, 'steamapps', 'common', acf.match(/"installdir"\s+"([^"]+)"/)[1]);
      if (fs.existsSync(dir)) return dir;
    } catch {}
  }
  return null;
}

// SteamID of the account in use: the one signed in, else the last one (Steam closed). null when unknown.
function currentSteamId(steamRoot, activeUser, fs = require('fs'), path = require('path')) {
  if (activeUser) return String(76561197960265728n + BigInt(activeUser));
  try {
    const users = [...fs.readFileSync(path.join(steamRoot, 'config', 'loginusers.vdf'), 'utf8').matchAll(/"(\d{17})"\s*\{([^}]*)\}/g)];
    return (users.find(u => /"MostRecent"\s+"1"/i.test(u[2])) || users[0])?.[1] || null;
  } catch { return null; }
}

module.exports = { currentSteamId, resolveSteamId, ownedGames, commonAppids, findInstallDir };
