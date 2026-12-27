// Loaded before the page paints, so a saved theme never flashes.
(() => {
  const root = document.documentElement;
  try {
    const saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') root.dataset.theme = saved;
  } catch { /* storage may be blocked */ }
  // A page fade can be called off, for example by a quick second click. That is not an error.
  for (const type of ['pageswap', 'pagereveal']) addEventListener(type, (e) => { const t = e.viewTransition; if (t) for (const p of [t.ready, t.finished, t.updateCallbackDone]) p.catch(() => {}); });
  addEventListener('DOMContentLoaded', () => {
    let next; // the change itself waits for the fade to start, so a second press must not read the page
    document.getElementById('theme').addEventListener('click', () => {
      const theme = next ?? root.dataset.theme, dark = theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
      next = dark ? 'light' : 'dark';
      const swap = () => {
        root.dataset.theme = next;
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
