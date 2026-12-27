// A pile driver at work, for waits long enough to notice. Quick answers never show it.
const box = document.getElementById('loader');
const DELAY = 250, SHORTEST = 450;
let timer, since = 0;

export function showLoader(text) {
  clearTimeout(timer);
  if (!box.hidden) { document.getElementById('loader-text').textContent = text; return; }
  timer = setTimeout(() => {
    box.hidden = false;
    // Set after showing, so screen readers announce it.
    document.getElementById('loader-text').textContent = text;
    since = performance.now();
  }, DELAY);
}

export function hideLoader(now = false) {
  clearTimeout(timer);
  if (box.hidden) return;
  // Once shown, stay long enough not to flash.
  timer = setTimeout(() => {
    box.hidden = true;
    document.getElementById('loader-text').textContent = '';
  }, now ? 0 : Math.max(0, SHORTEST - (performance.now() - since)));
}

// Moving to another page of the app.
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href]');
  if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || a.target || a.hasAttribute('download')) return;
  const to = new URL(a.href);
  if (to.origin !== location.origin || (to.hash && to.pathname === location.pathname)) return;
  showLoader('Loading');
});
// Coming back with the Back button can restore the page as it was left, loader included.
addEventListener('pageshow', () => hideLoader(true));
// Stopping the load with Esc leaves this page in place.
addEventListener('keydown', (e) => { if (e.key === 'Escape') hideLoader(true); });
