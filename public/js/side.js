// Finding a calculator from the side list. Only the current group starts open.
const find = document.getElementById('side-find');
const groups = [...document.querySelectorAll('.side-group')];
let before = null;

find.addEventListener('input', () => {
  const words = find.value.toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (words.length && !before) before = groups.map((g) => g.open);
  let any = false;
  groups.forEach((g, i) => {
    let some = false;
    for (const item of g.querySelectorAll('li')) {
      item.hidden = !words.every((w) => item.dataset.text.includes(w) || item.textContent.toLowerCase().includes(w));
      some ||= !item.hidden;
    }
    g.hidden = !some;
    g.open = words.length ? some : (before?.[i] ?? g.open);
    any ||= some;
  });
  if (!words.length) before = null;
  document.getElementById('side-none').hidden = any;
});
find.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && find.value.trim()) document.querySelector('.side-group:not([hidden]) li:not([hidden]) a')?.click();
});
