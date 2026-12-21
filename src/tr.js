// Language of main-process messages; main.js keeps it in step with the renderer's settings.lang.
let lang = 'fr';
module.exports = { setLang: l => { lang = l === 'en' ? 'en' : 'fr'; }, tr: (fr, en) => (lang === 'en' ? en : fr) };
