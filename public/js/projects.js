import { el } from './dom.js';
import { projects, saveProjects, savedList, saveList, drawings, saveDrawings, newId, restore, activeId, openProject } from './saved.js';
import { online } from './online.js';
import { startButtons } from './starter.js';
import { projectCard, day } from './cards.js';

const { accounts } = JSON.parse(document.getElementById('data').textContent);
const $ = (id) => document.getElementById(id);
const note = (text) => { $('note').textContent = text; };
const cloud = online(accounts, note, () => show());
const small = (label, name, onclick) => el('button', { type: 'button', class: 'quiet', 'aria-label': `${label} ${name}`, onclick }, label);
const kept = (...ok) => { if (ok.includes(false)) note('This browser would not save the change. Its storage may be full or blocked.'); cloud.later(); show(); };

function copy(p) {
  const id = newId(), { cloud: from, ...own } = structuredClone(p);
  kept(saveProjects([{ ...own, id, name: `${p.name} copy`.slice(0, 80) }, ...projects()]),
    saveList([...savedList().filter((s) => s.project === p.id).map((s, i) => ({ ...s, id: id + 1 + i, project: id })), ...savedList()]),
    saveDrawings([...drawings().filter((d) => d.project === p.id).map((d, i) => ({ ...d, id: id + 600 + i, project: id })), ...drawings()]));
}
function remove(p) {
  if (!confirm(`Delete “${p.name}” and its soil layers? Its calculations and drawings will be kept under “Not in a project”.`)) return;
  const free = (list) => list.map((x) => (x.project === p.id ? { ...x, project: undefined, link: undefined } : x));
  if (activeId() === p.id) openProject(0);
  kept(saveProjects(projects().filter((x) => x.id !== p.id)), saveList(free(savedList())), saveDrawings(free(drawings())));
  $('new').focus();
}
/** A calculation or drawing without a project, which can be moved into one. */
function loose(x, list, save, url, title) {
  const change = (fn) => { const all = list(); fn(all, all.findIndex((y) => y.id === x.id)); kept(save(all)); };
  const move = el('select', { 'aria-label': `Project for ${x.name}`, onchange: () => change((all, i) => { all[i].project = Number(move.value) || undefined; }) },
    el('option', { value: '' }, 'No project'), ...projects().filter((p) => p.cloud?.role !== 'viewer').map((p) => el('option', { value: p.id, 'data-own': '' }, p.name)));
  return el('li', {}, el('div', {}, el('a', { href: url, 'data-own': '' }, x.name), el('p', { class: 'hint' }, el('span', {}, title), `, ${day(x.at)}`)), move,
    small('Delete', x.name, () => { if (confirm(`Delete “${x.name}”?`)) change((all, i) => all.splice(i, 1)); }));
}
function show() {
  const words = $('find').value.toLowerCase().split(/\s+/).filter(Boolean), has = (text) => words.every((w) => text.toLowerCase().includes(w));
  const list = projects(), known = new Set(list.map((p) => p.id)), saved = savedList(), plans = drawings();
  const text = (p) => [p.name, ...Object.values(p.info), ...p.layers.map((l) => l.name), ...saved.filter((s) => s.project === p.id).map((s) => `${s.name} ${s.title}`), ...plans.filter((d) => d.project === p.id).map((d) => d.name)].join(' ');
  const cards = list.filter((p) => has(text(p))).map((p) => projectCard(p, small('Duplicate', p.name, () => copy(p)), !p.cloud && small('Delete', p.name, () => remove(p))));
  const rest = [...saved.filter((s) => !known.has(s.project) && has(`${s.name} ${s.title}`)).map((s) => loose(s, savedList, saveList, `${s.url}&calc=${s.id}`, s.title)),
    ...plans.filter((d) => !known.has(d.project) && has(d.name)).map((d) => loose(d, drawings, saveDrawings, `/section?drawing=${d.id}`, 'Section drawing'))];
  $('projects').replaceChildren(...cards);
  $('loose').hidden = !rest.length;
  $('loose-list').replaceChildren(...rest);
  $('empty').hidden = Boolean(list.length || saved.length || plans.length);
  $('none').hidden = !words.length || cards.length + rest.length > 0;
}

startButtons(note);
$('find').addEventListener('input', show);
$('backup').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ app: 'CiviLITE projects', projects: projects().map(({ cloud: c, ...p }) => p), saved: savedList(), drawings: drawings() }, null, 1)], { type: 'application/json' }));
  el('a', { href: url, download: `civilite-projects-${new Date().toISOString().slice(0, 10)}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  note('Backup saved, with every project, calculation and project drawing.');
});
$('open-backup').addEventListener('click', () => $('backup-file').click());
$('backup-file').addEventListener('change', async (e) => {
  const [file] = e.target.files;
  e.target.value = '';
  if (!file) return;
  try {
    if (file.size > 5e6) throw new Error('large');
    const [a, b, c] = restore(await file.text()), many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    dispatchEvent(new Event('project')); show();
    note(`Added ${many(a, 'project')}, ${many(b, 'calculation')} and ${many(c, 'drawing')}.`);
  } catch (err) { note(err.message === 'full' ? 'This browser has no room for that backup.' : 'That file is not a CiviLITE backup.'); }
});
// Another tab may have changed the lists.
addEventListener('storage', (e) => { if (['projects', 'saved', 'drawings'].includes(e.key)) show(); });
show();
cloud.connect();
