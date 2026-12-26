import { el } from './dom.js';
import { savedList, saveList } from './saved.js';

function showSaved() {
  const list = savedList();
  document.getElementById('saved').hidden = !list.length;
  document.getElementById('saved-list').replaceChildren(...list.map((s) => el('li', {},
    el('a', { href: s.url }, s.name),
    el('span', { class: 'hint' }, `${s.title}, ${new Date(s.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`),
    el('button', {
      type: 'button', class: 'quiet', 'aria-label': `Delete ${s.name}`,
      onclick: () => {
        if (!confirm(`Delete “${s.name}”?`)) return;
        saveList(savedList().filter((o) => o.id !== s.id));
        showSaved();
        document.getElementById('saved-title').focus();
      },
    }, 'Delete'))));
}
showSaved();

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
