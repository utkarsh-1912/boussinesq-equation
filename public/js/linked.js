// Calculations as part of a project: their answer in short, and whether the soil they were given is still the project's.
import { ask } from './ask.js';
import { soilValues } from './soil.js';

let loading;
/** Every calculator's inputs, units and wording. */
export const catalogue = () => (loading ??= fetch('/catalogue.json').then((r) => { if (!r.ok) throw new Error('The calculators could not be loaded.'); return r.json(); }).then((all) => new Map(all.map((c) => [c.id, c])), (e) => { loading = null; throw e; }));
export const calculatorOf = (s) => new URL(s.url, 'http://x').pathname.split('/').pop();

export function inputsOf(calc, s) {
  const q = new URL(s.url, 'http://x').searchParams, inputs = {};
  for (const f of calc.fields) {
    const v = q.get(f.id);
    if (v === null) continue;
    if (f.type === 'table') { try { inputs[f.id] = JSON.parse(v); } catch { /* left out, so it is reported as missing */ } } else inputs[f.id] = v;
  }
  return { inputs, units: q.get('units') === 'us' ? 'us' : 'si', decimals: Number(q.get('dp') ?? 5) };
}
export function urlOf(calc, { inputs, units, decimals }) {
  const q = new URLSearchParams();
  for (const f of calc.fields) if (inputs[f.id] !== undefined) q.set(f.id, f.type === 'table' ? JSON.stringify(inputs[f.id]) : inputs[f.id]);
  q.set('units', units); q.set('dp', decimals);
  return `/calculators/${calc.id}?${q}`;
}

/** The headline of an answer, and each check made in it. */
export function summarise(out) {
  const main = out.results.find((r) => r.primary) ?? out.results[0], checks = out.results.filter((r) => r.check).map((r) => ({ label: r.label, text: r.check.text, ok: r.check.ok }));
  const raw = main.approx || main.value, n = Number(raw);
  return { label: main.label, value: raw.trim() !== '' && Number.isFinite(n) ? String(Number(n.toPrecision(4))) : raw, unit: main.unit || '', ok: checks.length ? checks.every((c) => c.ok) : null, checks };
}

const alike = (a, b) => {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((row, i) => Object.keys(b[i]).every((k) => alike(row[k] ?? '', b[i][k])));
  if (String(a) === String(b)) return true;
  const x = Number(a), y = Number(b);
  return String(a).trim() !== '' && String(b).trim() !== '' && Number.isFinite(x) && Math.abs(x - y) <= 1e-5 * Math.max(Math.abs(x), Math.abs(y));
};
/** The inputs whose project value has changed since, as new values. Null when the layer is gone. */
export function drift(calc, s, project, units) {
  if (!s.link || !project) return {};
  const layer = calc.fields.some((f) => f.id === 'layers') && s.link.layer === 0 ? 0 : project.layers.findIndex((l) => l.id === s.link.layer);
  if (layer < 0 || !project.layers.length) return null;
  const { inputs, units: system } = inputsOf(calc, s), now = soilValues(calc, project, layer, units, system);
  return Object.fromEntries(s.link.fields.filter((k) => now[k] !== undefined && !alike(inputs[k] ?? '', now[k])).map((k) => [k, now[k]]));
}
/** Works a calculation out again, with other inputs if given. Throws a sentence when it cannot. */
export async function rework(calc, s, changes = {}) {
  const body = inputsOf(calc, s);
  Object.assign(body.inputs, changes);
  const { ok, body: out } = await ask(calc.id, body);
  if (!ok) throw new Error(out.error);
  return { ...s, url: urlOf(calc, body), result: summarise(out), at: Object.keys(changes).length ? new Date().toISOString() : s.at };
}
