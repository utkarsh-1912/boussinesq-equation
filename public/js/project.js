// The hub of one project: overview, ground, calculations, drawings and report.
import { el, symbol, typeset, arrive } from './dom.js';
import { projects, saveProjects, savedList, saveList, drawings, saveDrawings, activeId, activeProject, SOIL, newLayer, newId } from './saved.js';
import { online } from './online.js';
import { day } from './cards.js';
import { column, section } from './thumb.js';
import { catalogue, calculatorOf, inputsOf, drift, rework } from './linked.js';
import { showLoader, hideLoader } from './loader.js';
import { ask } from './ask.js';
import { reportLogo } from './logo.js';
import { openSearch } from './search.js';
import { blank } from './section/model.mjs';

const { units: UNITS, accounts } = JSON.parse(document.getElementById('data').textContent);
const $ = (id) => document.getElementById(id);
const VIEWS = { overview, ground, calculations, drawings: plans, report };
let p = activeProject(), calcs = null, drawn = '';
const note = (text) => { $('note').textContent = text; $('note').hidden = !text; };
const NO_ROOM = 'This browser would not save the change. Its storage may be full or blocked.';
const fixed = () => p.cloud?.role === 'viewer';
const mine = () => savedList().filter((s) => s.project === p.id);
const sheets = () => drawings().filter((d) => d.project === p.id);
const cloud = online(accounts, note, () => {
  const fresh = activeProject(), bare = (x) => JSON.stringify({ ...x, cloud: x?.cloud && [x.cloud.id, x.cloud.role] });
  // What is on screen is only rebuilt when something in it is different, so typing is not interrupted.
  if (fresh && p && bare(fresh) === bare(p) && drawn === shot()) { p.cloud = fresh.cloud; if (!p.cloud) delete p.cloud; freshBar(); return; }
  p = fresh; show();
});
const shot = () => JSON.stringify([p && mine(), p && sheets(), p?.cloud?.id]);
/** Saves the project as edited here, without touching what the account sync has noted on it. */
function keep() {
  const list = projects(), i = list.findIndex((x) => x.id === p.id);
  if (i < 0) return;
  p.cloud = list[i].cloud;
  if (!p.cloud) delete p.cloud;
  list[i] = p;
  if (!saveProjects(list)) note(NO_ROOM);
  dispatchEvent(new Event('kept'));
  cloud.later();
}
const button = (label, name, onclick, kind = 'quiet') => el('button', { type: 'button', class: kind, 'aria-label': name ? `${label} ${name}` : null, onclick, disabled: fixed() }, label);
const heading = (title, ...tools) => el('div', { class: 'view-top' }, el('h2', {}, title), el('div', { class: 'bar' }, ...tools));
const verdict = (ok, words) => el('span', { class: ok ? 'verdict ok' : 'verdict low' }, words);

// ---- Where each calculation stands ------------------------------------------------
/** Soil values of a calculation that no longer match the project. */
function moved(s) { const calc = calcs?.get(calculatorOf(s)); return calc ? drift(calc, s, p, UNITS) : {}; }
const behind = (s) => { const d = moved(s); return d === null || Object.keys(d).length > 0; };
const short = (r) => el('span', {}, el('span', { class: 'num' }, r.value), r.unit && ` ${r.unit}`);
async function update(list) {
  let done = 0;
  showLoader('Updating calculations');
  const wrong = [];
  for (const s of list) {
    const d = moved(s);
    if (d === null) { wrong.push(`${s.name}: its soil layer was removed. Open it and choose another.`); continue; }
    try {
      const next = await rework(calcs.get(calculatorOf(s)), s, d), all = savedList(), i = all.findIndex((x) => x.id === s.id);
      if (i >= 0) { all[i] = next; if (!saveList(all)) throw new Error(NO_ROOM); }
      done++;
    } catch (e) { wrong.push(`${s.name}: ${e.message}`); }
  }
  hideLoader();
  note([done && `${done} calculation${done === 1 ? '' : 's'} worked out again with the project’s ground.`, ...wrong].filter(Boolean).join(' '));
  cloud.later(); show();
}
/** Older saved work has no answer kept with it. It is worked out once. */
async function complete() {
  const id = p?.id, todo = p && calcs ? mine().filter((s) => !s.result && calcs.has(calculatorOf(s))).slice(0, 40) : [];
  for (const s of todo) {
    try { const next = await rework(calcs.get(calculatorOf(s)), s), all = savedList(), i = all.findIndex((x) => x.id === s.id); if (i >= 0) { all[i] = { ...all[i], result: next.result }; saveList(all); } } catch { /* shown without an answer */ }
  }
  if (todo.length && p?.id === id) show();
}

// ---- Overview ----------------------------------------------------------------------
function text(label, value, set, more = {}) {
  const input = el(more.long ? 'textarea' : 'input', { ...(more.long ? { rows: 3 } : { type: 'text' }), maxlength: more.long ? 1000 : 80, autocomplete: 'off', disabled: fixed(), ...more.attrs });
  input.value = value;
  input.addEventListener('input', () => { set(input.value); keep(); });
  return el('label', { class: 'field' }, el('span', { class: 'name' }, label), el('span', { class: 'box' }, input));
}
const freshBar = () => document.querySelector('.cloud-bar')?.replaceChildren(cloud.bar(p) ?? '');
const sharing = () => el('div', { class: 'cloud-bar' }, cloud.bar(p) ?? '');
function overview() {
  const list = mine(), sheet = sheets(), low = list.filter((s) => s.result?.ok === false), old = list.filter(behind), weak = sheet.filter((d) => d.result && d.result.F < d.result.target);
  const layers = p.layers.filter((l) => l.h !== '').length, picture = column(p, UNITS.length[p.units].label);
  const tile = (n, label, to, bad) => el('a', { class: bad && n ? 'tile bad' : 'tile', href: `#${to}` }, el('b', {}, String(n)), el('span', {}, label));
  const step = (done, title, words, to) => el('li', { class: done ? 'done' : '' }, el('a', { href: to }, el('b', {}, title)), el('span', { class: 'hint' }, words));
  const name = el('input', { type: 'text', class: 'title', 'aria-label': 'Project name', maxlength: 80, autocomplete: 'off', disabled: fixed() });
  name.value = p.name;
  name.addEventListener('change', () => { p.name = name.value.trim() || 'Project'; name.value = p.name; keep(); freshBar(); $('project-title').textContent = p.name; dispatchEvent(new Event('project')); });
  return [name, sharing(),
    el('div', { class: 'tiles' }, tile(layers, 'Soil layers', 'ground'), tile(list.length, 'Calculations', 'calculations'), tile(sheet.length, 'Drawings', 'drawings'), tile(low.length + weak.length, 'Below a limit', 'calculations', true), tile(old.length, 'Out of date', 'calculations', true)),
    el('div', { class: 'hub' },
      el('div', { class: 'hub-main' },
        low.length + weak.length + old.length > 0 && el('section', { class: 'panel', 'aria-labelledby': 'attention' }, el('h3', { id: 'attention' }, 'Needs attention'), el('ul', { class: 'attention' },
          ...low.map((s) => el('li', {}, el('a', { href: `${s.url}&calc=${s.id}`, 'data-own': '' }, s.name), ...s.result.checks.filter((c) => !c.ok).slice(0, 3).map((c) => el('span', {}, el('span', {}, c.label), ' ', verdict(false, c.text))))),
          ...weak.map((d) => el('li', {}, el('a', { href: `/section?drawing=${d.id}`, 'data-own': '' }, d.name), el('span', {}, el('span', {}, 'Factor of safety'), ` ${d.result.F.toFixed(2)} `, verdict(false, `Below ${d.result.target}`)))),
          ...old.map((s) => el('li', {}, el('a', { href: `${s.url}&calc=${s.id}`, 'data-own': '' }, s.name), el('span', {}, 'The ground has changed since this was worked out.'), button('Update', s.name, () => update([s]), 'outline')))))
        || null,
        el('section', { class: 'panel', 'aria-labelledby': 'steps' }, el('h3', { id: 'steps' }, 'Steps'), el('ol', { class: 'steps' },
          step(layers > 0, 'Describe the ground', 'Enter each soil layer once, with the water table.', '#ground'), step(list.length > 0, 'Add calculations', 'Each one can take its soil from the ground here.', '#calculations'),
          step(sheet.length > 0, 'Draw a section', 'Check slopes, settlement and movement on a drawing.', '#drawings'), step(false, 'Print the report', 'One document with the ground, results, working and drawings.', '#report'))),
        el('section', { class: 'panel', 'aria-labelledby': 'details' }, el('h3', { id: 'details' }, 'Project details'), el('div', { class: 'cells' },
          text('Client', p.info.client, (v) => { p.info.client = v; }), text('Project number', p.info.number, (v) => { p.info.number = v; }), text('Prepared by', p.info.author, (v) => { p.info.author = v; })),
        text('Notes', p.info.notes, (v) => { p.info.notes = v; }, { long: true }), el('p', { class: 'hint' }, 'These appear on the report.'))),
      el('section', { class: 'panel', 'aria-labelledby': 'column' }, el('h3', { id: 'column' }, 'Ground'), picture ?? el('p', { class: 'hint' }, 'Enter layer thicknesses to see the soil column here.'), el('p', {}, el('a', { href: '#ground' }, 'Edit the ground'))))];
}

// ---- Ground -------------------------------------------------------------------------
/** Swaps the unit system of the project, converting what was typed. */
function convert(to) {
  const turn = (v, q) => (String(v).trim() === '' || !Number.isFinite(Number(v)) ? v : String(Number((Number(v) * Number(UNITS[q][p.units].factor) / Number(UNITS[q][to].factor)).toPrecision(6))));
  p.dw = turn(p.dw, 'length');
  p.layers.forEach((l) => SOIL.forEach(([k, , q]) => { if (UNITS[q][p.units].factor !== UNITS[q][to].factor) l[k] = turn(l[k], q); }));
  p.units = to;
}
function box(label, q, get, set) {
  const unit = q && UNITS[q][p.units].label, input = el('input', { type: 'text', 'aria-label': unit ? `${label} (${unit})` : label, autocomplete: 'off', maxlength: q ? 60 : 40, inputmode: q ? 'decimal' : 'text', disabled: fixed() });
  const check = () => input.setAttribute('aria-invalid', String(Boolean(q) && input.value.trim() !== '' && !(Number(input.value) >= 0)));
  input.value = get();
  check();
  input.addEventListener('input', () => { set(input.value); check(); keep(); });
  return el('label', { class: 'field' }, el('span', { class: 'name' }, label), el('span', { class: 'box' }, input, unit && el('span', { class: 'unit' }, unit)));
}
const choice = (label, options, value, set) => {
  const s = el('select', { onchange: () => set(s.value), disabled: fixed() }, ...options.map(([v, t]) => el('option', { value: v }, t)));
  s.value = value;
  return el('label', { class: 'field' }, el('span', { class: 'name' }, label), el('span', { class: 'box' }, s));
};
function ground() {
  const picture = el('div', { id: 'column-now' }), paint = () => picture.replaceChildren(column(p, UNITS.length[p.units].label, { height: 460 }) ?? el('p', { class: 'hint' }, 'Enter layer thicknesses to see the soil column here.'));
  const banner = el('div', {}), tell = () => {
    const old = mine().filter(behind);
    banner.replaceChildren(old.length ? el('p', { class: 'alert' }, el('b', {}, String(old.length)), ' ', el('span', {}, 'calculations use older ground values.'), ' ', button('Update them all', '', () => update(old), 'outline')) : '');
  };
  paint(); tell();
  ground.follow = () => { paint(); tell(); };
  const again = () => { keep(); show(); };
  const row = (l, i) => {
    const swap = (to) => { [p.layers[i], p.layers[to]] = [p.layers[to], p.layers[i]]; again(); };
    return el('div', { class: 'row', role: 'group', 'aria-label': `Layer ${i + 1}` },
      el('div', { class: 'row-top' }, el('b', {}, `Layer ${i + 1}`), el('span', {}, i > 0 && button('Move up', `layer ${i + 1}`, () => swap(i - 1)), i < p.layers.length - 1 && button('Move down', `layer ${i + 1}`, () => swap(i + 1)), button('Remove', `layer ${i + 1}`, () => { p.layers.splice(i, 1); again(); }))),
      el('div', { class: 'cells' }, box('Name', null, () => l.name, (v) => { l.name = v; }), choice('Soil', [['clay', 'Clay'], ['sand', 'Sand']], l.soil, (v) => { l.soil = v; again(); }), ...SOIL.map(([k, label, q]) => box(label, q, () => l[k], (v) => { l[k] = v; }))));
  };
  return [heading('Ground'), sharing(), el('p', { class: 'hint lead' }, 'From the ground down. Fill in what you know and leave the rest blank. Calculations and drawings take their soil from here.'), banner,
    el('div', { class: 'hub' }, el('div', { class: 'hub-main soils' },
      el('div', { class: 'cells' }, box('Depth to water table', 'length', () => p.dw, (v) => { p.dw = v; }), choice('Units', [['si', 'Metric'], ['us', 'Imperial']], p.units, (v) => { convert(v); again(); })),
      ...p.layers.map(row),
      p.layers.length < 20 && button('Add layer', '', () => { p.layers.push(newLayer()); again(); document.querySelector('.soils .row:last-of-type input')?.focus(); }, 'add')),
    el('section', { class: 'panel stay', 'aria-label': 'Soil column' }, picture))];
}
addEventListener('kept', () => { if (location.hash === '#ground') ground.follow?.(); });

// ---- Calculations -------------------------------------------------------------------
function calculations() {
  const list = mine(), old = list.filter(behind);
  const change = (s, fn) => { const all = savedList(); fn(all, all.findIndex((x) => x.id === s.id)); if (!saveList(all)) note(NO_ROOM); cloud.later(); show(); };
  const others = projects().filter((x) => x.id !== p.id && x.cloud?.role !== 'viewer');
  const row = (s) => {
    const d = moved(s), old1 = d === null || Object.keys(d).length > 0;
    const move = others.length > 0 && el('select', { 'aria-label': `Move ${s.name}`, disabled: fixed(), onchange: () => change(s, (all, i) => { all[i] = { ...all[i], project: Number(move.value), link: undefined }; }) }, el('option', { value: '' }, 'Move to'), ...others.map((x) => el('option', { value: x.id, 'data-own': '' }, x.name)));
    return el('tr', {},
      el('th', { scope: 'row' }, el('a', { href: `${s.url}&calc=${s.id}`, 'data-own': '' }, s.name), el('span', { class: 'hint' }, el('span', {}, s.title), `, ${day(s.at)}`)),
      el('td', { 'data-label': 'Result' }, s.result ? el('span', { class: 'answer' }, el('span', { class: 'hint' }, s.result.label), short(s.result)) : '–'),
      el('td', { 'data-label': 'Checks' }, s.result?.ok == null ? el('span', { class: 'hint' }, 'No limit to check') : verdict(s.result.ok, s.result.ok ? 'All met' : s.result.checks.find((c) => !c.ok).text)),
      el('td', { 'data-label': 'Ground' }, !s.link ? el('span', { class: 'hint' }, 'Typed in') : old1 ? el('span', { class: 'answer' }, verdict(false, 'Out of date'), button('Update', s.name, () => update([s]), 'outline')) : verdict(true, 'Follows the project')),
      el('td', { class: 'row-tools' }, button('Rename', s.name, () => { const name = prompt('New name', s.name)?.trim(); if (name) change(s, (all, i) => { all[i].name = name.slice(0, 80); }); }),
        button('Duplicate', s.name, () => change(s, (all, i) => all.splice(i + 1, 0, { ...all[i], id: newId(), name: `${s.name} copy`.slice(0, 80), at: new Date().toISOString() }))),
        button('Delete', s.name, () => { if (confirm(`Delete “${s.name}”?`)) change(s, (all, i) => all.splice(i, 1)); }), move));
  };
  return [heading('Calculations', old.length > 0 && button('Update all out of date', '', () => update(old), 'outline'), button('Add calculation', '', () => openSearch('Calculator'), 'main')),
    list.length ? el('div', { class: 'panel' }, el('table', { class: 'register' }, el('thead', {}, el('tr', {}, ...['Calculation', 'Result', 'Checks', 'Ground', ''].map((h) => (h ? el('th', { scope: 'col' }, h) : el('td', {}))))), el('tbody', {}, ...list.map(row))))
      : el('div', { class: 'panel centred' }, el('h3', {}, 'No calculations yet'), el('p', {}, 'Choose a calculator, fill its soil from this project, then press Save. Its result and checks are listed here.'), button('Add calculation', '', () => openSearch('Calculator'), 'outline'))];
}

// ---- Drawings -------------------------------------------------------------------------
function plans() {
  const change = (d, fn) => { const all = drawings(); fn(all, all.findIndex((x) => x.id === d.id)); if (!saveDrawings(all)) note(NO_ROOM); cloud.later(); show(); };
  const add = button('New drawing', '', () => {
    const id = newId(), m = blank();
    if (saveDrawings([{ id, project: p.id, name: `Section ${sheets().length + 1}`, at: new Date().toISOString(), data: m }, ...drawings()])) location.assign(`/section?drawing=${id}`); else note(NO_ROOM);
  }, 'main');
  const card = (d) => el('li', { class: 'project-card' }, el('div', { class: 'thumb' }, section(d.data) ?? el('p', { class: 'hint' }, 'Nothing drawn yet')),
    el('h3', {}, el('a', { href: `/section?drawing=${d.id}`, 'data-own': '' }, d.name)),
    el('p', {}, d.result ? el('span', {}, el('span', {}, 'Factor of safety'), ` ${d.result.F.toFixed(2)} `, verdict(d.result.F >= d.result.target, d.result.F >= d.result.target ? `Meets ${d.result.target}` : `Below ${d.result.target}`)) : el('span', { class: 'hint' }, 'Not calculated yet')),
    el('div', { class: 'card-tools' }, button('Rename', d.name, () => { const name = prompt('New name', d.name)?.trim(); if (name) change(d, (all, i) => { all[i].name = name.slice(0, 60); all[i].data.name = all[i].name; }); }),
      button('Duplicate', d.name, () => change(d, (all, i) => all.splice(i + 1, 0, { ...structuredClone(all[i]), id: newId(), name: `${d.name} copy`.slice(0, 60) }))),
      button('Delete', d.name, () => { if (confirm(`Delete “${d.name}”?`)) change(d, (all, i) => all.splice(i, 1)); })));
  const list = sheets();
  return [heading('Drawings', add), list.length ? el('ul', { class: 'project-cards' }, ...list.map(card)) : el('div', { class: 'panel centred' }, el('h3', {}, 'No drawings yet'), el('p', {}, 'Draw the ground in section, then check slopes, settlement, water flow and movement.'))];
}

// ---- Report ----------------------------------------------------------------------------
const left = new Set(); // parts taken out of the report
let detail = true;
function report() {
  const paper = el('article', { class: 'paper', 'aria-label': 'Report' }), list = mine(), sheet = sheets();
  const pick = (id, label, own) => { const c = el('input', { type: 'checkbox', onchange: () => { if (c.checked) left.delete(id); else left.add(id); compose(paper); } }); c.checked = !left.has(id); return el('label', { class: 'tick-box' }, c, el('span', own ? { 'data-own': '' } : {}, label)); };
  const all = el('input', { type: 'checkbox', onchange: () => { detail = all.checked; compose(paper); } });
  all.checked = detail;
  compose(paper);
  const go = el('button', { type: 'button', class: 'main', id: 'print-report', onclick: () => print() }, 'Print or save as PDF');
  return [heading('Report', go), el('div', { class: 'hub flip' },
    el('section', { class: 'panel stay no-print', 'aria-labelledby': 'contents' }, el('h3', { id: 'contents' }, 'What to include'), pick('ground', 'Ground'), el('label', { class: 'tick-box' }, all, el('span', {}, 'Working and assumptions')),
      list.length > 0 && el('h4', {}, 'Calculations'), ...list.map((s) => pick(s.id, s.name, true)), sheet.length > 0 && el('h4', {}, 'Drawings'), ...sheet.map((d) => pick(d.id, d.name, true)),
      el('p', { class: 'hint' }, 'Client, number and names come from Project details on the overview.')), paper)];
}
let round = 0;
async function compose(paper) {
  const turn = ++round, list = mine().filter((s) => !left.has(s.id)), sheet = sheets().filter((d) => !left.has(d.id));
  paper.setAttribute('aria-busy', 'true');
  let answers;
  try { calcs = await catalogue(); } catch (e) { paper.replaceChildren(el('p', { class: 'alert' }, e.message)); return; }
  answers = await Promise.all(list.map(async (s) => { const calc = calcs.get(calculatorOf(s)), body = calc && inputsOf(calc, s); try { return calc && { calc, body, ...(await ask(calc.id, body)) }; } catch { return null; } }));
  if (turn !== round) return;
  const unit = (q, system) => UNITS[q || 'ratio'][system].label, cell = (k, v) => v && el('div', {}, el('dt', {}, k), el('dd', { 'data-own': '' }, v));
  const table = (head, rows, cls = 'compare') => el('table', { class: cls }, el('thead', {}, el('tr', {}, ...head.map((h) => el('th', { scope: 'col' }, h)))), el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c, i) => el(i ? 'td' : 'th', i ? {} : { scope: 'row' }, c))))));
  const has = SOIL.filter(([k]) => p.layers.some((l) => l[k] !== '')), wide = has.length > 6 ? [has.slice(0, 6), has.slice(6)] : [has];
  let n = 0;
  const part = (title, ...kids) => el('section', {}, el('h3', {}, `${++n}. `, el('span', {}, title)), ...kids.filter(Boolean));
  const value = (r) => `${r.approx || r.value}${r.unit ? ` ${r.unit}` : ''}`, lines = (rows) => el('table', { class: 'values' }, el('tbody', {}, ...rows.map((r) => el('tr', {}, el('th', { scope: 'row' }, el('span', {}, r.label), r.symbol && ' ', r.symbol && symbol(r.symbol), r.formula && typeset(el('span', { class: 'how' }, `= ${r.formula}`))), el('td', {}, el('span', { class: 'num' }, value(r)), r.check && verdict(r.check.ok, r.check.text))))));
  const inputRows = ({ calc, body }) => calc.fields.filter((f) => body.inputs[f.id] !== undefined && body.inputs[f.id] !== '').flatMap((f) => {
    const say = (g, v) => (g.type === 'select' ? g.options.find((o) => o.value === v)?.label ?? v : `${v} ${unit(g.q, body.units)}`.trim());
    if (f.type !== 'table') return [{ label: f.label, symbol: f.symbol, value: say(f, body.inputs[f.id]) }];
    return body.inputs[f.id].map((row, i) => ({ label: `${f.rowName[0].toUpperCase()}${f.rowName.slice(1)} ${i + 1}`, value: f.columns.filter((c) => (row[c.id] ?? '') !== '').map((c) => `${c.label}: ${say(c, row[c.id])}`).join('; ') }));
  });
  const old = list.filter(behind);
  paper.replaceChildren(...[
    el('header', {}, reportLogo() && el('img', { class: 'paper-logo', src: reportLogo(), alt: '' }), el('h2', { 'data-own': '' }, p.name), el('p', {}, 'Geotechnical report'), el('dl', { class: 'title-block' }, ...[cell('Client', p.info.client), cell('Project number', p.info.number), cell('Prepared by', p.info.author), cell('Date', day(new Date()))].filter(Boolean)), p.info.notes && el('p', { 'data-own': '', class: 'notes' }, p.info.notes)),
    old.length > 0 && el('p', { class: 'alert' }, el('span', {}, 'The ground has changed since this was worked out.'), ' ', el('span', { 'data-own': '' }, old.map((s) => s.name).join(', '))),
    !left.has('ground') && p.layers.some((l) => l.h !== '') && part('Ground', el('div', { class: 'with-column' }, column(p, UNITS.length[p.units].label, { height: 260 }), el('p', {}, el('span', {}, 'Depth to water table'), `: ${p.dw === '' ? '–' : `${p.dw} ${unit('length', p.units)}`}`)),
      ...wide.map((cols) => table(['Layer', ...cols.map(([, label, q]) => `${label}${unit(q, p.units) ? ` (${unit(q, p.units)})` : ''}`)], p.layers.map((l, i) => [el('span', l.name ? { 'data-own': '' } : {}, `${i + 1}. ${l.name || (l.soil === 'clay' ? 'Clay' : 'Sand')}`), ...cols.map(([k]) => l[k] || '–')])))),
    list.length > 0 && part('Summary of results', table(['Calculation', 'Result', 'Checks'], list.map((s) => [el('span', { 'data-own': '' }, s.name), s.result ? el('span', {}, el('span', {}, s.result.label), `: ${s.result.value} ${s.result.unit}`) : '–', s.result?.checks.length ? el('span', {}, ...s.result.checks.map((c) => el('span', { class: 'check-line' }, el('span', {}, c.label), ' ', verdict(c.ok, c.text)))) : '–']))),
    ...list.map((s, i) => { const a = answers[i]; return part(el('span', { 'data-own': '' }, s.name), el('p', { class: 'hint' }, a?.calc.title ?? s.title), !a?.ok ? el('p', { class: 'alert' }, a?.body?.error ?? 'This could not be worked out. Open it and check its inputs.') : null, ...(a?.ok ? [
      el('h4', {}, 'Inputs'), lines(inputRows({ calc: a.calc, body: inputsOf(a.calc, s) })), el('h4', {}, 'Results'), lines(a.body.results), ...a.body.notes.map((t) => el('p', { class: 'alert' }, t)),
      ...(detail ? [el('h4', {}, 'Working'), typeset(el('p', { class: 'formula' }, a.calc.formula)), lines(a.body.working), el('h4', {}, 'Assumptions and sources'), el('ul', { class: 'bullets' }, ...a.calc.assumptions.map((t) => typeset(el('li', {}, t)))), el('p', { class: 'hint' }, a.calc.sources.join('; '))] : [])] : [])); }),
    sheet.length > 0 && part('Section drawings', ...sheet.map((d) => el('figure', {}, section(d.data, { width: 640, height: 280 }) ?? '', el('figcaption', {}, el('span', { 'data-own': '' }, d.name), d.result && `: ${d.result.F.toFixed(2)} `, d.result && verdict(d.result.F >= d.result.target, d.result.F >= d.result.target ? `Meets ${d.result.target}` : `Below ${d.result.target}`), d.result?.stage && ` (${d.result.stage})`)))),
    el('footer', {}, el('p', { class: 'hint' }, 'Made with CiviLITE. For study and preliminary checks: a qualified engineer should confirm it with site data and the local code.'))].filter(Boolean));
  paper.removeAttribute('aria-busy');
}

// ---- Showing a view ------------------------------------------------------------------
function show(moving = false) {
  $('no-project').hidden = Boolean(p);
  $('viewer').hidden = !p || !fixed();
  const name = location.hash.slice(1), view = VIEWS[name] ? name : 'overview';
  $('project-title').textContent = p?.name ?? 'Project';
  document.title = `${p?.name ?? 'Project'} | CiviLITE`;
  $('view').replaceChildren(...(p ? VIEWS[view]() : []).filter(Boolean));
  drawn = shot();
  if (moving) { scrollTo(0, 0); $('view').focus({ preventScroll: true }); arrive($('view')); }
}
addEventListener('hashchange', () => { note(''); show(true); });
addEventListener('project', () => { if (p?.id === activeId() && p.name === activeProject()?.name) return; p = activeProject(); show(true); complete(); });
addEventListener('storage', (e) => { if (['projects', 'saved', 'drawings'].includes(e.key) && !document.activeElement?.matches('input, textarea')) { p = activeProject(); show(); } });
show();
if (p && new URLSearchParams(location.search).has('new')) { history.replaceState(null, '', '/project'); document.querySelector('.title')?.select(); }
cloud.connect();
catalogue().then((all) => { calcs = all; if (p && !document.activeElement?.matches('input, textarea')) show(); return complete(); }).catch((e) => note(e.message));
