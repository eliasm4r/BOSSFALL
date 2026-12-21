// Boss picture from the game's Fandom wiki. Finds the boss page, then picks the page file whose
// name best matches the boss (stills over GIFs), rejecting covers, logos, maps and icons.
const STOP = new Set(['the', 'of', 'and', 'a', 'an', 'de', 'la', 'le']);
const BAD = /cover|box_?art|key_?art|logo|poster|banner|promo|capsule|header|icon|map|location|achievement|trophy|journal|hunter'?s?_?mark|screenshot|wallpaper|soundtrack|ost|merch|plush|figure/i;

const words = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(w => w.length > 1 && !STOP.has(w));

function scoreFile(file, boss) {
  if (!/\.(png|jpe?g|gif|webp)$/i.test(file) || BAD.test(file)) return 0;
  const f = words(file), b = words(boss);
  const hits = b.filter(w => f.includes(w)).length;
  if (!hits) return 0;
  let s = hits / b.length * 10;
  s -= (f.length - hits) * 0.5; // extra words (arena, stagger, phase…) mean a less direct picture
  if (f.slice(0, -1).join(' ') === b.join(' ')) s += 6; // file named exactly like the boss
  if (/^b[ _]|statue|badge|arena|godhome|beta|corpse|dead|silhouette|overworld|hurt|face/i.test(file)) s -= 12; // bestiary sketch, statue…
  if (/\.gif$/i.test(file)) s -= 1; // animated sprites are tiny and often unreadable: a still render reads better
  if (/render|full|idle|boss|model|artwork|concept|sprite/i.test(file)) s += 1;
  return s;
}

async function bossImage(wiki, boss, fetchFn = fetch, query = boss) {
  const base = `https://${wiki}.fandom.com/api.php?format=json&`;
  const get = async params => {
    const r = await fetchFn(base + new URLSearchParams(params).toString().replace(/\+/g, '%20'));
    return r.ok ? r.json() : {};
  };
  try {
    const s = await get({ action: 'query', generator: 'search', gsrsearch: query, gsrlimit: '1', prop: 'pageimages', piprop: 'thumbnail', pithumbsize: '500', redirects: '1' });
    const page = Object.values(s.query?.pages || {})[0];
    const lead = page?.thumbnail?.source || null;

    const titles = r => Object.values(r.query?.pages || {})[0]?.images?.map(i => i.title) || r.query?.search?.map(i => i.title) || [];
    const rank = list => {
      const r = list.map(t => t.replace(/^File:/, '')).map(f => [f, Math.max(scoreFile(f, query), scoreFile(f, boss))]).filter(x => x[1] !== 0).sort((a, b) => b[1] - a[1]);
      return (r.some(x => x[1] > 0) ? r.filter(x => x[1] > 0) : r).slice(0, 5).map(x => x[0]); // a sketch beats nothing
    };
    // pages can link files that were never uploaded (red links): take the best one that exists
    const pick = async top => {
      if (!top.length) return null;
      const info = await get({ action: 'query', titles: top.map(f => 'File:' + f).join('|'), prop: 'imageinfo', iiprop: 'url', iiurlwidth: '500' });
      const pages = Object.values(info.query?.pages || {});
      for (const f of top) {
        const ii = pages.find(p => p.title.replace(/^File:/, '').replace(/_/g, ' ') === f.replace(/_/g, ' '))?.imageinfo?.[0];
        if (ii) return /\.gif$/i.test(f) ? ii.url : ii.thumburl || ii.url; // a GIF thumbnail may lose its animation
      }
      return null;
    };
    const fromPage = page ? await pick(rank(titles(await get({ action: 'query', titles: page.title, prop: 'images', imlimit: '200' })))) : null;
    if (fromPage || lead) return fromPage || lead;
    // Nothing on the page (or no page): search the wiki's files directly.
    return await pick(rank(titles(await get({ action: 'query', list: 'search', srnamespace: '6', srsearch: query, srlimit: '20' }))));
  } catch {
    return null;
  }
}

module.exports = { bossImage, scoreFile };
