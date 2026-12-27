// English is the language of the pages. Another one is laid over it when asked for, and remembered.
const pick = document.getElementById('language');
let lang = 'en';
try { lang = localStorage.getItem('lang') || 'en'; } catch { /* English */ }
if (![...pick.options].some((o) => o.value === lang)) lang = 'en';
pick.value = lang;
if (lang !== 'en') Promise.all([import('./translate.js'), import(`./lang/${lang}.js`)]).then(([t, words]) => t.start(words));
pick.addEventListener('change', () => {
  try { if (pick.value === 'en') localStorage.removeItem('lang'); else localStorage.setItem('lang', pick.value); } catch { return; }
  location.reload();
});
