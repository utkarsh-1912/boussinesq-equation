// Rows and columns of buttons that do not fit: they scroll, with an arrow at each end.
// Markup: <div class="strip"><button class="nudge back">, the scrolling part, <button class="nudge on">.
const upright = (strip) => getComputedStyle(strip).flexDirection === 'column';

function tend(strip) {
  const [back, view, on] = strip.children, y = upright(strip);
  // Measured against the whole strip, so showing the arrows cannot make them come and go.
  const over = y ? view.scrollHeight > strip.clientHeight + 1 : view.scrollWidth > strip.clientWidth + 1;
  strip.toggleAttribute('data-over', over);
  const at = y ? view.scrollTop : view.scrollLeft, most = y ? view.scrollHeight - view.clientHeight : view.scrollWidth - view.clientWidth;
  back.disabled = at <= 1;
  on.disabled = at >= most - 1;
}
/** Keeps the chosen item in sight, moving only the strip and never the page. */
function show(strip) {
  const view = strip.children[1], item = view.querySelector('[aria-pressed="true"], [aria-current]');
  if (!item || !view.clientWidth) return;
  const a = item.getBoundingClientRect(), b = view.getBoundingClientRect();
  view.scrollLeft += Math.min(0, a.left - b.left) || Math.max(0, a.right - b.right);
  view.scrollTop += Math.min(0, a.top - b.top) || Math.max(0, a.bottom - b.bottom);
}

const sizes = new ResizeObserver((list) => list.forEach(({ target }) => { const strip = target.closest('.strip'); tend(strip); }));
function start(strip) {
  if (strip.dataset.ready) return;
  strip.dataset.ready = '';
  const [back, view, on] = strip.children;
  const step = (way) => {
    const y = upright(strip), size = Math.max(60, (y ? view.clientHeight : view.clientWidth) * 0.7) * way;
    view.scrollBy({ [y ? 'top' : 'left']: size, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  back.addEventListener('click', () => step(-1));
  on.addEventListener('click', () => step(1));
  view.addEventListener('scroll', () => tend(strip), { passive: true });
  // A mouse wheel has only up and down, so over a row it moves sideways until the row ends.
  view.addEventListener('wheel', (e) => {
    if (upright(strip) || e.deltaX || e.ctrlKey || !strip.hasAttribute('data-over')) return;
    const before = view.scrollLeft;
    view.scrollLeft += e.deltaY;
    if (view.scrollLeft !== before) e.preventDefault();
  }, { passive: false });
  sizes.observe(strip); sizes.observe(view);
  let was = null;
  new MutationObserver(() => {
    tend(strip);
    const now = view.querySelector('[aria-pressed="true"], [aria-current]')?.textContent;
    if (now !== was) { was = now; show(strip); tend(strip); }
  }).observe(view, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-current', 'hidden'] });
  tend(strip); show(strip); tend(strip);
}
const all = () => document.querySelectorAll('.strip').forEach(start);
all();
// The project bar is drawn again when the project or the view changes.
for (const type of ['project', 'hashchange', 'storage']) addEventListener(type, all);
document.fonts?.ready.then(() => document.querySelectorAll('.strip').forEach((s) => { tend(s); show(s); }));
