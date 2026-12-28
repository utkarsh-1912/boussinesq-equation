// The drawing as data: starting points, checks on opened files, and DXF exchange with CAD programs.
import { heightAt, bandsAt } from './engine.mjs';
import { cleanHoles } from './holes.mjs';

export const COLOURS = ['#d9b98a', '#a9b8a0', '#c79b83', '#9fb0c4', '#cfc58f', '#b3a0b8', '#8fb3ab', '#c9a7a0'];
export const PRESETS = [
  ['Loose sand', { g: 16, gsat: 19, c: 0, phi: 30 }], ['Dense sand', { g: 18.5, gsat: 21, c: 0, phi: 38 }],
  ['Silty sand', { g: 18, gsat: 20, c: 2, phi: 31 }], ['Compacted fill', { g: 19, gsat: 20.5, c: 5, phi: 30 }],
  ['Soft clay, quick loading', { g: 16.5, gsat: 17, c: 20, phi: 0 }], ['Stiff clay, quick loading', { g: 19, gsat: 20, c: 75, phi: 0 }],
  ['Stiff clay, long term', { g: 19, gsat: 20, c: 5, phi: 25 }],
];
const newSoil = (i) => ({ name: `Soil ${i + 1}`, colour: COLOURS[i % COLOURS.length], g: null, gsat: null, c: null, phi: null, k: null, law: null, M: null, e0: null, Cc: null, Cr: null, ocr: null, E: null });

// A stage is a whole drawing at one moment of the works. Soils and the settings of the check are shared by all stages.
// The stage on screen lives in the model itself; sync() copies it back to the list.
const DRAWING = ['ground', 'soil', 'layers', 'water', 'loads', 'anchors', 'built', 'kh'];
const drawing = (o) => Object.fromEntries(DRAWING.map((k) => [k, o[k]]));
export const MAX_STAGES = 20;
export function sync(m) { m.stages[m.at] = { name: m.stages[m.at].name, ...drawing(m) }; return m; }
export function show(m, i) { m.at = i; return Object.assign(m, structuredClone(drawing(m.stages[i]))); }
export const stageOf = (m, i) => ({ ...m, ...drawing(sync(m).stages[i]) });
export function addStage(m) {
  sync(m);
  const used = new Set(m.stages.map((s) => s.name));
  let n = m.stages.length + 1;
  while (used.has(`Stage ${n}`)) n++;
  m.stages.splice(m.at + 1, 0, { ...structuredClone(m.stages[m.at]), name: `Stage ${n}` });
  show(m, m.at + 1);
}
export function removeStage(m, i) { sync(m); m.stages.splice(i, 1); show(m, Math.min(i, m.stages.length - 1)); }

/** Dig down to a line, or fill up to it, between the ends of the line. */
export function dig(ground, line) { return reshape(ground, line, Math.min); }
export function heap(ground, line) { return reshape(ground, line, Math.max); }
function reshape(ground, line, pickOne) {
  const step = 0.01, first = ground[0][0], last = ground.at(-1)[0], a = Math.max(first, line[0][0]), b = Math.min(last, line.at(-1)[0]);
  if (!(b - a > step)) return ground;
  const g = (x) => heightAt(ground, x), l = (x) => heightAt(line, x), xs = [a, b, ...[...ground, ...line].map((p) => p[0]).filter((x) => x > a && x < b)].sort((p, q) => p - q);
  for (let i = xs.length - 1; i > 0; i--) { // where the two lines cross
    const d0 = g(xs[i - 1]) - l(xs[i - 1]), d1 = g(xs[i]) - l(xs[i]);
    if (d0 * d1 < 0) xs.splice(i, 0, xs[i - 1] + (xs[i] - xs[i - 1]) * d0 / (d0 - d1));
  }
  const inside = xs.map((x) => [x, pickOne(g(x), l(x))]);
  if (inside.every(([x, y]) => Math.abs(y - g(x)) < 1e-6)) return ground;
  // An end away from the ground makes a face, drawn almost upright.
  const face = ([x, y], end, dir) => dir * (end - x) > step && Math.abs(y - g(x)) > 1e-6;
  const left = face(inside[0], first, -1), right = face(inside.at(-1), last, 1), from = left ? a - step : a, to = right ? b + step : b;
  const all = [...ground.filter((p) => p[0] < from), ...(left ? [[from, g(from)]] : []), ...inside, ...(right ? [[to, g(to)]] : []), ...ground.filter((p) => p[0] > to)];
  const out = [];
  for (const [x, y] of all.map((p) => p.map((v) => Number(v.toFixed(3))))) {
    if (out.length && x - out.at(-1)[0] < 0.006) { if (x === last) out.pop(); else continue; }
    // Drop points that lie on the straight line between their neighbours.
    const [p, q] = [out.at(-2), out.at(-1)];
    if (p && Math.abs(p[1] + (y - p[1]) * (q[0] - p[0]) / (x - p[0]) - q[1]) < 1e-9) out.pop();
    out.push([x, y]);
  }
  return out;
}

// ---- Walls and footings -----------------------------------------------------------
/** The concrete of a wall or footing as upright rectangles. A wall's x is the front face of its stem. */
export function blocksOf(b) {
  if (b.kind === 'footing') return [{ x1: b.x - b.B / 2, x2: b.x + b.B / 2, y1: b.base, y2: b.base + b.t }];
  const across = (p, q) => (b.side > 0 ? { x1: b.x + p, x2: b.x + q } : { x1: b.x - q, x2: b.x - p });
  return [{ ...across(-b.toe, b.B - b.toe), y1: b.base, y2: b.base + b.tb }, { ...across(0, b.ts), y1: b.base + b.tb, y2: b.base + b.H }];
}
/** The section as it is analysed: concrete standing above the ground becomes part of the surface, and footings press on it. */
export function withBuilt(m) {
  const blocks = m.built.flatMap((b, body) => blocksOf(b).map((q) => ({ ...q, body })));
  if (!m.ground || !blocks.length) return { ...m, blocks };
  let { ground } = m;
  for (const b of blocks) ground = heap(ground, [[b.x1, b.y2], [b.x2, b.y2]]);
  const loads = [...m.loads, ...m.built.filter((b) => b.kind === 'footing' && b.V > 0).map((b) => ({ x1: b.x - b.B / 2, x2: b.x + b.B / 2, q: b.V / b.B }))];
  return { ...m, ground, blocks, loads };
}
const near = (v) => Number(v.toFixed(2));
/** A wall in usual proportions, from the foot of its face at ground level to its top, with the gap behind it filled. */
export function addWall(m, foot, top) {
  const h = top[1] - foot[1], H = near(h + Math.max(0.5, h * 0.1)), g = (x) => heightAt(m.ground, x), rise = g(foot[0] + H) - g(foot[0] - H);
  const side = Math.abs(rise) > 0.05 ? Math.sign(rise) : top[0] >= foot[0] ? 1 : -1;
  const w = { kind: 'wall', x: foot[0], base: near(foot[1] + h - H), H, B: near(H * 0.6), toe: near(H * 0.15), ts: near(Math.max(0.3, H * 0.08)), tb: near(Math.max(0.3, H * 0.1)), side };
  m.built.push(w);
  const back = w.x + side * w.ts, far = side > 0 ? m.ground.at(-1)[0] : m.ground[0][0];
  if (Math.abs(far - back) > 0.05) fill(m, [[back, top[1]], [far, top[1]]].sort((p, q) => p[0] - q[0]));
  return w;
}
/** Links that open the calculators for one wall or footing with what the drawing already knows. */
export function checkLink(m, b) {
  const soilAt = (x, y) => m.soils[bandsAt(m, x).findLast((s) => s.top >= y - 1e-6)?.soil ?? m.soil], url = new URLSearchParams();
  const put = (o) => { for (const [k, v] of Object.entries(o)) if (v !== null && v !== undefined && Number.isFinite(Number(v))) url.set(k, String(Number(Number(v).toFixed(4)))); };
  if (b.kind === 'wall') {
    const heel = b.x + b.side * (b.B - b.toe), back = soilAt(heel, b.base + b.H / 2), under = soilAt(b.x, b.base);
    const reach = [b.x, b.x + b.side * b.H].sort((p, q) => p - q);
    put({ H: b.H, B: b.B, toe: b.toe, ts: b.ts, tb: b.tb, g: back.g, phi: back.phi, db: under.phi === null ? null : under.phi * 2 / 3, gc: 24,
      beta: Math.min(45, Math.max(0, Math.atan((heightAt(m.ground, b.x + b.side * (b.ts + b.H)) - b.base - b.H) / b.H) * 180 / Math.PI)), q0: Math.max(0, ...m.loads.filter((l) => l.x1 < reach[1] && l.x2 > reach[0]).map((l) => l.q)) });
  } else {
    const s = soilAt(b.x, b.base), g = Math.min(heightAt(m.ground, b.x - b.B / 2), heightAt(m.ground, b.x + b.B / 2));
    url.set('shape', 'strip');
    put({ B: b.B, D: Math.max(0, g - b.base), c: s.c, phi: s.phi, g: s.g, gsat: s.gsat, dw: m.water ? Math.max(0, g - heightAt(m.water, b.x)) : 100, gw: m.gw });
  }
  url.set('units', 'si');
  url.set('from', 'the section workspace');
  return `/calculators/${b.kind === 'wall' ? 'retaining-wall' : 'bearing-capacity'}?${url}`;
}

export function excavate(m, line) { m.ground = dig(m.ground, line); }
/** Fill keeps the old ground as a layer line, so the soil under the fill stays as it was. */
export function fill(m, line) {
  const before = m.ground, after = heap(before, line);
  if (JSON.stringify(after) === JSON.stringify(before)) return;
  let i = m.soils.findIndex((s) => s.name === 'Fill');
  if (i < 0) { i = addSoil(m); m.soils[i].name = 'Fill'; }
  if (m.soil !== i) { m.layers.unshift({ soil: m.soil, points: before }); m.soil = i; }
  m.ground = after;
}

export const blank = () => sync({ name: '', ground: null, soil: 0, soils: [newSoil(0)], layers: [], water: null, loads: [], anchors: [], built: [], holes: [], kh: 0, gw: 9.81, floor: null, minDepth: 0.5, crack: 0, crackFull: 1, seep: false, openBase: false, grip: 0.67, tear: false, target: 1.5, stages: [{ name: 'Stage 1' }], at: 0 });
export function example() {
  const m = embankment();
  m.stages[0].name = 'Built';
  addStage(m); m.stages[1].name = 'Flood';
  m.water = [[0, 8], [18, 8], [45, 7]];
  addStage(m); m.stages[2].name = 'Trench at the toe';
  m.water = [[0, 4], [20, 4.5], [45, 6]];
  excavate(m, [[7, 5], [8.5, 3], [11, 3], [12, 5]]);
  sync(m);
  return show(m, 0);
}
const embankment = () => ({
  ...blank(), name: 'Road embankment', target: 1.3,
  ground: [[0, 5], [12, 5], [28, 13], [45, 13]],
  soils: [
    { ...newSoil(0), name: 'Compacted fill', g: 19, gsat: 20.5, c: 5, phi: 30, k: 1e-6, E: 20000, law: 'none' },
    { ...newSoil(1), name: 'Soft silty clay', g: 17, gsat: 18, c: 8, phi: 22, k: 1e-8, E: 6000, law: 'clay', e0: 1.1, Cc: 0.35, Cr: 0.05, ocr: 1.3 },
    { ...newSoil(4), name: 'Dense sand', g: 18.5, gsat: 21, c: 0, phi: 38, k: 1e-4, E: 45000, law: 'stiff', M: 60000 },
  ],
  layers: [{ soil: 1, points: [[0, 5], [45, 5]] }, { soil: 2, points: [[0, 0], [45, 1]] }],
  water: [[0, 4], [20, 4.5], [45, 6]], loads: [{ x1: 32, x2: 40, q: 15 }],
});


export function addSoil(m) { m.soils.push(newSoil(m.soils.length)); return m.soils.length - 1; }
export function removeSoil(m, i) {
  sync(m);
  m.soils.splice(i, 1);
  const move = (s) => (s === i ? 0 : s > i ? s - 1 : s);
  m.stages = m.stages.map((s) => ({ ...s, soil: move(s.soil), layers: s.layers.map((l) => ({ ...l, soil: move(l.soil) })) }));
  show(m, m.at);
}

/** Level with height of the ground unless a hard base was given. */
export function floorOf(m) {
  if (m.floor !== null) return m.floor;
  const ys = m.ground.map((p) => p[1]), lo = Math.min(...ys), hi = Math.max(...ys);
  return lo - Math.max(2, hi - lo);
}

/** What still has to be fixed before an analysis: a list of sentences. */
export function problems(m) {
  if (!m.ground) return ['Draw the ground surface first.'];
  const out = [], used = new Set([m.soil, ...m.layers.map((l) => l.soil)]);
  const ys = m.ground.map((p) => p[1]);
  if (Math.max(...ys) - Math.min(...ys) < 0.01) out.push('The ground is flat, so there is no slope to check.');
  for (const i of used) {
    const s = m.soils[i], need = [['g', 'unit weight above water'], ['gsat', 'unit weight below water'], ['c', 'cohesion'], ['phi', 'friction angle']].filter(([k]) => s[k] === null).map(([, n]) => n);
    if (need.length) out.push(`${s.name}: enter ${need.join(', ')}.`);
    else if (s.c === 0 && s.phi === 0) out.push(`${s.name} has no strength. Enter a cohesion or a friction angle.`);
    else if (m.water && s.gsat <= m.gw) out.push(`${s.name}: the unit weight below water must be more than ${m.gw}.`);
  }
  if (m.seep) {
    if (!m.water) out.push('To work out the flow of water, draw a water line first. Its ends set the water levels.');
    for (const i of used) if (m.soils[i].k === null) out.push(`${m.soils[i].name}: enter the permeability.`);
  }
  m.anchors.forEach((a, i) => { if (a.y2 >= heightAt(m.ground, a.x2)) out.push(`Anchor ${i + 1} must end below the ground.`); });
  m.built.forEach((b, i) => {
    const name = `${b.kind === 'wall' ? 'Wall' : 'Footing'} ${m.built.slice(0, i + 1).filter((o) => o.kind === b.kind).length}`, [low] = blocksOf(b);
    if (b.kind === 'wall' && b.toe + b.ts > b.B) out.push(`${name}: the toe and stem together are wider than the base.`);
    if (b.kind === 'wall' && b.tb >= b.H) out.push(`${name}: the base is thicker than the whole wall is high.`);
    if (low.x1 < m.ground[0][0] || low.x2 > m.ground.at(-1)[0]) out.push(`${name} is outside the drawing.`);
    else if ([low.x1, low.x2, ...m.ground.map((p) => p[0]).filter((x) => x > low.x1 && x < low.x2)].some((x) => heightAt(m.ground, x) < low.y1 - 1e-6)) out.push(`${name}: part of its underside is above the ground.`);
  });
  if (m.floor !== null && m.floor >= Math.min(...ys)) out.push('The hard base must be below the lowest ground.');
  return out;
}

// ---- Opening files -------------------------------------------------------------
const num = (v, lo, hi, fallback) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : fallback);
const text = (v, fallback) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : fallback);
function line(raw) {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 300) return null;
  const pts = raw.map((p) => (Array.isArray(p) ? [num(p[0], -1e5, 1e5, null), num(p[1], -1e5, 1e5, null)] : [null, null]));
  return pts.some((p) => p[0] === null || p[1] === null) || pts.some((p, i) => i && p[0] - pts[i - 1][0] < 0.005) ? null : pts;
}

/** Rebuild a model from untrusted data. Throws a readable message when it is not one of ours. */
export function clean(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.soils) || !raw.soils.length) throw new Error('This is not a CiviLITE section file.');
  const m = blank();
  m.name = text(raw.name, '');
  m.soils = raw.soils.slice(0, 40).map((s, i) => ({
    name: text(s?.name, `Soil ${i + 1}`), colour: /^#[\da-f]{6}$/i.test(s?.colour) ? s.colour : COLOURS[i % COLOURS.length],
    g: num(s?.g, 1, 40, null), gsat: num(s?.gsat, 1, 40, null), c: num(s?.c, 0, 1e5, null), phi: num(s?.phi, 0, 60, null),
    k: num(s?.k, 1e-14, 10, null), law: ['none', 'clay', 'stiff'].includes(s?.law) ? s.law : null, M: num(s?.M, 1, 1e8, null), E: num(s?.E, 1, 1e8, null), e0: num(s?.e0, 0.05, 20, null), Cc: num(s?.Cc, 1e-4, 20, null), Cr: num(s?.Cr, 1e-5, 20, null), ocr: num(s?.ocr, 1, 100, null),
  }));
  const soil = (v) => (Number.isInteger(v) && v >= 0 && v < m.soils.length ? v : 0);
  const read = (r) => {
    const d = {};
    d.soil = soil(r.soil);
    d.ground = null;
    if (r.ground) { d.ground = line(r.ground); if (!d.ground) throw new Error('The ground line in this file is damaged.'); }
    d.layers = (Array.isArray(r.layers) ? r.layers : []).slice(0, 40).map((l) => ({ soil: soil(l?.soil), points: line(l?.points) })).filter((l) => l.points);
    d.water = r.water ? line(r.water) : null;
    d.loads = (Array.isArray(r.loads) ? r.loads : []).slice(0, 40).map((l) => ({ x1: num(l?.x1, -1e5, 1e5, null), x2: num(l?.x2, -1e5, 1e5, null), q: num(l?.q, 0, 1e5, 0) })).filter((l) => l.x1 !== null && l.x2 !== null && l.x2 > l.x1);
    d.anchors = (Array.isArray(r.anchors) ? r.anchors : []).slice(0, 60).map((a) => ({ x: num(a?.x, -1e5, 1e5, null), x2: num(a?.x2, -1e5, 1e5, null), y2: num(a?.y2, -1e5, 1e5, null), bond: num(a?.bond, 0.1, 1000, 5), T: num(a?.T, 0, 1e5, 0) })).filter((a) => a.x !== null && a.x2 !== null && a.y2 !== null);
    d.built = (Array.isArray(r.built) ? r.built : []).slice(0, 20).map((b) => {
      const n = (k, lo = 0.05, hi = 1000) => num(b?.[k], lo, hi, null);
      if (b?.kind === 'footing') return { kind: 'footing', x: n('x', -1e5, 1e5), base: n('base', -1e5, 1e5), B: n('B'), t: n('t'), V: n('V', 0, 1e6) };
      return b?.kind === 'wall' ? { kind: 'wall', x: n('x', -1e5, 1e5), base: n('base', -1e5, 1e5), H: n('H'), B: n('B'), toe: n('toe', 0), ts: n('ts'), tb: n('tb'), side: b.side === -1 ? -1 : 1 } : { x: null };
    }).filter((b) => Object.values(b).every((v) => v !== null));
    d.kh = num(r.kh, 0, 1, 0);
    return d;
  };
  // Files from before stages hold one drawing.
  const list = Array.isArray(raw.stages) && raw.stages.length ? raw.stages.filter((s) => s && typeof s === 'object').slice(0, MAX_STAGES) : [raw];
  if (!list.length) throw new Error('This is not a CiviLITE section file.');
  m.stages = list.map((s, i) => ({ name: text(list[0] === raw ? '' : s.name, `Stage ${i + 1}`), ...read(s) }));
  show(m, Number.isInteger(raw.at) && raw.at >= 0 && raw.at < m.stages.length ? raw.at : 0);
  m.holes = cleanHoles(raw.holes);
  m.gw = num(raw.gw, 9, 11, 9.81); m.floor = num(raw.floor, -1e5, 1e5, null);
  m.crack = num(raw.crack, 0, 100, 0); m.crackFull = num(raw.crackFull, 0, 1, 1); m.seep = raw.seep === true; m.grip = num(raw.grip, 0.3, 1, 0.67); m.tear = raw.tear === true; m.openBase = raw.openBase === true;
  m.minDepth = num(raw.minDepth, 0, 1000, 0.5); m.target = num(raw.target, 0.5, 5, 1.5);
  return m;
}

/** AutoCAD R12 text DXF, which nearly every CAD program opens. One layer for each kind of line. */
export function toDxf(m, slips = {}) {
  const out = ['0', 'SECTION', '2', 'ENTITIES'];
  const add = (layer, colour, pts) => {
    out.push('0', 'POLYLINE', '8', layer, '62', String(colour), '66', '1', '70', '0', '10', '0', '20', '0', '30', '0');
    for (const [x, y] of pts) out.push('0', 'VERTEX', '8', layer, '10', String(x), '20', String(y), '30', '0');
    out.push('0', 'SEQEND', '8', layer);
  };
  if (m.ground) add('GROUND', 7, m.ground);
  m.layers.forEach((l, i) => add(`LAYER_${i + 1}`, 30, l.points));
  if (m.water) add('WATER', 5, m.water);
  m.anchors.forEach((a, i) => { const ends = [[a.x, heightAt(m.ground, a.x)], [a.x2, a.y2]]; add(`ANCHOR_${i + 1}`, 3, ends); });
  m.built.forEach((b, i) => blocksOf(b).forEach((q, j) => add(`${b.kind.toUpperCase()}_${i + 1}_${j + 1}`, 8, [[q.x1, q.y1], [q.x2, q.y1], [q.x2, q.y2], [q.x1, q.y2], [q.x1, q.y1]])));
  m.holes.forEach((h, i) => add(`BOREHOLE_${i + 1}`, 6, [[h.x, h.level], [h.x, h.level - h.strata.at(-1).base]]));
  if (slips.circle) add('SLIP_CIRCLE', 1, arc(slips.circle));
  if (slips.shape) add('SLIP_SHAPE', 1, slips.shape.pts);
  return [...out, '0', 'ENDSEC', '0', 'EOF', ''].join('\r\n');
}
export const arc = (c, n = 60) => Array.from({ length: n + 1 }, (_, i) => c.xa + (c.xb - c.xa) * i / n).map((x) => [x, c.cy - Math.sqrt(Math.max(0, c.R ** 2 - (x - c.cx) ** 2))]);

/** Read LINE, POLYLINE and LWPOLYLINE shapes from a text DXF into a model. Coordinates are taken as metres. */
export function fromDxf(source) {
  const rows = source.split(/\r\n|\r|\n/), found = [];
  if (!rows.some((r) => r.trim() === 'ENTITIES')) throw new Error('This DXF has no drawing in it, or it is a binary DXF. Save it as a text (ASCII) DXF.');
  let shape = null, section = '';
  const close = () => { if (shape?.pts.length > 1) found.push(shape); shape = null; };
  for (let i = 0; i + 1 < rows.length; i += 2) {
    const code = Number(rows[i]), value = rows[i + 1].trim();
    if (code === 2 && rows[i - 1]?.trim() === 'SECTION') section = value;
    if (section !== 'ENTITIES') continue;
    if (code === 0) {
      if (value === 'VERTEX' && shape) { shape.vertex = true; continue; }
      close();
      if (['LINE', 'POLYLINE', 'LWPOLYLINE'].includes(value)) shape = { kind: value, layer: '', pts: [], vertex: value !== 'POLYLINE' };
    } else if (shape) {
      if (code === 8 && !shape.layer) shape.layer = value;
      if (shape.vertex && (code === 10 || (code === 11 && shape.kind === 'LINE'))) shape.pts.push([Number(value), 0]);
      if (shape.vertex && (code === 20 || (code === 21 && shape.kind === 'LINE')) && shape.pts.length) shape.pts.at(-1)[1] = Number(value);
    }
  }
  close();
  const m = blank(), usable = [];
  let skipped = 0;
  for (const s of found) {
    const pts = (s.pts[0][0] > s.pts.at(-1)[0] ? s.pts.reverse() : s.pts).map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)]);
    const ok = /slip|anchor|^(wall|footing|borehole)_/i.test(s.layer) ? null : line(pts);
    if (ok) usable.push({ layer: s.layer, pts: ok }); else skipped++;
  }
  const take = (pattern) => { const i = usable.findIndex((s) => pattern.test(s.layer)); return i < 0 ? null : usable.splice(i, 1)[0].pts; };
  m.water = take(/water|gwt|gwl|piezo|phreatic/i);
  m.ground = take(/ground|surface|terrain|^gl$/i);
  if (!m.ground && usable.length) {
    const mean = (s) => s.pts.reduce((t, p) => t + p[1], 0) / s.pts.length;
    usable.sort((a, b) => mean(b) - mean(a));
    m.ground = usable.shift().pts;
  }
  if (!m.ground) throw new Error('No usable lines were found. Lines must run from left to right without doubling back.');
  for (const s of usable.slice(0, 39)) m.layers.push({ soil: addSoil(m), points: s.pts });
  return { model: m, skipped };
}
