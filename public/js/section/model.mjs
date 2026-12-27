// The drawing as data: starting points, checks on opened files, and DXF exchange with CAD programs.
import { heightAt } from './engine.mjs';

export const COLOURS = ['#d9b98a', '#a9b8a0', '#c79b83', '#9fb0c4', '#cfc58f', '#b3a0b8', '#8fb3ab', '#c9a7a0'];
export const PRESETS = [
  ['Loose sand', { g: 16, gsat: 19, c: 0, phi: 30 }], ['Dense sand', { g: 18.5, gsat: 21, c: 0, phi: 38 }],
  ['Silty sand', { g: 18, gsat: 20, c: 2, phi: 31 }], ['Compacted fill', { g: 19, gsat: 20.5, c: 5, phi: 30 }],
  ['Soft clay, quick loading', { g: 16.5, gsat: 17, c: 20, phi: 0 }], ['Stiff clay, quick loading', { g: 19, gsat: 20, c: 75, phi: 0 }],
  ['Stiff clay, long term', { g: 19, gsat: 20, c: 5, phi: 25 }],
];
const newSoil = (i) => ({ name: `Soil ${i + 1}`, colour: COLOURS[i % COLOURS.length], g: null, gsat: null, c: null, phi: null });

export const blank = () => ({ name: '', ground: null, soil: 0, soils: [newSoil(0)], layers: [], water: null, loads: [], anchors: [], kh: 0, gw: 9.81, floor: null, minDepth: 0.5, target: 1.5 });
export const example = () => ({
  ...blank(), name: 'Road embankment', target: 1.3,
  ground: [[0, 5], [12, 5], [28, 13], [45, 13]],
  soils: [{ name: 'Compacted fill', colour: COLOURS[0], g: 19, gsat: 20.5, c: 5, phi: 30 }, { name: 'Soft silty clay', colour: COLOURS[1], g: 17, gsat: 18, c: 8, phi: 22 }, { name: 'Dense sand', colour: COLOURS[4], g: 18.5, gsat: 21, c: 0, phi: 38 }],
  layers: [{ soil: 1, points: [[0, 5], [45, 5]] }, { soil: 2, points: [[0, 0], [45, 1]] }],
  water: [[0, 4], [20, 4.5], [45, 6]], loads: [{ x1: 32, x2: 40, q: 15 }],
});

export function addSoil(m) { m.soils.push(newSoil(m.soils.length)); return m.soils.length - 1; }
export function removeSoil(m, i) {
  m.soils.splice(i, 1);
  const move = (s) => (s === i ? 0 : s > i ? s - 1 : s);
  m.soil = move(m.soil);
  m.layers.forEach((l) => { l.soil = move(l.soil); });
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
  m.anchors.forEach((a, i) => { if (a.y2 >= heightAt(m.ground, a.x2)) out.push(`Anchor ${i + 1} must end below the ground.`); });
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
  }));
  const soil = (v) => (Number.isInteger(v) && v >= 0 && v < m.soils.length ? v : 0);
  m.soil = soil(raw.soil);
  if (raw.ground) { m.ground = line(raw.ground); if (!m.ground) throw new Error('The ground line in this file is damaged.'); }
  m.layers = (Array.isArray(raw.layers) ? raw.layers : []).slice(0, 40).map((l) => ({ soil: soil(l?.soil), points: line(l?.points) })).filter((l) => l.points);
  m.water = raw.water ? line(raw.water) : null;
  m.loads = (Array.isArray(raw.loads) ? raw.loads : []).slice(0, 40).map((l) => ({ x1: num(l?.x1, -1e5, 1e5, null), x2: num(l?.x2, -1e5, 1e5, null), q: num(l?.q, 0, 1e5, 0) })).filter((l) => l.x1 !== null && l.x2 !== null && l.x2 > l.x1);
  m.anchors = (Array.isArray(raw.anchors) ? raw.anchors : []).slice(0, 60).map((a) => ({ x: num(a?.x, -1e5, 1e5, null), x2: num(a?.x2, -1e5, 1e5, null), y2: num(a?.y2, -1e5, 1e5, null), bond: num(a?.bond, 0.1, 1000, 5), T: num(a?.T, 0, 1e5, 0) })).filter((a) => a.x !== null && a.x2 !== null && a.y2 !== null);
  m.kh = num(raw.kh, 0, 1, 0); m.gw = num(raw.gw, 9, 11, 9.81); m.floor = num(raw.floor, -1e5, 1e5, null);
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
    const ok = /slip|anchor/i.test(s.layer) ? null : line(pts);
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
