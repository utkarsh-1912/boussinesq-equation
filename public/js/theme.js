// Loaded before the page paints, so a saved theme never flashes.
(() => {
  const root = document.documentElement;
  try {
    const saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') root.dataset.theme = saved;
  } catch { /* storage may be blocked */ }
  addEventListener('DOMContentLoaded', () => {
    document.getElementById('theme').addEventListener('click', () => {
      const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
      root.dataset.theme = dark ? 'light' : 'dark';
      try { localStorage.setItem('theme', root.dataset.theme); } catch { /* keep for this page only */ }
      dispatchEvent(new Event('themechange'));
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
