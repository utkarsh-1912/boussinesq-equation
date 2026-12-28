import { el, symbol, typeset, arrive } from './dom.js';
import { renderCharts } from './charts.js';
import { startDrawing } from './drawing.js';
import { showLoader, hideLoader } from './loader.js';
import { savedList, saveList, projects, writable, activeId, openProject, noteRecent, starred, star, newId } from './saved.js';
import { summarise } from './linked.js';
import { soilPicker } from './soil.js';
import { ask } from './ask.js';
import { OURS, reportLogo } from './logo.js';

const { calc, units: UNITS, limits } = JSON.parse(document.getElementById('data').textContent);
const $ = (id) => document.getElementById(id);
const form = $('form');
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* settings last for this page only */ } },
};

// `live` turns on at the first calculation; until then the page shows inputs only.
let opened = null; // the saved calculation this page was opened from
const state = { live: false, units: 'si', decimals: limits.defaultDecimals, values: {}, errors: {}, output: null };
const touched = new Set();

// ---- Units -------------------------------------------------------------
const unit = (q, system = state.units) => UNITS[q || 'ratio'][system];
// Remembers what was typed before a conversion, so switching back restores it exactly.
const typed = new Map();
function convert(text, q, from, to, path) {
  const a = unit(q, from), b = unit(q, to);
  if (a.factor === b.factor || String(text).trim() === '' || !Number.isFinite(Number(text))) return text;
  const before = typed.get(path);
  if (before && before.system === to && before.shown === text) { typed.delete(path); return before.text; }
  const shown = String(Number((Number(text) * Number(a.factor) / Number(b.factor)).toPrecision(6)));
  typed.set(path, { system: from, text, shown });
  return shown;
}
function convertAll(from, to) {
  for (const f of calc.fields) {
    if (f.type === 'select') continue;
    if (f.type === 'table') {
      state.values[f.id].forEach((row, i) => f.columns.filter((c) => c.type !== 'select')
        .forEach((c) => { row[c.id] = convert(row[c.id] ?? '', c.q, from, to, `${f.id}.${i}.${c.id}`); }));
    } else state.values[f.id] = convert(state.values[f.id], f.q, from, to, f.id);
  }
}

// ---- Starting values: defaults, then saved settings, then the address --------
const example = () => Object.fromEntries(calc.fields.map((f) => [f.id, structuredClone(f.def)]));
const blankRow = (f) => Object.fromEntries(f.columns.map((c) => [c.id, c.type === 'select' ? c.def : '']));
// Site data starts empty. Choices and standard values under "More options" start filled in.
const blank = () => Object.fromEntries(calc.fields.map((f) => [f.id,
  f.type === 'table' ? [blankRow(f)] : f.type === 'select' || f.more ? f.def : '']));
function start() {
  const url = new URLSearchParams(location.search);
  state.values = blank();
  opened = savedList().find((s) => s.id === Number(url.get('calc'))) ?? null;
  const units = url.get('units') || store.get('units');
  if (units === 'us') { convertAll('si', 'us'); state.units = 'us'; }
  const saved = url.get('dp') ?? store.get('decimals');
  if (saved !== null && /^\d+$/.test(saved) && Number(saved) <= limits.maxDecimals) state.decimals = Number(saved);
  for (const f of calc.fields) {
    const v = url.get(f.id);
    if (v === null) continue;
    state.live = true;
    if (f.type !== 'table') { state.values[f.id] = v.slice(0, 60); continue; }
    try {
      const rows = JSON.parse(v);
      if (Array.isArray(rows) && rows.length) {
        state.values[f.id] = rows.slice(0, limits.maxRows).map((r) => Object.fromEntries(f.columns.map((c) => [c.id, String(r?.[c.id] ?? '')])));
      }
    } catch { /* a damaged link falls back to the defaults */ }
  }
  if (url.has('from')) {
    // Arrived with one value passed on from another calculator; the rest is still to fill in.
    state.live = false;
    $('from').textContent = `Filled in from ${url.get('from').slice(0, 60)}. Add the other values.`;
    $('from').hidden = false;
  }
  form.elements._units.value = state.units;
  $('decimals').value = state.decimals;
}
function address(here = false) {
  const url = new URLSearchParams();
  for (const f of calc.fields) if (shown(f, state.values)) url.set(f.id, f.type === 'table' ? JSON.stringify(state.values[f.id]) : state.values[f.id]);
  url.set('units', state.units);
  url.set('dp', state.decimals);
  if (here && opened) url.set('calc', opened.id);
  return `${location.pathname}?${url}`;
}

// ---- Form ----------------------------------------------------------------
const shown = (f, values) => !f.showIf || Object.entries(f.showIf).every(([k, v]) => [].concat(v).includes(values[k]));

function control(f, value, path, label, onchange) {
  const id = `f-${path.replaceAll('.', '-')}`;
  if (f.type === 'select') {
    const node = el('select', { id, 'data-path': path, 'aria-label': label, onchange: (e) => onchange(e.target.value, true) },
      ...f.options.map((o) => el('option', { value: o.value }, o.label)));
    node.value = value;
    return node;
  }
  const node = el('input', {
    id, type: 'text', inputmode: 'decimal', autocomplete: 'off', maxlength: 60, 'data-path': path, 'aria-label': label,
    placeholder: f.optional ? 'Optional' : `e.g. ${convert(f.type === undefined && f.def ? f.def : '1', f.q, 'si', state.units, '')}`,
    'aria-describedby': `${id}-error`, oninput: (e) => onchange(e.target.value, false),
  });
  node.value = value ?? '';
  return node;
}
const errorSlot = (path) => el('p', { class: 'error', id: `f-${path.replaceAll('.', '-')}-error`, 'data-error': path, hidden: true });

function fieldNode(f) {
  const id = `f-${f.id}`;
  const set = (v, rebuild) => { state.values[f.id] = v; if (rebuild) buildForm(); schedule(); };
  const u = unit(f.q).label;
  return el('div', { class: 'field' },
    el('div', { class: 'label' }, el('label', { for: id }, f.label, f.symbol && ' ', f.symbol && symbol(f.symbol)), infoButton(f)),
    el('div', { class: 'box' }, control(f, state.values[f.id], f.id, null, set), f.type !== 'select' && u && el('span', { class: 'unit' }, u)),
    errorSlot(f.id));
}

function tableNode(f) {
  const rows = state.values[f.id];
  const change = (fn, focus) => {
    fn(); typed.clear(); touched.clear(); buildForm(); schedule();
    document.querySelector(focus)?.focus();
  };
  return el('fieldset', { class: 'rows' }, el('legend', {}, f.label), errorSlot(f.id),
    ...rows.map((row, i) => el('div', { class: 'row', role: 'group', 'aria-label': `${f.rowName} ${i + 1}` },
      el('div', { class: 'row-top' }, el('b', {}, `${f.rowName[0].toUpperCase()}${f.rowName.slice(1)} ${i + 1}`),
        rows.length > 1 && el('button', { type: 'button', class: 'quiet', 'aria-label': `Remove ${f.rowName} ${i + 1}`, onclick: () => change(() => rows.splice(i, 1), `[data-add="${f.id}"]`) }, 'Remove')),
      el('div', { class: 'cells' }, ...f.columns.filter((c) => shown(c, row)).map((c) => {
        const path = `${f.id}.${i}.${c.id}`;
        const u = c.type === 'select' ? '' : unit(c.q).label;
        return el('div', { class: 'field' }, el('div', { class: 'label' }, el('label', { for: `f-${path.replaceAll('.', '-')}` }, c.label), infoButton(c)),
          el('div', { class: 'box' }, control(c, row[c.id], path, null, (v, rebuild) => {
            row[c.id] = v;
            if (rebuild) buildForm();
            schedule();
          }), u && el('span', { class: 'unit' }, u)), errorSlot(path));
      })))),
    rows.length < limits.maxRows && el('button', {
      type: 'button', class: 'add', 'data-add': f.id,
      onclick: () => change(() => rows.push(blankRow(f)), `[data-path="${f.id}.${rows.length}.${f.columns[0].id}"]`),
    }, `Add ${f.rowName}`));
}

function buildForm() {
  const focus = document.activeElement?.dataset?.path;
  const node = (f) => (f.type === 'table' ? tableNode(f) : fieldNode(f));
  const now = calc.fields.filter((f) => shown(f, state.values));
  const more = now.filter((f) => f.more);
  const open = $('more')?.open || false;
  const plain = now.filter((f) => !f.more);
  $('fields').replaceChildren(...(calc.sections
    ? calc.sections.map((s) => [s.title, s.fields.map((id) => plain.find((f) => f.id === id)).filter(Boolean)]).filter(([, list]) => list.length)
      .map(([title, list]) => el('fieldset', { class: 'part-of' }, el('legend', {}, title), el('div', { class: 'fields' }, ...list.map(node))))
    : plain.map(node)));
  if (more.length) {
    $('fields').append(el('details', { class: 'fold more', id: 'more', open }, el('summary', {}, 'More options'), el('div', { class: 'fields' }, ...more.map(node))));
  }
  if (focus) $('fields').querySelector(`[data-path="${CSS.escape(focus)}"]`)?.focus();
  showErrors();
  drawing?.update();
}

// ---- Drawing beside the inputs ---------------------------------------------
// An input is named by its id, or by table, row and column, such as layers.0.h.
const locate = (path) => {
  const [id, i, column] = path.split('.'), f = calc.fields.find((x) => x.id === id);
  if (!column) return { f, value: state.values[id], near: state.values };
  const row = state.values[id][i];
  return { f: f?.columns.find((c) => c.id === column), value: row?.[column], near: row };
};
const lookUp = (path) => {
  const { f, value, near } = locate(path);
  const { factor, label } = unit(f.q);
  const text = String(value ?? '').trim(), n = Number(text), si = n * Number(factor);
  const known = shown(f, near) && text !== '' && Number.isFinite(n) && !(si <= f.above) && !(si < f.min) && !(si > f.max) && !(si >= f.below);
  return { known, v: known ? n : Number(f.def || 0) / Number(factor), text: `${text}${label === '°' ? '' : ' '}${label}` };
};
lookUp.has = (id) => calc.fields.some((f) => f.id === id);
lookUp.choice = (path) => { const { f, value } = locate(path); return f && (value || f.def); };
lookUp.count = (id) => state.values[id].length;
const drawing = calc.drawing && startDrawing($('drawing'), calc.drawing, lookUp, (path) => {
  const input = path && $(`f-${path.replaceAll('.', '-')}`);
  const fold = input?.closest('details');
  if (fold) fold.open = true;
  input?.focus();
  return Boolean(input);
});
form.addEventListener('focusin', (e) => drawing?.highlight(e.target.dataset.path || ''));
form.addEventListener('focusout', () => drawing?.highlight(''));

// ---- Pop-up help -----------------------------------------------------------
function infoButton(f) {
  return el('button', { type: 'button', class: 'info', 'aria-label': `About ${f.label.toLowerCase()}`, 'aria-haspopup': 'dialog', onclick: () => openInfo(f) }, 'i');
}
function openInfo(f) {
  const u = unit(f.q).label;
  const show = (n) => `${Number((n / Number(unit(f.q).factor)).toPrecision(3))}`;
  const limits = [
    f.above !== undefined && `more than ${show(f.above)}`, f.min !== undefined && `at least ${show(f.min)}`,
    f.below !== undefined && `less than ${show(f.below)}`, f.max !== undefined && `at most ${show(f.max)}`,
  ].filter(Boolean);
  const { text, typical } = f.info;
  $('info-title').replaceChildren(f.label, ...(f.symbol ? [' ', symbol(f.symbol)] : []));
  $('info-body').replaceChildren(el('p', {}, text), ...[
    typical && el('table', { class: 'values' }, el('caption', {}, `Typical values${u ? ` (${u})` : ''}`), el('tbody', {}, ...typical.map(([name, lo, hi]) => el('tr', {},
      el('th', { scope: 'row' }, name), el('td', { class: 'short' }, el('span', { class: 'num' }, show(lo) === show(hi) ? show(lo) : `${show(lo)} to ${show(hi)}`)))))),
    f.options && el('p', { class: 'hint' }, `Options: ${f.options.map((o) => o.label).join(', ')}.`),
    !f.options && el('p', { class: 'hint' }, [u ? `Enter in ${u === '°' ? 'degrees' : u === '%' ? 'percent' : u}` : 'No unit', ...limits].join(', '), f.optional ? '. You can leave this blank.' : '.'),
  ].filter(Boolean));
  $('info').showModal();
}
$('about-open').addEventListener('click', () => $('about').showModal());
// Close a pop-up on any press outside its box. The closedby attribute alone is not enough: some browsers lack it,
// and some report it without acting on it. A drag that starts inside, such as selecting text, does not close it.
for (const d of document.querySelectorAll('dialog')) {
  const outside = (e) => {
    const r = d.getBoundingClientRect();
    return e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right;
  };
  let began = false;
  addEventListener('pointerdown', (e) => { began = d.open && outside(e); }, true);
  addEventListener('click', (e) => {
    // Pressing Enter on a button also sends a click, at position 0,0, so a real press must have started outside.
    if (d.open && began && outside(e)) d.close();
    began = false;
  }, true);
}

function showErrors() {
  if ($('more')?.querySelector('[data-error]') && [...$('more').querySelectorAll('[data-error]')].some((s) => state.errors[s.dataset.error])) $('more').open = true;
  for (const slot of $('fields').querySelectorAll('[data-error]')) {
    const path = slot.dataset.error;
    const input = $('fields').querySelector(`[data-path="${CSS.escape(path)}"]`);
    // Do not complain about a number that is still being typed for the first time.
    const message = input && input === document.activeElement && !touched.has(path) ? '' : state.errors[path] || '';
    slot.textContent = message;
    slot.hidden = !message;
    if (input) input.setAttribute('aria-invalid', message ? 'true' : 'false');
  }
}
form.addEventListener('focusout', (e) => {
  if (e.target.dataset.path) { touched.add(e.target.dataset.path); setTimeout(showErrors); }
});

// ---- Calculating -----------------------------------------------------------
let timer, request;
function schedule() {
  drawing?.update();
  clearTimeout(timer);
  if (state.live) timer = setTimeout(run, 180);
}

// ---- Inputs and results as two views on a phone ---------------------------
const narrow = matchMedia('(max-width: 859px)');
function view(name) {
  $('work').dataset.view = name;
  for (const b of $('views').children) b.setAttribute('aria-pressed', String(b.dataset.view === name));
}
$('views').addEventListener('click', (e) => { if (e.target.dataset.view) view(e.target.dataset.view); });

/** `asked` is true when the person pressed Calculate, rather than a live update. */
async function run(asked = false) {
  clearTimeout(timer);
  request?.abort();
  const mine = request = new AbortController();
  $('output').setAttribute('aria-busy', 'true');
  // Pressing Calculate greys the page. While typing, only the results turn grey.
  if (asked || $('output').hidden) showLoader('Calculating', () => { mine.abort(); status('Cancelled. Press Calculate to try again.'); }); else hideLoader(true);
  let late = false;
  const limit = setTimeout(() => { late = true; mine.abort(); }, 30_000);
  try {
    const { ok, body, local } = await ask(calc.id, { inputs: state.values, units: state.units, decimals: state.decimals }, mine.signal);
    if (mine !== request || mine.signal.aborted) return;
    state.errors = body.fields || {};
    if (ok) {
      const first = !state.live || $('output').hidden;
      state.live = true;
      state.output = body;
      const appears = $('output').hidden;
      $('work').classList.remove('start');
      $('output').hidden = false;
      $('local').hidden = !local;
      history.replaceState(null, '', address(true));
      noteRecent(calc.id);
      if (asked || appears) view('results');
      render(body);
      if (appears) arrive($('output'));
      // Wide screens have room for the working beside the charts.
      if (first) $('working-fold').open = matchMedia('(min-width: 1600px)').matches;
      if (asked && (first || narrow.matches)) {
        $('results-title').focus({ preventScroll: true });
        (narrow.matches ? $('views') : $('results-title').closest('.panel')).scrollIntoView({ block: narrow.matches ? 'start' : 'nearest' });
      }
    }
    status(ok ? '' : body.error);
    showErrors();
    if (!ok && asked) $('fields').querySelector('[aria-invalid="true"]')?.focus();
  } catch (e) {
    if (late) { status('The server took too long to answer. Press Calculate to try again.'); return; }
    if (e.name === 'AbortError') return;
    status('Could not reach the server. Check your connection, then change any value to try again.');
  } finally {
    clearTimeout(limit);
    if (mine === request) { $('output').removeAttribute('aria-busy'); hideLoader(); }
  }
}
function status(message) {
  $('status').textContent = message;
  $('status').hidden = !message;
  $('output').classList.toggle('stale', Boolean(message));
  if (message) view('inputs');
  for (const id of ['save', 'keep', 'link', 'csv', 'print']) $(id).disabled = Boolean(message);
}

// ---- Results -----------------------------------------------------------
const amount = (r) => el('span', { class: 'num' }, r.value, r.approx && el('span', { class: 'approx' }, ` ≈ ${r.approx}`));
const verdict = (r) => r.check && el('span', { class: r.check.ok ? 'verdict ok' : 'verdict low' }, r.check.text);
const line = (r) => el('tr', {},
  el('th', { scope: 'row' }, r.label, r.symbol && ' ', r.symbol && symbol(r.symbol), r.formula && typeset(el('span', { class: 'how' }, `= ${r.formula}`)), r.note && typeset(el('span', { class: 'how' }, r.note))),
  el('td', { class: r.value.length > 16 ? null : 'short' }, amount(r), r.unit && el('span', { class: 'unit' }, ` ${r.unit}`), verdict(r)));

function render(out) {
  const main = out.results.find((r) => r.primary);
  $('primary').replaceChildren(
    el('p', {}, main.label, ' ', symbol(main.symbol)),
    el('p', { class: main.value.length > 16 ? 'big long' : 'big' }, amount(main), main.unit && el('span', { class: 'unit' }, ` ${main.unit}`)), verdict(main) || '');
  $('notes').replaceChildren(...out.notes.map((n) => el('p', { class: 'alert' }, n)));
  $('results').tBodies[0].replaceChildren(...out.results.filter((r) => !r.primary).map(line));
  $('working').tBodies[0].replaceChildren(...out.working.map(line));
  $('precision').hidden = out.decimals <= 6;
  renderCharts($('charts'), out.charts);
  renderNext(out);
  renderKept();
}

// ---- Passing results on ----------------------------------------------------
const catalogue = JSON.parse($('data').textContent).names;
function renderNext(out) {
  const links = calc.links.map((l) => {
    const r = out.results.find((x) => x.symbol === l.from);
    if (!r?.full) return null;
    const url = new URLSearchParams({ [l.field]: r.full, units: state.units, from: calc.title });
    return el('li', {}, el('a', { href: `/calculators/${l.to}?${url}` }, r.label.replace(/, estimate$/, ''), ' to ', catalogue[l.to]));
  }).filter(Boolean);
  $('next').hidden = !links.length;
  $('next-list').replaceChildren(...links);
}

// ---- Comparing with a kept case --------------------------------------------
let kept = null;
const describeInputs = () => {
  const out = new Map();
  const add = (f, value, prefix = '') => out.set(prefix + f.label, f.type === 'select' ? f.options.find((o) => o.value === value).label : `${value} ${unit(f.q).label}`.trim());
  for (const f of calc.fields.filter((x) => shown(x, state.values))) {
    if (f.type !== 'table') add(f, state.values[f.id]);
    else state.values[f.id].forEach((row, i) => f.columns.filter((c) => shown(c, row)).forEach((c) => add(c, row[c.id], `${f.rowName[0].toUpperCase()}${f.rowName.slice(1)} ${i + 1}: `)));
  }
  return out;
};
$('keep').addEventListener('click', () => {
  kept = { inputs: describeInputs(), results: state.output.results };
  renderKept();
  $('kept-title').focus({ preventScroll: true });
  $('kept').scrollIntoView({ block: 'nearest' });
});
$('kept-clear').addEventListener('click', () => { kept = null; renderKept(); $('keep').focus(); });
function renderKept() {
  $('kept').hidden = !kept;
  if (!kept) return;
  const now = describeInputs();
  const changed = [...new Set([...kept.inputs.keys(), ...now.keys()])].filter((k) => kept.inputs.get(k) !== now.get(k))
    .map((k) => [k, kept.inputs.get(k) || 'Not used', now.get(k) || 'Not used']);
  const text = (r) => (r ? `${r.approx || r.value}${r.unit ? ` ${r.unit}` : ''}` : 'Not given');
  const names = [...new Set([...kept.results, ...state.output.results].map((r) => r.label))];
  const results = names.map((n) => [n, text(kept.results.find((r) => r.label === n)), text(state.output.results.find((r) => r.label === n))]);
  const body = (name, rows) => el('tbody', {}, el('tr', {}, el('th', { colspan: 3, scope: 'rowgroup', class: 'part' }, name)),
    ...rows.map((r) => el('tr', {}, el('th', { scope: 'row' }, r[0]), el('td', { class: 'num' }, r[1]), el('td', { class: 'num' }, r[2]))));
  $('kept-hint').hidden = changed.length > 0;
  $('kept-table').replaceChildren(el('thead', {}, el('tr', {}, el('td', {}), el('th', { scope: 'col' }, 'Kept'), el('th', { scope: 'col' }, 'Now'))),
    ...(changed.length ? [body('Inputs that differ', changed)] : []), body('Results', results));
}

// ---- More actions ----------------------------------------------------------
const menu = $('actions-more');
menu.addEventListener('beforetoggle', (e) => {
  if (e.newState !== 'open') return;
  const r = $('actions-open').getBoundingClientRect(), WIDTH = 232, room = document.documentElement.clientWidth;
  menu.style.left = `${scrollX + Math.max(8, Math.min(r.left, room - WIDTH - 8))}px`;
  menu.style.top = `${scrollY + (r.bottom + 150 > innerHeight ? r.top - 150 : r.bottom + 4)}px`;
});
// Runs before each button's own action, so that action can move focus afterwards.
menu.addEventListener('click', () => menu.hidePopover(), true);

// ---- Settings and export -------------------------------------------------
form.addEventListener('submit', (e) => {
  e.preventDefault();
  // Pressing Calculate means every blank counts, including the one in focus.
  $('fields').querySelectorAll('[data-path]').forEach((n) => touched.add(n.dataset.path));
  run(true);
});
for (const radio of form.elements._units) {
  radio.addEventListener('change', () => {
    const next = form.elements._units.value, follows = followed();
    convertAll(state.units, next);
    follow(follows);
    state.units = next;
    store.set('units', next);
    buildForm();
    if (state.live) run();
  });
}
$('decimals').addEventListener('input', (e) => {
  const n = Number(e.target.value);
  const ok = e.target.value !== '' && Number.isInteger(n) && n >= 0 && n <= limits.maxDecimals;
  e.target.setAttribute('aria-invalid', String(!ok));
  if (!ok) return;
  state.decimals = n;
  store.set('decimals', n);
  schedule();
});
$('decimals').addEventListener('change', (e) => {
  // Settle on the nearest allowed value when leaving the box.
  const n = Math.round(Number(e.target.value));
  state.decimals = e.target.value === '' || !Number.isFinite(n) ? limits.defaultDecimals : Math.min(limits.maxDecimals, Math.max(0, n));
  e.target.value = state.decimals;
  e.target.setAttribute('aria-invalid', 'false');
  store.set('decimals', state.decimals);
  schedule();
});
function fill(values) {
  state.values = values;
  state.errors = {};
  typed.clear();
  touched.clear();
  if (state.units === 'us') convertAll('si', 'us');
}
$('reset').addEventListener('click', () => {
  request?.abort();
  clearTimeout(timer);
  fill(blank());
  opened = null; follow([]); showOpened();
  state.live = false;
  state.output = null;
  history.replaceState(null, '', location.pathname);
  kept = null;
  $('output').hidden = true;
  $('work').classList.add('start');
  view('inputs');
  status('');
  $('from').hidden = true;
  buildForm();
  arrive($('fields'));
  $('fields').querySelector('input, select')?.focus();
});
$('example').addEventListener('click', () => {
  // Keeps the choices already made, such as the kind of test.
  const chosen = Object.fromEntries(calc.fields.filter((f) => f.type === 'select').map((f) => [f.id, state.values[f.id]]));
  fill({ ...example(), ...chosen });
  buildForm();
  if (state.live) run(); else { status(''); $('calculate').focus(); }
});
// Collapsed sections are opened for the printed sheet, then put back.
let closed = [];
addEventListener('beforeprint', () => {
  closed = [...document.querySelectorAll('details.fold:not([open])')];
  closed.forEach((d) => { d.open = true; });
});
addEventListener('afterprint', () => closed.forEach((d) => { d.open = false; }));
$('link').addEventListener('click', async () => {
  const link = new URL(address(), location.href).href;
  try { await navigator.clipboard.writeText(link); } catch { prompt('Copy this link:', link); return; }
  $('action-note').textContent = 'Link copied';
  setTimeout(() => { $('action-note').textContent = ''; }, 2500);
});
const REPORT = ['project', 'client', 'number', 'revision', 'author', 'checked', 'date'];
let logo = '';
function showLogo(data) {
  logo = data;
  $('logo-image').hidden = $('logo-remove').hidden = !data;
  $('logo-ours').hidden = data === OURS;
  if (data) $('logo-image').src = data;
}
const picture = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; };
$('report-logo').addEventListener('change', async (e) => {
  const [file] = e.target.files;
  if (!file) return;
  try {
    const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
    const from = await picture(data), w = from.naturalWidth || 400, h = from.naturalHeight || 160, k = Math.min(1, 480 / w, 200 / h);
    // Kept small, so it fits in the browser's storage.
    const c = el('canvas', { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) });
    c.getContext('2d').drawImage(from, 0, 0, c.width, c.height);
    showLogo(c.toDataURL('image/png'));
    e.target.setCustomValidity('');
  } catch { e.target.value = ''; e.target.setCustomValidity('That file could not be read as an image.'); e.target.reportValidity(); e.target.setCustomValidity(''); }
});
$('logo-remove').addEventListener('click', () => { showLogo(''); $('report-logo').value = ''; $('logo-ours').focus(); });
$('logo-ours').addEventListener('click', () => { showLogo(OURS); $('report-logo').value = ''; $('logo-remove').focus(); });
/** What the boxes start with: the open project first, then the last report. The checker is not carried over, because each calculation needs its own check. */
function reportStart() {
  let last = {};
  try { last = JSON.parse(store.get('report')) || {}; } catch { /* nothing kept */ }
  const at = projects().find((x) => x.id === (opened?.project ?? activeId())), of = `${at?.id ?? 0}/${opened?.id ?? calc.id}`, again = last.of === of, alike = again || (!at && !last.at) || (at && last.project === at.name);
  const before = at ? savedList().filter((x) => x.project === at.id).map((x) => x.id).sort((a, b) => a - b) : [], place = before.includes(opened?.id) ? before.indexOf(opened.id) + 1 : before.length + 1;
  const next = at ? `${at.info.number ? `${at.info.number}-` : ''}C-${String(place).padStart(3, '0')}` : last.number?.replace(/\d+$/, (n) => String(Number(n) + 1).padStart(n.length, '0')) || 'C-001';
  return { of, at: at?.id, project: at?.name || (alike && last.project) || calc.title, client: at?.info.client || (alike && last.client) || '', number: again ? last.number : next, revision: again ? last.revision : 'A', author: at?.info.author || last.author || '', checked: again ? last.checked : '' };
}
let started = {};
$('print').addEventListener('click', () => {
  started = reportStart();
  for (const k of REPORT.slice(0, -1)) $(`report-${k}`).value = started[k] || '';
  $('report-logo').value = '';
  showLogo(reportLogo());
  const d = new Date();
  $('report-date').value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  $('report').showModal();
});
$('report-form').addEventListener('submit', () => {
  const v = Object.fromEntries(REPORT.map((k) => [k, $(`report-${k}`).value.trim()]));
  store.set('report', JSON.stringify({ ...v, date: undefined, project: v.project === calc.title ? undefined : v.project, of: started.of, at: started.at, ...(logo !== OURS && { logo: logo || 'none' }) }));
  const date = v.date && new Date(`${v.date}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  const cells = [['Project', v.project], ['Client', v.client], ['Calculation', v.number], ['Revision', v.revision], ['Prepared by', v.author], ['Checked by', v.checked], ['Date', date]].filter(([, x]) => x);
  $('report-head').replaceChildren(...[logo && el('img', { src: logo, alt: '' }), cells.length && el('dl', {}, ...cells.map(([k, x]) => el('div', {}, el('dt', {}, k), el('dd', {}, x))))].filter(Boolean));
  // Let the pop-up close before the print window takes over.
  setTimeout(print, 50);
});
// ---- Saving into a project ---------------------------------------------------
// Values taken from a project layer are remembered, so the project can tell when its ground has moved on.
let link = null; // { project, layer, values }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function followed() { return link ? Object.keys(link.values).filter((k) => same(state.values[k], link.values[k])) : []; }
function follow(fields) { if (link) link.values = Object.fromEntries(fields.map((k) => [k, structuredClone(state.values[k])])); }
const nameOf = (id) => projects().find((p) => p.id === id)?.name;
function showOpened() {
  const project = opened && nameOf(opened.project);
  $('opened').hidden = !opened;
  if (opened) $('opened').replaceChildren(el('span', {}, 'Saved calculation'), ': ', el('b', { 'data-own': '' }, opened.name), project ? el('span', {}, ' · ', el('a', { href: '/project#calculations', 'data-own': '', onclick: () => openProject(opened.project) }, project)) : '');
}
function saveBox(fresh) {
  $('save-error').hidden = true;
  const p = writable(), now = fresh ? null : opened, wanted = now ? now.project : link?.project ?? (activeId() || savedList()[0]?.project);
  $('save-name').value = now?.name ?? '';
  $('save-project').replaceChildren(el('option', { value: '' }, 'No project'), ...p.map((x) => el('option', { value: x.id, 'data-own': '' }, x.name)));
  $('save-project').value = p.some((x) => x.id === wanted) ? wanted : '';
  $('save-new').hidden = !now;
  $('save-box').showModal();
}
$('save').addEventListener('click', () => saveBox(false));
$('save-form').addEventListener('submit', (e) => {
  const name = $('save-name').value.trim() || calc.title, project = Number($('save-project').value) || undefined, all = savedList(), fields = followed();
  const at = opened && e.submitter !== $('save-new') ? all.findIndex((s) => s.id === opened.id) : -1;
  const item = { id: at < 0 ? newId() : opened.id, project, name, title: calc.title, url: address(), at: new Date().toISOString(), result: summarise(state.output),
    ...(link && link.project === project && fields.length && { link: { layer: link.layer, fields } }) };
  if (at < 0) all.unshift(item); else all[at] = item;
  if (!saveList(all)) { e.preventDefault(); $('save-error').hidden = false; return; }
  opened = item;
  history.replaceState(null, '', address(true));
  showOpened();
  $('save').textContent = 'Saved';
  setTimeout(() => { $('save').textContent = 'Save'; }, 1800);
});
$('csv').addEventListener('click', () => {
  const rows = [['Section', 'Item', 'Symbol', 'Value', 'Unit', 'Check']];
  const input = (f, value, prefix = '') => rows.push(['Input', prefix + f.label, f.symbol || '',
    f.type === 'select' ? f.options.find((o) => o.value === value).label : value, f.type === 'select' ? '' : unit(f.q).label]);
  for (const f of calc.fields.filter((x) => shown(x, state.values))) {
    if (f.type !== 'table') { input(f, state.values[f.id]); continue; }
    state.values[f.id].forEach((row, i) => f.columns.filter((c) => shown(c, row)).forEach((c) => input(c, row[c.id], `${f.rowName} ${i + 1}: `)));
  }
  for (const [name, list] of [['Result', state.output.results], ['Working', state.output.working]]) {
    for (const r of list) rows.push([name, r.label, r.symbol, r.approx || r.value, r.unit, r.check?.text || '']);
  }
  // The byte-order mark makes spreadsheets read the Greek letters correctly.
  const text = `\ufeff${rows.map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(',')).join('\r\n')}`;
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  el('a', { href: url, download: `${calc.id}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

// ---- Favourites and soil from a project ------------------------------------
const showStar = () => {
  const on = starred().includes(calc.id);
  $('star').setAttribute('aria-pressed', String(on));
  $('star').firstElementChild.textContent = on ? '★' : '☆';
};
$('star').addEventListener('click', () => { star(calc.id, !starred().includes(calc.id)); showStar(); });
showStar();
soilPicker(calc, UNITS, () => state.units, (values, from, project, layer) => {
  Object.assign(state.values, values);
  link = { project: project.id, layer, values: structuredClone(values) };
  typed.clear(); touched.clear(); state.errors = {};
  $('from').textContent = Object.keys(values).length ? `Soil filled in from ${from}.` : `${from} has none of the values this calculator needs.`;
  $('from').hidden = false;
  buildForm(); schedule();
});

document.querySelectorAll('[data-math]').forEach(typeset);
start();
if (opened?.link) { link = { project: opened.project, layer: opened.link.layer, values: {} }; follow(opened.link.fields); }
showOpened();
buildForm();
if (state.live) run();
