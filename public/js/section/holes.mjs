// Boreholes: reading AGS 4 and CSV files, and joining the logs into layer lines.
// A borehole is { name, x, level, water, strata: [{ name, base }], spt: [[depth, N]] }. Depths are metres below its level.
import { heightAt } from './engine.mjs';
import { addSoil } from './model.mjs';

export const MAX_HOLES = 60;
const LIMIT = 'Up to 60 boreholes can be on one section. Export only the ones near your line.';
const r3 = (v) => Number(v.toFixed(3));
const number = (t) => { const s = String(t ?? '').trim(); return s !== '' && Number.isFinite(Number(s)) ? Number(s) : null; };
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Split delimited text into rows. Quotes are doubled inside a quoted value, and a quoted value may hold line breaks. */
export function rows(text, mark = ',') {
  const out = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false; continue; }
    if (c === '"' && !cell.trim()) { cell = ''; quoted = true; }
    else if (c === mark) { out.at(-1).push(cell.trim()); cell = ''; }
    else if (c === '\n') { out.at(-1).push(cell.trim()); cell = ''; out.push([]); }
    else if (c !== '\r') cell += c;
  }
  out.at(-1).push(cell.trim());
  return out.filter((r) => r.some(Boolean));
}

/** "Firm brown sandy CLAY with gravel" becomes "Firm clay": the main soil is in capitals, by long habit in logs. */
export function shortName(text) {
  const main = /\b[A-Z]{4,}(?:\s+(?:AND|and)\s+[A-Z]{4,})?\b/.exec(text)?.[0].toLowerCase();
  if (!main) return text.trim().slice(0, 60) || 'Unnamed soil';
  const state = /\b(?:very |extremely )?(?:soft|firm|stiff|hard|loose|medium dense|dense|weak|strong)\b/i.exec(text)?.[0].toLowerCase();
  const all = [state, main].filter(Boolean).join(' ');
  return (all[0].toUpperCase() + all.slice(1)).slice(0, 60);
}

/** Check one log. Returns the borehole, or throws with a reason someone can act on. */
function log(name, level, layers, more) {
  if (level === null) throw new Error(`${name} has no ground level.`);
  const strata = [];
  let at = 0;
  for (const l of layers.sort((a, b) => a.top - b.top || a.base - b.base)) {
    if (l.top - at > 0.011) throw new Error(`${name} has a gap in its log from ${r3(at)} to ${r3(l.top)} m.`);
    if (at - l.top > 0.011) throw new Error(`${name} has two soils at the same depth, near ${r3(l.top)} m.`);
    if (!(l.base > at)) throw new Error(`${name} has a layer with no thickness at ${r3(l.top)} m.`);
    at = l.base;
    if (strata.length && same(strata.at(-1).name, l.name)) strata.at(-1).base = r3(at); else strata.push({ name: l.name, base: r3(at) });
  }
  if (!strata.length) throw new Error(`${name} has no soil layers.`);
  return { name, level: r3(level), strata, x: null, water: null, spt: [], ...more };
}

/** Put boreholes at distances along the straight line that fits their positions best, from west to east. */
function lineUp(list, notes) {
  const known = list.every((h) => h.at);
  if (!known || list.length < 2) {
    list.forEach((h, i) => { h.x = i * 20; });
    if (list.length > 1) notes.push('The file gives no positions for every borehole, so they are set 20 m apart. Enter the real distances.');
  } else {
    const n = list.length, mx = list.reduce((t, h) => t + h.at[0], 0) / n, my = list.reduce((t, h) => t + h.at[1], 0) / n;
    let xx = 0, yy = 0, xy = 0;
    for (const h of list) { const a = h.at[0] - mx, b = h.at[1] - my; xx += a * a; yy += b * b; xy += a * b; }
    const angle = Math.atan2(2 * xy, xx - yy) / 2, c = Math.cos(angle), s = Math.sin(angle);
    let worst = 0, who = '';
    for (const h of list) {
      const a = h.at[0] - mx, b = h.at[1] - my, off = Math.abs(b * c - a * s);
      h.x = a * c + b * s;
      if (off > worst) [worst, who] = [off, h.name];
    }
    const first = Math.min(...list.map((h) => h.x));
    for (const h of list) h.x = r3(h.x - first);
    if (worst > 1) notes.push(`The section follows the best straight line through the boreholes. ${who} is furthest from it, ${worst.toFixed(1)} m to one side.`);
  }
  for (const h of list) delete h.at;
  return list.sort((a, b) => a.x - b.x);
}

/** AGS 4 data. Returns { holes, notes }. */
export function fromAgs(text) {
  const groups = {};
  let group = null;
  if (/^\s*\uFEFF?"\*\*/.test(text)) throw new Error('This is an older AGS 3 file. Ask for AGS 4, or put the logs in a CSV file.');
  for (const r of rows(text.replace(/^\uFEFF/, ''))) {
    if (r[0] === 'GROUP') group = groups[r[1]] = { heads: [], data: [] };
    else if (r[0] === 'HEADING' && group) group.heads = r.slice(1);
    else if (r[0] === 'DATA' && group) { const { heads } = group; group.data.push(Object.fromEntries(heads.map((h, i) => [h, r[i + 1] ?? '']))); }
  }
  const get = (name) => groups[name]?.data ?? [];
  if (!get('LOCA').length) throw new Error('No boreholes were found. The file needs AGS 4 data with a LOCA group.');
  if (!get('GEOL').length) throw new Error('This file has no soil descriptions (GEOL group), so there are no layers to read.');
  const words = new Map(get('ABBR').filter((a) => a.ABBR_HDNG === 'GEOL_GEOL' && a.ABBR_DESC).map((a) => [a.ABBR_CODE, a.ABBR_DESC]));
  // One way of naming for the whole file, so that the same soil gets the same name in every borehole.
  const coded = get('GEOL').every((g) => g.GEOL_GEOL);
  const nameOf = (g) => (coded ? (words.get(g.GEOL_GEOL) ?? g.GEOL_GEOL).slice(0, 60) : shortName(g.GEOL_DESC ?? ''));
  const by = (name) => Map.groupBy ? Map.groupBy(get(name), (d) => d.LOCA_ID) : get(name).reduce((m, d) => m.set(d.LOCA_ID, [...(m.get(d.LOCA_ID) ?? []), d]), new Map());
  const [soils, strikes, rises, tests] = ['GEOL', 'WSTG', 'WSTD', 'ISPT'].map(by), holes = [], left = [], notes = [];
  for (const l of get('LOCA')) {
    const id = l.LOCA_ID || 'Unnamed';
    try {
      const layers = (soils.get(l.LOCA_ID) ?? []).map((g) => ({ top: number(g.GEOL_TOP), base: number(g.GEOL_BASE), name: nameOf(g) }));
      if (layers.some((g) => g.top === null || g.base === null)) throw new Error(`${id} has a layer without its depths.`);
      const wet = [...(strikes.get(l.LOCA_ID) ?? []).map((w) => number(w.WSTG_DPTH)), ...(rises.get(l.LOCA_ID) ?? []).map((w) => number(w.WSTD_POST))].filter((v) => v !== null && v >= 0);
      const pair = (a, b) => { const p = [number(l[a]), number(l[b])]; return p.includes(null) ? null : p; };
      holes.push(log(id.slice(0, 60), number(l.LOCA_GL), layers, {
        at: pair('LOCA_NATE', 'LOCA_NATN') ?? pair('LOCA_LOCX', 'LOCA_LOCY'), grid: pair('LOCA_NATE', 'LOCA_NATN') ? 'national' : 'local', water: wet.length ? r3(Math.min(...wet)) : null,
        spt: (tests.get(l.LOCA_ID) ?? []).map((t) => [number(t.ISPT_TOP), number(t.ISPT_NVAL)]).filter((t) => t[0] !== null && t[1] !== null).slice(0, 100),
      }));
    } catch (e) { left.push(e.message); }
  }
  if (!holes.length) throw new Error(`No borehole could be used. ${left[0]}`);
  if (holes.length > MAX_HOLES) throw new Error(LIMIT);
  if (new Set(holes.map((h) => h.grid)).size > 1) for (const h of holes) h.at = null; // two grids cannot be mixed
  for (const h of holes) delete h.grid;
  if (left.length) notes.push(`Some boreholes were left out. ${left.slice(0, 5).join(' ')}${left.length > 5 ? ` Others left out: ${left.length - 5}.` : ''}`);
  notes.push(coded ? 'Soils are named by the geology codes in the file.' : 'Soils are named from their descriptions. Give two layers the same name to join them.');
  if (holes.some((h) => h.water !== null)) notes.push('Water is the shallowest level noted while drilling. Use standpipe readings instead if you have them.');
  return { holes: lineUp(holes, notes), notes };
}

const COLUMNS = {
  name: /^(borehole|bore ?hole ?(id|no|name)?|hole( ?id)?|bh|location|loca_id|id)$/, x: /^(x|distance|chainage|offset|position)$/, level: /^(ground ?level|level|elevation|gl|rl|z)$/,
  top: /^(top|from|depth ?from|top ?depth)$/, base: /^(base|bottom|to|depth ?to|base ?depth)$/, soil: /^(soil|soil ?type|layer|geology|stratum|description)$/, water: /^(water|water ?depth|gwl|groundwater)$/,
};
/** One row for each layer. Position, level and water are read from any row of the borehole. */
export function fromCsv(text) {
  const first = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0], mark = [',', ';', '\t'].reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
  const [head = [], ...body] = rows(text.replace(/^\uFEFF/, ''), mark), at = {};
  const plain = head.map((h) => h.toLowerCase().replace(/\(.*?\)/g, '').replace(/[_\s]+/g, ' ').trim());
  for (const [k, re] of Object.entries(COLUMNS)) at[k] = plain.findIndex((h) => re.test(h));
  const missing = [['name', 'Borehole'], ['level', 'Ground level'], ['base', 'Base'], ['soil', 'Soil']].filter(([k]) => at[k] < 0).map(([, n]) => n);
  if (missing.length) throw new Error(`This CSV is missing these columns: ${missing.join(', ')}. Save the CSV example to see the layout.`);
  const cell = (r, k) => (at[k] < 0 ? '' : r[at[k]] ?? ''), value = (t) => number(mark === ',' ? t : String(t).replace(',', '.'));
  const groups = new Map(), notes = [];
  body.forEach((r, i) => {
    const name = cell(r, 'name').slice(0, 60);
    if (!name) throw new Error(`Row ${i + 2} has no borehole name.`);
    const g = groups.get(name) ?? { layers: [], x: null, level: null, water: null };
    const base = value(cell(r, 'base')), top = cell(r, 'top') === '' ? g.layers.at(-1)?.base ?? 0 : value(cell(r, 'top'));
    if (base === null || top === null) throw new Error(`Row ${i + 2} has a depth that is not a number.`);
    if (!cell(r, 'soil')) throw new Error(`Row ${i + 2} has no soil name.`);
    g.layers.push({ top, base, name: cell(r, 'soil').slice(0, 60) });
    for (const k of ['x', 'level', 'water']) if (g[k] === null && cell(r, k) !== '') { g[k] = value(cell(r, k)); if (g[k] === null) throw new Error(`Row ${i + 2} has a ${k === 'x' ? 'distance' : k === 'level' ? 'ground level' : 'water depth'} that is not a number.`); }
    groups.set(name, g);
  });
  if (!groups.size) throw new Error('This CSV has no rows under its headings.');
  if (groups.size > MAX_HOLES) throw new Error(LIMIT);
  const holes = [...groups].map(([name, g]) => log(name, g.level, g.layers, { x: g.x, water: g.water }));
  if (holes.some((h) => h.x === null)) lineUp(holes, notes);
  return { holes: holes.sort((a, b) => a.x - b.x), notes };
}

export const CSV_EXAMPLE = `Borehole,Distance (m),Ground level (m),Top (m),Base (m),Soil,Water depth (m)
BH1,0,24.0,0,1.2,Made ground,3.5
BH1,,,1.2,6.0,Firm clay,
BH1,,,6.0,12.0,Dense sand,
BH2,25,19.5,0,3.0,Firm clay,1.5
BH2,,,3.0,4.2,Soft peat,
BH2,,,4.2,10.0,Dense sand,
BH3,45,15.0,0,2.0,Firm clay,0.4
BH3,,,2.0,9.0,Dense sand,
`;

/** Join the logs: one order of layers, from the top down, that holds every borehole's own order. */
export function order(holes) {
  let all = [];
  for (const h of holes) {
    const seq = h.strata.map((s, i) => ({ name: s.name, top: h.level - (i ? h.strata[i - 1].base : 0) }));
    // Longest match between the order so far and this log. Of equal matches, the one closest in level wins, so an
    // upper and a lower layer of the same soil are not mixed up.
    const n = all.length, k = seq.length, best = Array.from({ length: n + 1 }, () => new Float64Array(k + 1));
    const gain = (i, j) => (same(all[i].name, seq[j].name) ? 1 + 1 / (1 + Math.abs(all[i].top - seq[j].top)) / 100 : -Infinity);
    for (let i = n - 1; i >= 0; i--) for (let j = k - 1; j >= 0; j--) best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], gain(i, j) + best[i + 1][j + 1]);
    const next = [];
    let i = 0, j = 0;
    while (i < n || j < k) {
      if (i < n && j < k && gain(i, j) + best[i + 1][j + 1] >= best[i][j] - 1e-12) { next.push({ name: all[i].name, top: seq[j].top, in: new Map([...all[i].in, [h, j]]) }); i++; j++; }
      else if (j >= k || (i < n && (best[i + 1][j] > best[i][j + 1] || (best[i + 1][j] === best[i][j + 1] && all[i].top >= seq[j].top)))) next.push(all[i++]);
      else { next.push({ name: seq[j].name, top: seq[j].top, in: new Map([[h, j]]) }); j++; }
    }
    all = next;
  }
  return all;
}

/**
 * Replace the layers of a section with ones drawn between its boreholes. The ground is kept if there is one.
 * A layer missing from a log tapers out there. Below the end of a log the level comes from the logs beside it.
 */
export function build(m) {
  // Neighbours with one name in a log are one layer.
  const holes = m.holes.map((h) => ({ ...h, strata: h.strata.filter((s, i) => !h.strata[i + 1] || !same(s.name, h.strata[i + 1].name)) })).sort((a, b) => a.x - b.x), notes = [];
  if (!holes.length) throw new Error('Add a borehole first.');
  for (let i = 1; i < holes.length; i++) if (holes[i].x - holes[i - 1].x < 0.01) throw new Error(`${holes[i - 1].name} and ${holes[i].name} are at the same distance. Move one of them.`);
  if (!m.ground) {
    const [a] = holes;
    m.ground = holes.length > 1 ? holes.map((h) => [h.x, h.level]) : [[r3(a.x - 20), a.level], [r3(a.x + 20), a.level]];
    notes.push(holes.length > 1 ? 'The ground runs straight between the boreholes. Add the real shape of the slope.' : 'With one borehole the ground and layers are level. Draw the real ground.');
  } else {
    const off = holes.filter((h) => Math.abs(heightAt(m.ground, h.x) - h.level) > 0.25).map((h) => h.name), [x0, x1] = [m.ground[0][0], m.ground.at(-1)[0]];
    if (off.length) notes.push(`Your ground line is more than 0.25 m from the ground level of ${off.join(', ')}. Your line was kept.`);
    const out = holes.filter((h) => h.x < x0 || h.x > x1).map((h) => h.name);
    if (out.length) notes.push(`Beyond the ends of your ground line: ${out.join(', ')}.`);
  }
  const list = order(holes), guessed = new Set();
  const soilOf = (name) => { let i = m.soils.findIndex((s) => same(s.name, name)); if (i < 0) { i = addSoil(m); m.soils[i].name = name; } return i; };
  const only = m.soils.length === 1 && Object.entries(m.soils[0]).every(([k, v]) => k === 'name' || k === 'colour' || v === null) && /^Soil 1$/.test(m.soils[0].name) && !m.layers.length;
  if (only) m.soils[0].name = list[0].name; // the unused soil of an empty section
  let above = holes.map(() => Infinity);
  const tops = list.map((layer, k) => {
    const at = holes.map((h) => {
      if (layer.in.has(h)) { const j = layer.in.get(h); return h.level - (j ? h.strata[j - 1].base : 0); }
      const below = list.slice(k + 1).find((l) => l.in.has(h)); // the log goes on, so this layer has no thickness here
      return below ? h.level - (below.in.get(h) ? h.strata[below.in.get(h) - 1].base : 0) : null;
    });
    const known = holes.map((h, i) => [h.x, at[i]]).filter((p) => p[1] !== null);
    above = holes.map((h, i) => {
      if (at[i] !== null) return at[i];
      guessed.add(h.name);
      return Math.min(heightAt(known, h.x), h.level - h.strata.at(-1).base, above[i]);
    });
    return above;
  });
  m.soil = soilOf(list[0].name);
  m.layers = list.slice(1).map((l, k) => {
    const pts = holes.map((h, i) => [h.x, r3(tops[k + 1][i])]);
    return { soil: soilOf(l.name), points: pts.length > 1 ? pts : [[m.ground[0][0], pts[0][1]], [m.ground.at(-1)[0], pts[0][1]]] };
  });
  const wet = holes.filter((h) => h.water !== null).map((h) => [h.x, r3(h.level - h.water)]);
  if (wet.length) m.water = wet.length > 1 ? wet : [[m.ground[0][0], wet[0][1]], [m.ground.at(-1)[0], wet[0][1]]];
  if (guessed.size) notes.push(`Assumed, not drilled: layers below the end of ${[...guessed].join(', ')}, from the boreholes beside them.`);
  notes.push('Between boreholes the layers are straight lines. Real ground can differ, so check them against the geology.');
  return notes;
}

/** Rebuild boreholes from an opened file. */
export function cleanHoles(raw) {
  const num = (v, lo, hi) => (typeof v === 'number' && v >= lo && v <= hi ? v : null), name = (v, or) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : or);
  return (Array.isArray(raw) ? raw : []).slice(0, MAX_HOLES).map((h, i) => {
    let at = 0;
    const strata = (Array.isArray(h?.strata) ? h.strata : []).slice(0, 100).map((s) => ({ name: name(s?.name, 'Unnamed soil'), base: num(s?.base, 0, 1e4) })).filter((s) => s.base > at && (at = s.base));
    return { name: name(h?.name, `BH${i + 1}`), x: num(h?.x, -1e5, 1e5), level: num(h?.level, -1e5, 1e5), water: num(h?.water, 0, 1e4), strata,
      spt: (Array.isArray(h?.spt) ? h.spt : []).slice(0, 100).filter((t) => Array.isArray(t) && num(t[0], 0, 1e4) !== null && num(t[1], 0, 1e4) !== null).map((t) => [t[0], t[1]]) };
  }).filter((h) => h.x !== null && h.level !== null && h.strata.length);
}
