// The logo on printed sheets: the person's own if they chose one, CiviLITE's if they did not, or none.
export const OURS = '/logo.svg';
export function reportLogo() {
  let kept;
  try { kept = JSON.parse(localStorage.getItem('report'))?.logo; } catch { /* use ours */ }
  if (kept === 'none') return '';
  return /^data:image\/png;base64,/.test(kept) ? kept : OURS;
}
