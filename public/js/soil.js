import { el } from './dom.js';
import { projects, activeId, SOIL } from './saved.js';

const LAYER = new Set(SOIL.map(([k]) => k));
const THICK = new Set(['consolidation', 'vertical-drains']); // where H is the thickness of the soil layer
const takes = (calc, f) => (f.id === 'layers' ? true : f.id === 'dw' || f.id === 'soil' || (LAYER.has(f.id) && f.id !== 'h')
  || (f.id === 'H' && THICK.has(calc.id)) || (calc.id === 'consolidation' && ['s0', 'sp'].includes(f.id)) || (calc.id === 'spt' && f.id === 'sv'));
const factor = (units, q, system) => Number(units[q][system].factor);

/** Effective vertical stress at the middle of a layer, in kPa, or null when a value above it is missing. */
export function midStress(project, index, units) {
  const si = (text, q) => (String(text).trim() === '' ? NaN : Number(text) * factor(units, q, project.units));
  const water = si(project.dw, 'length');
  let top = 0, sum = 0;
  for (let i = 0; i <= index; i++) {
    const l = project.layers[i], h = si(l.h, 'length') * (i === index ? 0.5 : 1), dry = Math.max(0, Math.min(h, water - top));
    sum += (dry ? dry * si(l.g, 'unitWeight') : 0) + (h > dry ? (h - dry) * (si(l.gsat, 'unitWeight') - 9.81) : 0);
    top += h;
  }
  return Number.isFinite(sum) && Number.isFinite(water) && sum > 0 ? sum : null;
}

/** The inputs of `calc` that a project layer can fill, as text in the units on screen. */
export function soilValues(calc, project, index, units, system) {
  const put = (text, q) => {
    if (String(text).trim() === '' || !Number.isFinite(Number(text))) return '';
    const a = factor(units, q, project.units), b = factor(units, q, system);
    return a === b ? String(text) : String(Number((Number(text) * a / b).toPrecision(6)));
  };
  const stress = (kPa) => String(Number((kPa / factor(units, 'stress', system)).toPrecision(5)));
  const layer = project.layers[index], out = {}, s = midStress(project, index, units);
  for (const f of calc.fields.filter((x) => takes(calc, x))) {
    let v = '';
    if (f.id === 'layers') {
      v = project.layers.map((l) => Object.fromEntries(f.columns.map((c) => [c.id, c.id === 'soil' ? l.soil : put(l[c.id] ?? '', c.q)])));
    } else if (f.id === 'dw') v = put(project.dw, 'length');
    else if (f.id === 'soil') v = layer.soil;
    else if (f.id === 'H') v = put(layer.h, 'length');
    else if (f.id === 's0' || f.id === 'sv') v = s === null ? '' : stress(s);
    else if (f.id === 'sp') v = s === null || !Number(layer.ocr) ? '' : stress(s * Number(layer.ocr));
    else v = put(layer[f.id], f.q || 'ratio');
    if (v !== '' && v.length) out[f.id] = v;
  }
  return out;
}

/** The pop-up that picks a project and a layer. `use(values, from, project, layer)` receives what was found. */
export function soilPicker(calc, units, system, use) {
  const $ = (id) => document.getElementById(id), open = $('soil-open');
  const single = calc.fields.some((f) => takes(calc, f) && f.id !== 'layers' && f.id !== 'dw');
  if (!calc.fields.some((f) => takes(calc, f))) return;
  open.hidden = false;
  let list = [];
  const layers = () => {
    const p = list.find((x) => String(x.id) === $('soil-project').value);
    $('soil-layer').replaceChildren(...p.layers.map((l, i) => el('option', { value: i }, `${i + 1}. ${l.name || (l.soil === 'clay' ? 'Clay' : 'Sand')}`)));
  };
  $('soil-project').addEventListener('change', layers);
  open.addEventListener('click', () => {
    list = projects().filter((p) => p.layers.length);
    $('soil-none').hidden = list.length > 0;
    $('soil-form').hidden = !list.length;
    $('soil-pick').hidden = !single;
    if (list.length) {
      $('soil-project').replaceChildren(...list.map((p) => el('option', { value: p.id, 'data-own': '' }, p.name)));
      if (list.some((p) => p.id === activeId())) $('soil-project').value = activeId();
      layers();
    }
    $('soil-box').showModal();
  });
  $('soil-form').addEventListener('submit', () => {
    const p = list.find((x) => String(x.id) === $('soil-project').value), i = Number($('soil-layer').value) || 0;
    use(soilValues(calc, p, i, units, system()), `${p.name}${single ? `, layer ${i + 1}${p.layers[i].name ? ` (${p.layers[i].name})` : ''}` : ''}`, p, single ? p.layers[i].id : 0);
  });
}
