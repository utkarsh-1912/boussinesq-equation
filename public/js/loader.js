// A pile driver at work over a greyed page, for waits long enough to notice. Quick answers never show it.
const $ = (id) => document.getElementById(id), box = $('loader');
const DELAY = 250, SHORTEST = 450;
let timer, clock, since = 0, onCancel = null;

/** Greys the page and says what is happening. With `cancel`, the person can stop it. */
export function showLoader(text, cancel = null) {
  clearTimeout(timer);
  onCancel = cancel;
  if (!box.hidden) { fill(text); return; }
  timer = setTimeout(() => {
    box.hidden = false;
    since = performance.now();
    // Set after showing, so screen readers announce it.
    fill(text);
    clock = setInterval(() => { const s = Math.floor((performance.now() - since) / 1000); if (s >= 3) $('loader-time').textContent = `${s} s`; }, 500);
  }, DELAY);
}
function fill(text) {
  $('loader-text').textContent = text;
  $('loader-cancel').hidden = !onCancel;
}

export function hideLoader(now = false) {
  clearTimeout(timer);
  onCancel = null;
  if (box.hidden) return;
  // Once shown, stay long enough not to flash.
  timer = setTimeout(() => {
    box.hidden = true;
    clearInterval(clock);
    $('loader-text').textContent = $('loader-time').textContent = '';
  }, now ? 0 : Math.max(0, SHORTEST - (performance.now() - since)));
}
function stop() { const cancel = onCancel; hideLoader(true); cancel?.(); }
$('loader-cancel').addEventListener('click', stop);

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
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !box.hidden) stop(); });
