import { el } from './dom.js';
import { projects, saveProjects, savedList, saveList, SOIL, newLayer, newId, restore } from './saved.js';

import { call, sync, upload } from './cloud.js';

const { units: UNITS, accounts: ONLINE } = JSON.parse(document.getElementById('data').textContent);
const $ = (id) => document.getElementById(id);
let list = projects();
const unfolded = new Set();
const note = (text) => { $('note').textContent = text; };
function keep() { if (!saveProjects(list)) note('This browser would not save the change. Its storage may be full or blocked.'); later(); }

// ---- Projects in an account ----------------------------------------------------
let me = null, timer = 0, state = '';
/** Sends changes a moment after the last one. */
function later() { if (!me || !projects().some((p) => p.cloud)) return; clearTimeout(timer); timer = setTimeout(step, 1200); }
async function step() {
  if (!me || document.hidden) return;
  const before = JSON.stringify([projects(), savedList()]);
  try {
    const notes = await sync();
    state = 'Up to date';
    if (notes.length) note(notes.join(' '));
  } catch (e) { state = e.status === 0 ? 'Offline. Changes will be sent later.' : e.message; if (e.status === 401) { me = null; note('You were signed out. Sign in again to send your changes.'); } }
  const now = JSON.stringify([projects(), savedList()]), versions = (t) => JSON.parse(t)[0].map((p) => ({ ...p, cloud: p.cloud && { id: p.cloud.id, role: p.cloud.role } }));
  list = merge(projects());
  const same = JSON.stringify([versions(before), JSON.parse(before)[1]]) === JSON.stringify([versions(now), JSON.parse(now)[1]]);
  if (!same) show();
  document.querySelectorAll('.cloud-state').forEach((n) => { n.textContent = state; });
}
/** Keeps the objects that the boxes on the page write to, so typing during a sync is not lost. */
function merge(fresh) { return fresh.map((p) => { const own = list.find((x) => x.id === p.id); if (!own) return p; const cloud = p.cloud; Object.keys(own).forEach((k) => { if (k !== 'layers') delete own[k]; }); const layers = own.layers; Object.assign(own, p); if (JSON.stringify(layers) === JSON.stringify(p.layers)) own.layers = layers; if (cloud) own.cloud = cloud; return own; }); }
const attempt = async (fn) => { try { await fn(); } catch (e) { note(e.message); } };

function cloudBar(p) {
  if (!ONLINE) return null;
  if (!me) return p.cloud ? el('p', { class: 'hint' }, 'In an account. ', el('a', { href: '/account' }, 'Sign in'), ' to send and receive changes.') : null;
  if (!p.cloud) return el('div', { class: 'cloud' }, small('Keep in my account', p.name, () => attempt(async () => { await upload(p); list = projects(); show(); note(`“${p.name}” is now in your account. You can invite people to it.`); })));
  const { role, id } = p.cloud, out = el('div', { class: 'people' });
  const people = () => attempt(async () => {
    const all = await call('GET', `shared/${id}/people`), WHAT = { owner: 'Owner', editor: 'Can change', viewer: 'Can look' };
    out.replaceChildren(el('ul', { class: 'calcs' }, ...all.map((x) => el('li', {}, el('span', { 'data-own': '' }, x.name), el('span', { class: 'hint' }, WHAT[x.role]), role === 'owner' && x.role !== 'owner' && small('Remove', x.name, () => attempt(async () => { await call('POST', `shared/${id}/remove`, { name: x.name }); await people(); }))))),
      role === 'owner' && el('div', { class: 'bar' }, ...[['editor', 'Invite to change'], ['viewer', 'Invite to look']].map(([kind, label]) => el('button', { type: 'button', class: 'outline', onclick: () => attempt(async () => {
        const { code, days } = await call('POST', `shared/${id}/invite`, { role: kind }), address = `${location.origin}/projects#join=${code}`;
        const box = el('input', { type: 'text', readonly: '', 'aria-label': 'Invitation link', class: 'invite' }); box.value = address;
        out.querySelector('.invite')?.remove(); out.append(box); box.select();
        try { await navigator.clipboard.writeText(address); note(`Invitation link copied. It works for ${days} days, for anyone who has it.`); } catch { note(`Copy the link below. It works for ${days} days, for anyone who has it.`); }
      }) }, label)), small('End open invitations', `to ${p.name}`, () => attempt(async () => { await call('POST', `shared/${id}/end-invites`); out.querySelector('.invite')?.remove(); note('Links that were sent out no longer work.'); }))));
  });
  return el('div', { class: 'cloud' }, el('span', { class: 'badge' }, role === 'viewer' ? 'Shared, you can look' : 'In your account'), el('span', { class: 'hint cloud-state', role: 'status' }, state), small('People', `in ${p.name}`, people),
    role === 'owner' ? small('Stop sharing', p.name, () => confirm(`Take “${p.name}” out of your account? Everyone else loses access to it online. A copy stays in this browser.`) && attempt(async () => { await call('DELETE', `shared/${id}`); await step(); show(); }))
      : small('Leave', p.name, () => confirm(`Leave “${p.name}”? A copy stays in this browser.`) && attempt(async () => { await call('POST', `shared/${id}/leave`); await step(); show(); })), out);
}
async function connect() {
  if (!ONLINE) return;
  const code = /^#join=([\w-]+)$/.exec(location.hash)?.[1];
  if (code) { history.replaceState(null, '', location.pathname); try { sessionStorage.setItem('join', code); } catch { /* asked again below */ } }
  try { me = (await call('GET', 'account')).name; } catch { return; }
  $('account-link').textContent = me ? 'Account' : 'Sign in';
  let join = code;
  try { join = sessionStorage.getItem('join'); } catch { /* use the one from the address */ }
  if (join && !me) note('You were invited to a project. Sign in or create an account, and it will open here.');
  if (join && me) { try { sessionStorage.removeItem('join'); } catch { /* nothing kept */ } await attempt(async () => { await call('POST', 'shared/join', { code: join }); note('You joined the project.'); }); }
  await step(); show();
  setInterval(step, 30000);
  addEventListener('visibilitychange', step);
}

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
  const change = (fn) => { const all = savedList(); fn(all, all.findIndex((x) => x.id === s.id)); if (!saveList(all)) note('This browser would not save the change.'); later(); show(); };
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
    const card = el('section', { class: 'panel', id: `p${p.id}`, 'aria-label': p.name },
      el('div', { class: 'panel-top' }, name, el('div', { class: 'tools' },
        small('Duplicate', p.name, () => {
          const id = newId(), copies = all.map((s, i) => ({ ...s, id: id + 1 + i, project: id }));
          const { cloud, ...own } = structuredClone(p);
          list = [{ ...own, id, name: `${p.name} copy`.slice(0, 80) }, ...list]; keep(); saveList([...copies, ...savedList()]); show();
        }),
        !p.cloud && small('Delete', p.name, () => {
          if (!confirm(`Delete “${p.name}” and its soil layers? Its ${all.length} calculation${all.length === 1 ? '' : 's'} will be kept under “Not in a project”.`)) return;
          list = list.filter((x) => x !== p); keep(); saveList(savedList().map((s) => (s.project === p.id ? { ...s, project: undefined } : s))); show(); $('new').focus();
        }))),
      cloudBar(p), soil(p), el('h3', {}, 'Calculations'),
      calcs.length ? el('ul', { class: 'calcs' }, ...calcs.map(calculation)) : el('p', { class: 'hint' }, 'None yet. Save one from any calculator and choose this project.'));
    if (p.cloud?.role === 'viewer') card.querySelectorAll('.title, .fold input, .fold select, .fold button, .calcs select, .calcs .quiet').forEach((n) => { n.disabled = true; });
    return card;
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
  const url = URL.createObjectURL(new Blob([JSON.stringify({ app: 'CiviLITE projects', projects: list.map(({ cloud, ...p }) => p), saved: savedList() }, null, 1)], { type: 'application/json' }));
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
connect();
