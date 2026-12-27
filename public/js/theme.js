// Loaded before the page paints, so a saved theme never flashes.
(() => {
  const root = document.documentElement;
  try {
    const saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') root.dataset.theme = saved;
  } catch { /* storage may be blocked */ }
  // The browser may call off a page fade, for example after a quick second click. The page itself still opens, so this is not an error.
  addEventListener('unhandledrejection', (e) => { if (e.reason instanceof DOMException && /transition/i.test(e.reason.message)) e.preventDefault(); });
  addEventListener('DOMContentLoaded', () => {
    const isDark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
    const name = () => document.getElementById('theme').setAttribute('aria-label', isDark() ? 'Switch to light mode' : 'Switch to dark mode');
    name();
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', name);
    let next; // the change itself waits for the fade to start, so a second press must not read the page
    document.getElementById('theme').addEventListener('click', () => {
      const theme = next ?? root.dataset.theme, dark = theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
      next = dark ? 'light' : 'dark';
      const swap = () => {
        root.dataset.theme = next;
        name();
        dispatchEvent(new Event('themechange'));
      };
      try { localStorage.setItem('theme', next); } catch { /* keep for this page only */ }
      if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(swap).ready.catch(() => {}); else swap();
    });
    const menu = document.getElementById('menu');
    if (menu) {
      // Always open beside the page; a closed menu above it on small screens.
      const wide = matchMedia('(min-width: 1100px)');
      const sync = () => { menu.open = wide.matches; };
      sync();
      wide.addEventListener('change', sync);
    }
  });
})();
