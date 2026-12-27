// One search box for the whole app: Ctrl K, or the magnifier.
import { el } from './dom.js';
import { projects, savedList, drawings, activeId, openProject } from './saved.js';

const $ = (id) => document.getElementById(id);
const box = $('search'), input = $('search-text'), list = $('search-list');
const catalogue = JSON.parse($('catalogue').textContent);
let at = 0;

function items() {
  const own = projects(), names = new Map(own.map((p) => [p.id, p.name])), open = activeId();
  const item = (kind, title, more, url, project, mine) => el('li', { role: 'option', 'data-url': url, 'data-more': more, 'data-project': project }, el('span', mine ? { 'data-own': '' } : {}, title), el('span', { class: 'kind' }, kind));
  const first = (l) => [...l].sort((a, b) => (b.project === open) - (a.project === open));
  return [
    ...own.map((p) => item('Project', p.name, p.info.client, '/project', p.id, true)),
    ...first(savedList()).map((s) => item('Calculation', s.name, `${s.title} ${names.get(s.project) ?? ''}`, `${s.url}&calc=${s.id}`, names.has(s.project) ? s.project : undefined, true)),
    ...first(drawings()).map((d) => item('Drawing', d.name, names.get(d.project) ?? '', `/section?drawing=${d.id}`, names.has(d.project) ? d.project : undefined, true)),
    ...catalogue.flatMap(([group, all]) => all.map(([id, title, summary]) => item('Calculator', title, `${group} ${summary}`, `/calculators/${id}`))),
    ...[['Section workspace', '/section'], ['All projects', '/projects'], ['Methods and sources', '/methods']].map(([t, u]) => item('Page', t, '', u)),
  ];
}
const shown = () => [...list.children].filter((n) => !n.hidden);
function mark(i) {
  const all = shown();
  at = all.length ? (i + all.length) % all.length : 0;
  [...list.children].forEach((n, k) => { n.id = `found-${k}`; n.setAttribute('aria-selected', String(n === all[at])); });
  if (all.length) { input.setAttribute('aria-activedescendant', all[at].id); all[at].scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
}
function filter() {
  const words = input.value.toLowerCase().split(/[\s,]+/).filter(Boolean);
  // The text on the page may be in another language, so both are searched.
  for (const n of list.children) n.hidden = !words.every((w) => `${n.textContent} ${n.dataset.more} ${n.dataset.url}`.toLowerCase().includes(w));
  $('search-none').hidden = shown().length > 0;
  mark(0);
}
function go(n) {
  if (!n) return;
  if (n.dataset.project) openProject(Number(n.dataset.project));
  box.close();
  if (n.dataset.url === '/project' && location.pathname === '/project') location.hash = 'overview'; else location.assign(n.dataset.url);
}
export function openSearch(only = '') {
  if (box.open) return;
  list.replaceChildren(...items().filter((n) => !only || n.lastChild.textContent === only));
  input.value = '';
  box.showModal();
  input.focus();
  filter();
}
input.addEventListener('input', filter);
input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') mark(at + 1); else if (e.key === 'ArrowUp') mark(at - 1); else if (e.key === 'Enter' && !e.isComposing) go(shown()[at]); else return;
  e.preventDefault();
});
list.addEventListener('click', (e) => go(e.target.closest('li')));
$('search-open').addEventListener('click', () => openSearch());
addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!document.querySelector('dialog[open]')) openSearch(); } });
let began = false;
const outside = (e) => { const r = box.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
addEventListener('pointerdown', (e) => { began = box.open && outside(e); }, true);
addEventListener('click', (e) => { if (box.open && began && outside(e)) box.close(); began = false; }, true);
