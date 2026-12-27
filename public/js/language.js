// English is the language of the pages. Hindi is laid over it when asked for, and remembered.
const button = document.getElementById('language');
let hindi = false;
try { hindi = localStorage.getItem('lang') === 'hi'; } catch { /* English */ }
if (hindi) {
  button.textContent = 'English';
  button.lang = 'en';
  import('./hi.js').then((m) => m.start());
}
button.addEventListener('click', () => {
  try { if (hindi) localStorage.removeItem('lang'); else localStorage.setItem('lang', 'hi'); } catch { return; }
  location.reload();
});
