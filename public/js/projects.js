import { el } from './dom.js';
import { projects, saveProjects, savedList, saveList, SOIL, newLayer, newId, restore } from './saved.js';

const { units: UNITS } = JSON.parse(document.getElementById('data').textContent);
const $ = (id) => document.getElementById(id);
let list = projects();
const unfolded = new Set();
const note = (text) => { $('note').textContent = text; };
function keep() { if (!saveProjects(list)) note('This browser would not save the change. Its storage may be full or blocked.'); }

const day = (at) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const small = (label, name, onclick) => el('button', { type: 'button', class: 'quiet', 'aria-label': `${label} ${name}`, onclick }, label);

/** Swaps the unit system of a project, converting what was typed. */
function convert(p, to) {
  const turn = (text, q) => (String(text).trim() === '' || !Number.isFinite(Number(text)) ? text : String(Number((Number(text) * Number(UNITS[q][p.units].factor) / Number(UNITS[q][to].factor)).toPrecision(6))));
  p.dw = turn(p.dw, 'length');
  p.layers.forEach((l) => SOIL.forEach(([k, , q]) => { if (UNITS[q][p.units].factor !== UNITS[q][to].factor) l[k] = turn(l[k], q); }));
  p.units = to;
}

function box(label, q, p, get, set) {
  const unit = q && UNITS[q][p.units].label, input = el('input', { type: 'text', 'aria-label': unit ? `${label} (${unit})` : label, autocomplete: 'off', maxlength: q ? 60 : 40, inputmode: q ? 'decimal' : 'text' });
  const check = () => input.setAttribute('aria-invalid', String(Boolean(q) && input.value.trim() !== '' && !Number.isFinite(Number(input.value))));
  input.value = get();
  check();
  input.addEventListener('input', () => { set(input.value); check(); keep(); });
  return el('label', { class: 'field' }, el('span', { class: 'name' }, label), el('span', { class: 'box' }, input, unit && el('span', { class: 'unit' }, unit)));
}

function soil(p) {
  const units = el('select', { onchange: () => { convert(p, units.value); keep(); show(); } }, el('option', { value: 'si' }, 'Metric'), el('option', { value: 'us' }, 'Imperial'));
  units.value = p.units;
  const d = el('details', { class: 'fold', ontoggle: () => { if (d.open) unfolded.add(p.id); else unfolded.delete(p.id); } },
    el('summary', {}, `Soil and water${p.layers.length ? `, ${p.layers.length} layer${p.layers.length > 1 ? 's' : ''}` : ''}`),
    el('p', { class: 'hint' }, 'From the ground down. Fill in what you know and leave the rest blank.'),
    el('div', { class: 'cells' }, box('Depth to water table', 'length', p, () => p.dw, (v) => { p.dw = v; }), el('label', { class: 'field' }, el('span', { class: 'name' }, 'Units'), el('span', { class: 'box' }, units))),
    ...p.layers.map((l, i) => {
      const kind = el('select', { onchange: () => { l.soil = kind.value; keep(); } }, el('option', { value: 'clay' }, 'Clay'), el('option', { value: 'sand' }, 'Sand'));
      kind.value = l.soil;
      return el('div', { class: 'row', role: 'group', 'aria-label': `Layer ${i + 1}` },
        el('div', { class: 'row-top' }, el('b', {}, `Layer ${i + 1}`), small('Remove', `layer ${i + 1}`, () => { p.layers.splice(i, 1); keep(); show(); })),
        el('div', { class: 'cells' }, box('Name', null, p, () => l.name, (v) => { l.name = v; }), el('label', { class: 'field' }, el('span', { class: 'name' }, 'Soil'), el('span', { class: 'box' }, kind)),
          ...SOIL.map(([k, label, q]) => box(label, q, p, () => l[k], (v) => { l[k] = v; }))));
    }),
    p.layers.length < 20 && el('button', { type: 'button', class: 'add', onclick: () => { p.layers.push(newLayer()); keep(); show(); document.querySelector(`#p${p.id} .row:last-of-type input`)?.focus(); } }, 'Add layer'));
  d.open = unfolded.has(p.id);
  return d;
}

function calculation(s) {
  const change = (fn) => { const all = savedList(); fn(all, all.findIndex((x) => x.id === s.id)); if (!saveList(all)) note('This browser would not save the change.'); show(); };
  const move = el('select', { 'aria-label': `Project for ${s.name}`, onchange: () => change((all, i) => { all[i].project = Number(move.value) || undefined; }) },
    el('option', { value: '' }, 'No project'), ...list.map((p) => el('option', { value: p.id }, p.name)));
  move.value = list.some((p) => p.id === s.project) ? s.project : '';
  return el('li', {}, el('div', {}, el('a', { href: s.url }, s.name), el('p', { class: 'hint' }, `${s.title}, ${day(s.at)}`)), move,
    small('Rename', s.name, () => { const name = prompt('New name', s.name)?.trim(); if (name) change((all, i) => { all[i].name = name.slice(0, 80); }); }),
    small('Duplicate', s.name, () => change((all, i) => all.splice(i + 1, 0, { ...all[i], id: newId(), name: `${s.name} copy`.slice(0, 80), at: new Date().toISOString() }))),
    small('Delete', s.name, () => { if (confirm(`Delete “${s.name}”?`)) change((all, i) => all.splice(i, 1)); }));
}

function show() {
  const words = $('find').value.toLowerCase().split(/\s+/).filter(Boolean), has = (text) => words.every((w) => text.toLowerCase().includes(w));
  const saved = savedList(), known = new Set(list.map((p) => p.id));
  const cards = list.map((p) => {
    const all = saved.filter((s) => s.project === p.id), whole = has(`${p.name} ${p.layers.map((l) => l.name).join(' ')}`), calcs = whole ? all : all.filter((s) => has(`${p.name} ${s.name} ${s.title}`));
    if (!whole && !calcs.length) return null;
    const name = el('input', { type: 'text', class: 'title', 'aria-label': 'Project name', maxlength: 80, autocomplete: 'off' });
    name.value = p.name;
    name.addEventListener('change', () => { p.name = name.value.trim() || 'Project'; keep(); show(); });
    return el('section', { class: 'panel', id: `p${p.id}`, 'aria-label': p.name },
      el('div', { class: 'panel-top' }, name, el('div', { class: 'tools' },
        small('Duplicate', p.name, () => {
          const id = newId(), copies = all.map((s, i) => ({ ...s, id: id + 1 + i, project: id }));
          list = [{ ...structuredClone(p), id, name: `${p.name} copy`.slice(0, 80) }, ...list]; keep(); saveList([...copies, ...savedList()]); show();
        }),
        small('Delete', p.name, () => {
          if (!confirm(`Delete “${p.name}” and its soil layers? Its ${all.length} calculation${all.length === 1 ? '' : 's'} will be kept under “Not in a project”.`)) return;
          list = list.filter((x) => x !== p); keep(); saveList(savedList().map((s) => (s.project === p.id ? { ...s, project: undefined } : s))); show(); $('new').focus();
        }))),
      soil(p), el('h3', {}, 'Calculations'),
      calcs.length ? el('ul', { class: 'calcs' }, ...calcs.map(calculation)) : el('p', { class: 'hint' }, 'None yet. Save one from any calculator and choose this project.'));
  }).filter(Boolean);
  const loose = saved.filter((s) => !known.has(s.project) && has(`${s.name} ${s.title}`));
  if (loose.length) cards.push(el('section', { class: 'panel', 'aria-labelledby': 'loose' }, el('h2', { id: 'loose' }, 'Not in a project'), el('ul', { class: 'calcs' }, ...loose.map(calculation))));
  $('projects').replaceChildren(...cards);
  $('empty').hidden = Boolean(list.length || saved.length);
  $('none').hidden = !words.length || cards.length > 0;
}

$('new').addEventListener('click', () => {
  const p = { id: newId(), name: `Project ${list.length + 1}`, units: localStorageUnits(), dw: '', layers: [newLayer()] };
  $('find').value = '';
  list = [p, ...list]; unfolded.add(p.id); keep(); show();
  document.querySelector(`#p${p.id} .title`).select();
});
function localStorageUnits() { try { return localStorage.getItem('units') === 'us' ? 'us' : 'si'; } catch { return 'si'; } }
$('find').addEventListener('input', show);
$('backup').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ app: 'CiviLITE projects', projects: list, saved: savedList() }, null, 1)], { type: 'application/json' }));
  el('a', { href: url, download: `civilite-projects-${new Date().toISOString().slice(0, 10)}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  note('Backup saved. Workspace drawings are not in it. Use Save file in the workspace for those.');
});
$('open-backup').addEventListener('click', () => $('backup-file').click());
$('backup-file').addEventListener('change', async (e) => {
  const [file] = e.target.files;
  e.target.value = '';
  if (!file) return;
  try {
    if (file.size > 5e6) throw new Error('large');
    const [a, b] = restore(await file.text());
    list = projects(); show();
    note(`Added ${a} project${a === 1 ? '' : 's'} and ${b} calculation${b === 1 ? '' : 's'}.`);
  } catch (err) { note(err.message === 'full' ? 'This browser has no room for that backup.' : 'That file is not a CiviLITE backup.'); }
});
// Another tab may have changed the lists.
addEventListener('storage', (e) => { if (e.key === 'projects' || e.key === 'saved') { list = projects(); show(); } });
show();
