import { el } from './dom.js';
import { savedList, saveList, projects, activeId, recent, starred } from './saved.js';
import { startButtons } from './starter.js';
import { projectCard } from './cards.js';

startButtons((text) => { document.getElementById('note').textContent = text; });
function showOwn() {
  const open = activeId(), list = projects().sort((a, b) => (b.id === open) - (a.id === open));
  document.getElementById('own').hidden = !list.length;
  document.getElementById('own-list').replaceChildren(...list.slice(0, 4).map((p) => projectCard(p)));
}
showOwn();
addEventListener('project', showOwn);

// Favourites first, then the ones used lately.
const titles = new Map([...document.querySelectorAll('.cards a')].map((a) => [a.getAttribute('href').split('/').pop(), a.textContent]));
const stars = starred().filter((id) => titles.has(id)), used = recent().filter((id) => titles.has(id) && !stars.includes(id));
document.getElementById('quick').hidden = !stars.length && !used.length;
document.getElementById('quick-list').replaceChildren(...[...stars, ...used].map((id) => el('li', {}, el('a', { href: `/calculators/${id}` }, stars.includes(id) && el('span', { 'aria-label': 'Favourite: ' }, '★ '), titles.get(id)))));

function showSaved() {
  // Work inside a project is reached through the project.
  const inside = new Set(projects().map((p) => p.id)), list = savedList().filter((s) => !inside.has(s.project));
  document.getElementById('saved').hidden = !list.length;
  document.getElementById('saved-list').replaceChildren(...list.slice(0, 6).map((s) => el('li', {},
    el('a', { href: `${s.url}&calc=${s.id}`, 'data-own': '' }, s.name),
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

const filter = () => {
  const words = find.value.toLowerCase().split(/[\s,]+/).filter(Boolean);
  let shown = 0;
  for (const group of groups) {
    let any = false;
    for (const item of group.querySelectorAll('li')) {
      const match = words.every((w) => item.dataset.text.includes(w) || item.textContent.toLowerCase().includes(w));
      item.hidden = !match;
      if (match) { any = true; shown += 1; }
    }
    group.hidden = !any;
  }
  document.getElementById('none').hidden = shown > 0;
  for (const part of document.querySelectorAll('.flows, #quick-list, #quick-title')) part.hidden = words.length > 0;
};
find.addEventListener('input', filter);
// A search may have hidden the group being jumped to.
document.getElementById('jump').addEventListener('click', (e) => { if (e.target.closest('a') && find.value) { find.value = ''; filter(); } });
