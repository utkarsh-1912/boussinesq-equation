// Small labels for icon buttons, on hover and on keyboard focus. The label is the button's own accessible name, or
// data-tip when that says more, so screen readers miss nothing.
const tip = document.getElementById('tip');
let owner = null, timer;

function show(target) {
  clearTimeout(timer);
  if (!target.isConnected || !tip.showPopover) return;
  owner = target;
  const keys = target.dataset.keys;
  tip.replaceChildren(target.dataset.tip || target.getAttribute('aria-label'), ...(keys ? [Object.assign(document.createElement('kbd'), { textContent: keys })] : []));
  if (!tip.matches(':popover-open')) tip.showPopover();
  const r = target.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, wide = document.documentElement.clientWidth;
  const edge = target.closest('.tools')?.getBoundingClientRect().right ?? r.right; // clear of the whole tray, not just this button
  const beside = target.dataset.side === 'right' && edge + w + 12 < wide;
  const x = beside ? edge + 8 : r.left + r.width / 2 - w / 2, y = beside ? r.top + r.height / 2 - h / 2 : r.bottom + 8 + h > innerHeight ? r.top - h - 8 : r.bottom + 8;
  tip.style.left = `${Math.max(4, Math.min(wide - w - 4, x))}px`;
  tip.style.top = `${Math.max(4, y)}px`;
}
function hide() {
  clearTimeout(timer);
  owner = null;
  if (tip.matches(':popover-open')) tip.hidePopover();
}
const on = (e) => (e.target instanceof Element ? e.target.closest('[data-tip]') : null);

addEventListener('pointerover', (e) => {
  if (e.pointerType === 'touch') return;
  if (tip.contains(e.target)) { clearTimeout(timer); return; } // the label itself can be pointed at
  const target = on(e);
  if (target === owner && target) { clearTimeout(timer); return; }
  clearTimeout(timer);
  if (target) timer = setTimeout(show, owner ? 0 : 350, target); else if (owner) timer = setTimeout(hide, 150);
});
addEventListener('focusin', (e) => { const target = on(e); if (target?.matches(':focus-visible')) show(target); else hide(); });
addEventListener('focusout', hide);
addEventListener('pointerdown', hide);
addEventListener('scroll', hide, true);
addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); }, true);
document.documentElement.addEventListener('pointerleave', hide);
