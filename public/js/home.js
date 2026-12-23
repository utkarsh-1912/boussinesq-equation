const find = document.getElementById('find');
const groups = [...document.querySelectorAll('.group')];

find.addEventListener('input', () => {
  const words = find.value.toLowerCase().split(/[\s,]+/).filter(Boolean);
  let shown = 0;
  for (const group of groups) {
    let any = false;
    for (const item of group.querySelectorAll('li')) {
      const match = words.every((w) => item.dataset.text.includes(w));
      item.hidden = !match;
      if (match) { any = true; shown += 1; }
    }
    group.hidden = !any;
  }
  document.getElementById('none').hidden = shown > 0;
});
