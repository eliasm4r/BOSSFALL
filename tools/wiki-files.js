// Lists the picture files of a wiki page (or a file search), to hand-pick a boss picture.
// Usage: node tools/wiki-files.js <wiki> <page title or search> [filter regex]
const [wiki, q, filt] = process.argv.slice(2);
const get = p => fetch(`https://${wiki}.fandom.com/api.php?format=json&` + new URLSearchParams(p)).then(r => r.json());
(async () => {
  const s = await get({ action: 'query', list: 'search', srsearch: q, srlimit: '1' });
  const title = s.query?.search?.[0]?.title || q;
  const im = await get({ action: 'query', titles: title, prop: 'images', imlimit: '500' });
  const fs1 = Object.values(im.query.pages)[0].images?.map(i => i.title) || [];
  const fs2 = (await get({ action: 'query', list: 'search', srnamespace: '6', srsearch: q, srlimit: '30' })).query?.search?.map(i => i.title) || [];
  const files = [...new Set([...fs1, ...fs2])].filter(f => !filt || new RegExp(filt, 'i').test(f));
  console.log('page:', title);
  for (let i = 0; i < files.length; i += 40) {
    const info = await get({ action: 'query', titles: files.slice(i, i + 40).join('|'), prop: 'imageinfo', iiprop: 'url|size', iiurlwidth: '500' });
    for (const p of Object.values(info.query?.pages || {})) if (p.imageinfo) console.log(p.title, p.imageinfo[0].width + 'x' + p.imageinfo[0].height, p.imageinfo[0].thumburl || p.imageinfo[0].url);
  }
})();
