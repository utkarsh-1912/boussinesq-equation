import { el, symbol, typeset } from './dom.js';
import { renderCharts } from './charts.js';

const { calc, units: UNITS, limits } = JSON.parse(document.getElementById('data').textContent);
const $ = (id) => document.getElementById(id);
const form = $('form');
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* settings last for this page only */ } },
};

const state = { units: 'si', decimals: limits.defaultDecimals, values: {}, errors: {}, output: null };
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
const defaults = () => Object.fromEntries(calc.fields.map((f) => [f.id, structuredClone(f.def)]));
function start() {
  const url = new URLSearchParams(location.search);
  state.values = defaults();
  const units = url.get('units') || store.get('units');
  if (units === 'us') { convertAll('si', 'us'); state.units = 'us'; }
  const saved = url.get('dp') ?? store.get('decimals');
  if (saved !== null && /^\d+$/.test(saved) && Number(saved) <= limits.maxDecimals) state.decimals = Number(saved);
  for (const f of calc.fields) {
    const v = url.get(f.id);
    if (v === null) continue;
    if (f.type !== 'table') { state.values[f.id] = v.slice(0, 60); continue; }
    try {
      const rows = JSON.parse(v);
      if (Array.isArray(rows) && rows.length) {
        state.values[f.id] = rows.slice(0, limits.maxRows).map((r) => Object.fromEntries(f.columns.map((c) => [c.id, String(r?.[c.id] ?? '')])));
      }
    } catch { /* a damaged link falls back to the defaults */ }
  }
  form.elements._units.value = state.units;
  $('decimals').value = state.decimals;
}
function address() {
  const url = new URLSearchParams();
  for (const f of calc.fields) if (shown(f, state.values)) url.set(f.id, f.type === 'table' ? JSON.stringify(state.values[f.id]) : state.values[f.id]);
  url.set('units', state.units);
  url.set('dp', state.decimals);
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
    'aria-describedby': `${id}-error${f.help ? ` ${id}-help` : ''}`, oninput: (e) => onchange(e.target.value, false),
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
    el('label', { for: id }, f.label, f.symbol && ' ', f.symbol && symbol(f.symbol)),
    el('div', { class: 'box' }, control(f, state.values[f.id], f.id, null, set), f.type !== 'select' && u && el('span', { class: 'unit' }, u)),
    f.help && el('p', { class: 'hint', id: `${id}-help` }, f.help), errorSlot(f.id));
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
        return el('div', { class: 'field' }, el('label', { for: `f-${path.replaceAll('.', '-')}` }, c.label),
          el('div', { class: 'box' }, control(c, row[c.id], path, null, (v, rebuild) => {
            row[c.id] = v;
            if (rebuild) {
              // Newly relevant cells start from their defaults rather than blank.
              for (const o of f.columns) if (shown(o, row) && !String(row[o.id] ?? '').trim()) row[o.id] = convert(o.def, o.q, 'si', state.units, `${f.id}.${i}.${o.id}`);
              buildForm();
            }
            schedule();
          }), u && el('span', { class: 'unit' }, u)), errorSlot(path));
      })))),
    rows.length < limits.maxRows && el('button', {
      type: 'button', class: 'add', 'data-add': f.id,
      onclick: () => change(() => rows.push(Object.fromEntries(f.columns.map((c) => [c.id, c.type === 'select' ? c.def : convert(c.def, c.q, 'si', state.units, '')]))), `[data-path="${f.id}.${rows.length}.${f.columns[0].id}"]`),
    }, `Add ${f.rowName}`));
}

function buildForm() {
  const focus = document.activeElement?.dataset?.path;
  $('fields').replaceChildren(...calc.fields.filter((f) => shown(f, state.values)).map((f) => (f.type === 'table' ? tableNode(f) : fieldNode(f))));
  if (focus) $('fields').querySelector(`[data-path="${CSS.escape(focus)}"]`)?.focus();
  showErrors();
}

function showErrors() {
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
function schedule() { clearTimeout(timer); timer = setTimeout(run, 180); }

async function run() {
  clearTimeout(timer);
  request?.abort();
  const mine = request = new AbortController();
  $('output').setAttribute('aria-busy', 'true');
  try {
    const response = await fetch(`/api/calculate/${calc.id}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: mine.signal,
      body: JSON.stringify({ inputs: state.values, units: state.units, decimals: state.decimals }),
    });
    const body = await response.json();
    state.errors = body.fields || {};
    if (response.ok) {
      state.output = body;
      history.replaceState(null, '', address());
      render(body);
    }
    status(response.ok ? '' : body.error);
    showErrors();
  } catch (e) {
    if (e.name === 'AbortError') return;
    status('Could not reach the server. Check your connection, then change any value to try again.');
  } finally {
    if (mine === request) $('output').removeAttribute('aria-busy');
  }
}
function status(message) {
  $('status').textContent = message;
  $('status').hidden = !message;
  $('output').classList.toggle('stale', Boolean(message));
  for (const id of ['link', 'csv', 'print']) $(id).disabled = Boolean(message);
}

// ---- Results -----------------------------------------------------------
const amount = (r) => el('span', { class: 'num' }, r.value, r.approx && el('span', { class: 'approx' }, ` ≈ ${r.approx}`));
const line = (r) => el('tr', {},
  el('th', { scope: 'row' }, r.label, r.symbol && ' ', r.symbol && symbol(r.symbol), r.formula && typeset(el('span', { class: 'how' }, `= ${r.formula}`)), r.note && typeset(el('span', { class: 'how' }, r.note))),
  el('td', { class: r.value.length > 16 ? null : 'short' }, amount(r), r.unit && el('span', { class: 'unit' }, ` ${r.unit}`)));

function render(out) {
  const main = out.results.find((r) => r.primary);
  $('primary').replaceChildren(
    el('p', {}, main.label, ' ', symbol(main.symbol)),
    el('p', { class: main.value.length > 16 ? 'big long' : 'big' }, amount(main), main.unit && el('span', { class: 'unit' }, ` ${main.unit}`)));
  $('notes').replaceChildren(...out.notes.map((n) => el('p', { class: 'alert' }, n)));
  $('results').tBodies[0].replaceChildren(...out.results.filter((r) => !r.primary).map(line));
  $('working').tBodies[0].replaceChildren(...out.working.map(line));
  $('precision').hidden = out.decimals <= 6;
  renderCharts($('charts'), out.charts);
}

// ---- Settings and export -------------------------------------------------
form.addEventListener('submit', (e) => { e.preventDefault(); run(); });
for (const radio of form.elements._units) {
  radio.addEventListener('change', () => {
    const next = form.elements._units.value;
    convertAll(state.units, next);
    state.units = next;
    store.set('units', next);
    buildForm();
    run();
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
$('reset').addEventListener('click', () => {
  state.values = defaults();
  state.errors = {};
  typed.clear();
  touched.clear();
  if (state.units === 'us') convertAll('si', 'us');
  buildForm();
  run();
});
$('link').addEventListener('click', async () => {
  const link = new URL(address(), location.href).href;
  try { await navigator.clipboard.writeText(link); } catch { prompt('Copy this link:', link); return; }
  $('link').textContent = 'Link copied';
  setTimeout(() => { $('link').textContent = 'Copy link'; }, 1800);
});
$('print').addEventListener('click', () => print());
$('csv').addEventListener('click', () => {
  const rows = [['Section', 'Item', 'Symbol', 'Value', 'Unit']];
  const input = (f, value, prefix = '') => rows.push(['Input', prefix + f.label, f.symbol || '',
    f.type === 'select' ? f.options.find((o) => o.value === value).label : value, f.type === 'select' ? '' : unit(f.q).label]);
  for (const f of calc.fields.filter((x) => shown(x, state.values))) {
    if (f.type !== 'table') { input(f, state.values[f.id]); continue; }
    state.values[f.id].forEach((row, i) => f.columns.filter((c) => shown(c, row)).forEach((c) => input(c, row[c.id], `${f.rowName} ${i + 1}: `)));
  }
  for (const [name, list] of [['Result', state.output.results], ['Working', state.output.working]]) {
    for (const r of list) rows.push([name, r.label, r.symbol, r.approx || r.value, r.unit]);
  }
  // The byte-order mark makes spreadsheets read the Greek letters correctly.
  const text = `\ufeff${rows.map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(',')).join('\r\n')}`;
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  el('a', { href: url, download: `${calc.id}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

document.querySelectorAll('[data-math]').forEach(typeset);
start();
buildForm();
run();
