import { el, svg, calm } from '../dom.js';
import { showLoader, hideLoader } from '../loader.js';
import { breaks, bandsAt, heightAt, anchorAt } from './engine.mjs';
import { settlement, missing, drainage, read, DAY, YEAR } from './settle.mjs';
import { unsuited } from './fem.mjs';
import { reportLogo } from '../logo.js';
import { projects, writable, activeProject, activeId, openProject, drawings, saveDrawings, newId } from '../saved.js';
import { MAX_HOLES, CSV_EXAMPLE, fromAgs, fromCsv, build } from './holes.mjs';
import { PRESETS, COLOURS, blank, example, addSoil, removeSoil, floorOf, problems, clean, toDxf, fromDxf, arc, sync, show as showStage, stageOf, addStage, removeStage, excavate, fill, MAX_STAGES, blocksOf, withBuilt, addWall, checkLink } from './model.mjs';

const $ = (id) => document.getElementById(id);
const canvas = $('canvas');
const UNITS = JSON.parse($('data').textContent);
const KEY = 'section';
const GAP = 0.01; // points on a line are at least this far apart across

let m = blank(), result = null, tool = 'select', draft = null, pick = null, cursor = null, measure = null, tab = 'lines';
const undo = [], redo = [];
const view = { x: -5, y: 20, k: 20 }; // world position of the top left corner, and pixels in a metre
const X = (x) => (x - view.x) * view.k, Y = (y) => (view.y - y) * view.k;
const tidy = (v) => Number(v.toFixed(3));
const show = (v) => (v !== 0 && Math.abs(v) < 0.01 ? String(Number(v.toPrecision(6))).replace('e-0', 'e-') : String(tidy(v)));

// ---- Changes, undo and saving ----------------------------------------------------
const snap = () => JSON.stringify(sync(m));
// Answers are kept by what went into them, so a stage keeps its answer until something that matters to it changes.
const answers = new Map();
function inputs(i) {
  const { ground, soil, layers, water, loads, anchors, blocks, kh, gw, minDepth, crack, crackFull, seep, soils } = withBuilt(stageOf(m, i));
  const used = new Set([soil, ...layers.map((l) => l.soil)]);
  return { ground, soil, layers, water, loads, anchors, blocks, kh, gw, minDepth, crack, crackFull, seep, soils: soils.slice(0, Math.max(...used) + 1).map(({ g, gsat, c, phi, k }, j) => (used.has(j) ? { g, gsat, c, phi, ...(seep && { k }) } : null)), floor: ground && floorOf(stageOf(m, i)) };
}
const answerOf = (i) => answers.get(JSON.stringify(inputs(i)));
// A drawing that belongs to a project is saved there after every change. Any other is kept as the last one drawn.
let own = null; // the id of the project drawing on screen
function store() {
  if (!own) { try { localStorage.setItem(KEY, snap()); } catch { /* kept for this page only */ } return; }
  const all = drawings(), d = all.find((x) => x.id === own);
  if (!d) return;
  if (projects().find((p) => p.id === d.project)?.cloud?.role === 'viewer') return;
  sync(m);
  const done = m.stages.map((_, i) => [answerOf(i)?.lowest, m.stages[i].name]).filter(([F]) => F > 0).sort((a, b) => a[0] - b[0])[0];
  Object.assign(d, { name: m.name || d.name, at: new Date().toISOString(), data: JSON.parse(snap()), result: done && { F: done[0], target: m.target, stage: m.stages.length > 1 ? done[1] : '' } });
  if (!saveDrawings(all)) say('This browser would not save the drawing. Use Save file to keep it.');
}
function showPlace() {
  const d = own && drawings().find((x) => x.id === own), p = d && projects().find((x) => x.id === d.project);
  $('kept-in').hidden = !p; $('to-project').hidden = Boolean(d) || !activeProject();
  if (p) $('kept-in').replaceChildren(el('span', {}, p.cloud?.role === 'viewer' ? 'To look at, in' : 'Saved in'), ' ', el('b', { 'data-own': '' }, p.name));
}
$('to-project').addEventListener('click', () => {
  const p = writable().find((x) => x.id === activeId());
  if (!p) { say('This project is shared with you to look at, so nothing can be added to it.'); return; }
  own = newId();
  if (!m.name) m.name = `Section ${drawings().filter((d) => d.project === p.id).length + 1}`;
  if (!saveDrawings([{ id: own, project: p.id, name: m.name, at: new Date().toISOString(), data: JSON.parse(snap()) }, ...drawings()])) { own = null; say('This browser would not save the drawing. Use Save file to keep it.'); return; }
  history.replaceState(null, '', `/section?drawing=${own}`);
  store(); showPlace(); buttons();
  say(`Saved in ${p.name}. Every change is saved there from now on.`);
});
/** The soils of the open project, in the units of the workspace. Soils of the same name are updated. */
function takeSoils() {
  const p = activeProject(), n = (v, q, lo, hi) => { const x = Number(v) * (q ? Number(UNITS[q][p.units].factor) : 1); return String(v).trim() !== '' && x >= lo && x <= hi ? Number(x.toPrecision(6)) : null; };
  const put = (s, more) => Object.entries(more).forEach(([k, v]) => { if (v !== null) s[k] = v; });
  let added = 0, updated = 0;
  change(() => p.layers.forEach((l, i) => {
    const name = (l.name || `${l.soil === 'clay' ? 'Clay' : 'Sand'} ${i + 1}`).slice(0, 60);
    let s = m.soils.find((x) => x.name === name);
    if (s) updated++; else {
      const spare = m.soils.length === 1 && m.soils[0].g === null && m.soils[0].c === null ? 0 : addSoil(m);
      s = m.soils[spare]; s.name = name; added++;
    }
    put(s, { g: n(l.g, 'unitWeight', 1, 40), gsat: n(l.gsat, 'unitWeight', 1, 40), c: n(l.c, 'stress', 0, 1e5), phi: n(l.phi, '', 0, 60), E: n(l.E, 'modulus', 1, 1e8), e0: n(l.e0, '', 0.05, 20), Cc: n(l.Cc, '', 1e-4, 20), Cr: n(l.Cr, '', 1e-5, 20), ocr: n(l.ocr, '', 1, 100) });
    if (s.Cc !== null && s.e0 !== null) { s.law ??= 'clay'; s.Cr ??= s.Cc / 5; s.ocr ??= 1; }
  }));
  say(`Soils added from ${p.name}: ${added}, updated: ${updated}.`);
}
function commit(before) {
  if (before === snap()) { result = answerOf(m.at) ?? null; draw(); return; }
  undo.push(before);
  if (undo.length > 100) undo.shift();
  redo.length = 0;
  changed();
}
// Settlement is asked for once, then follows every change.
let settling = false, settleFrom = null, settled = null;
const mm = (v) => (v * 1000).toFixed(Math.abs(v) < 0.1 ? 1 : 0);
function sink() {
  settled = null;
  if (!settling || !m.ground) return;
  const own = withBuilt(m), from = settleFrom !== null && settleFrom < m.stages.length && settleFrom !== m.at ? settleFrom : m.at > 0 && settleFrom === null ? 0 : -1;
  const before = from < 0 ? { ...m, loads: [], blocks: [] } : withBuilt(stageOf(m, from)), floor = floorOf(from < 0 ? m : stageOf(m, from)), wrong = missing(before, own, floor);
  settled = wrong.length ? { wrong } : { ...settlement(before, own, floor), before, floor, from };
}
// Finite elements: asked for by name, and dropped as soon as the drawing changes.
let ground = null, digger = null, moveFrom = null;
const FEM = { weaken: 'Finding the failure', move: 'Working out the movement', drain: 'Following the water as it drains' };
/** The stage that movement starts from, or -1 for this stage without its loads. */
const startOf = (chosen) => (chosen !== null && chosen < m.stages.length && chosen !== m.at ? chosen : m.at > 0 && chosen === null ? 0 : -1);
function femProblems(what) {
  const from = what !== 'weaken' ? startOf(moveFrom) : -1, floor = baseFor(from);
  const check = (s, name) => (s.ground ? [...problems(s).filter((p) => !p.startsWith('The ground is flat')), ...unsuited(withBuilt(s), floor)].map((p) => name + p) : ['Draw the ground surface first.']);
  const out = check(m, '');
  if (from >= 0) out.push(...check(stageOf(m, from), `${m.stages[from].name}: `).filter((p) => !out.includes(p.slice(m.stages[from].name.length + 2))));
  if (what !== 'weaken') {
    if (from < 0 && !withBuilt(m).loads.length) out.push('Add a load first, or start from another stage. This works out how the ground moves from one to the other.');
    for (const i of new Set([m, ...(from >= 0 ? [stageOf(m, from)] : [])].flatMap((s) => [s.soil, ...s.layers.map((l) => l.soil)]))) if (m.soils[i].E === null) out.push(`${m.soils[i].name}: enter the stiffness, under Soils in “For ground movement”.`);
    if (what === 'drain') for (const i of new Set([m.soil, ...m.layers.map((l) => l.soil)])) if (!(m.soils[i].k > 0)) out.push(`${m.soils[i].name}: enter the permeability, under Soils in “For water flow”.`);
  }
  return out;
}
/** Low enough for both stages, with some ground left under the lowest point. */
function baseFor(from) {
  const list = [m, ...(from >= 0 ? [stageOf(m, from)] : [])].filter((s) => s.ground);
  if (!list.length) return 0;
  const ys = list.flatMap((s) => s.ground.map((p) => p[1])), low = Math.min(...ys);
  return Math.min(...list.map(floorOf), low - 0.05 * (Math.max(...ys) - low));
}
function drop() { digger?.terminate(); digger = null; ground = null; }
function dig(what) {
  drop();
  const wrong = femProblems(what);
  if (wrong.length) { ground = { wrong }; refresh(); return; }
  const from = what !== 'weaken' ? startOf(moveFrom) : -1, floor = baseFor(from);
  const ready = (i) => { const own = inputs(i); return { ...own, floor, grip: m.grip, tear: m.tear, soils: own.soils.map((s, k) => s && { ...s, E: m.soils[k].E, k: m.soils[k].k }) }; };
  const section = ready(m.at), start = from >= 0 ? ready(from) : { ...section, loads: [] };
  showLoader(FEM[what], () => { drop(); refresh(); say('Cancelled.'); });
  digger = new Worker('/js/section/worker.mjs', { type: 'module' });
  const done = (next) => { drop(); hideLoader(); ground = next; refresh(); appear(...canvas.querySelectorAll('.strain, .moved'), $('panel').querySelector('.result')); };
  digger.onmessage = ({ data }) => done(data.result ? { what, ...data.result } : { wrong: [data.error === 'seepage' ? 'The water flow did not settle to a steady answer. Turn the flow option off and try again.' : 'The calculation failed. Check the lines and soil values.'] });
  digger.onerror = () => done({ wrong: ['The calculation could not start. Reload the page and try again.'] });
  digger.postMessage(what !== 'weaken' ? { what, open: m.openBase, section: { ...section, kh: 0 }, from: { ...start, kh: 0 } } : { what, section });
}
function change(fn) { const before = snap(); fn(); commit(before); }
function changed() { result = answerOf(m.at) ?? null; job++; hideLoader(); drop(); sink(); store(); if (typing) { draw(); buttons(); late(); } else refresh(); }

// Rebuilding the panel while someone moves between its boxes would lose the box they went to, or the click they are
// making. After an edit in a box it waits until the pointer is up and no box has the focus.
let typing = false, stale = false, down = false;
function late() { stale = true; $('panel').querySelector('.result')?.remove(); setTimeout(settle); }
function settle() { if (stale && !down && !document.activeElement?.matches('#panel input[type="text"]')) panel(); }
addEventListener('pointerdown', () => { down = true; }, true);
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { down = false; setTimeout(settle); }, true);
document.addEventListener('focusout', () => setTimeout(settle));
function step(from, to) {
  if (!from.length) return;
  notes = [];
  to.push(snap());
  m = JSON.parse(from.pop());
  pick = null; draft = null;
  changed();
  hint();
}
function goTo(i) { sync(m); showStage(m, i); pick = null; draft = null; tool = 'select'; measure = null; changed(); say(`${m.stages[i].name}.`); }
function replace(next) { notes = []; settling = false; settleFrom = null; change(() => { m = next; }); pick = null; draft = null; fit(); refresh(); }
let hinting = false, said = '';
const say = (text, hint = false) => { const same = hinting && hint && said === text; hinting = hint; said = text; if (!same) $('say').textContent = text; };
/** What the chosen tool is waiting for. */
const HINTS = {
  measure: 'Click two points to measure between them.', load: 'Click where the load starts, then where it ends.',
  wall: 'Click the ground at the foot of the wall face, then the top of the wall.', footing: 'Click the two bottom corners of the footing.',
  anchor: 'Click the head of the anchor on the ground surface, then its far end.',
};
function hint() {
  say(tool !== 'select' ? HINTS[tool] ?? `Click points along the ${NAMES[tool]}, from one side to the other. Double-click or press Enter to finish.`
    : m.ground ? 'Click a line, load, anchor or wall to edit it.'
      : m.holes.length ? 'Press Build the layers under Boreholes, or choose Ground to draw.' : 'Choose Ground to start drawing.', true);
}

// ---- View --------------------------------------------------------------------
/** Until someone moves the view themselves, the whole drawing stays in sight when the window changes. */
let framed = true;
function fit() {
  const W = canvas.clientWidth || 800, H = canvas.clientHeight || 500;
  const logs = m.holes.flatMap((h) => [[h.x, h.level], [h.x, h.level - h.strata.at(-1).base]]);
  const pts = m.ground ? [...m.ground, [m.ground[0][0], floorOf(m)], ...m.layers.flatMap((l) => l.points), ...logs] : logs.length ? logs : [[0, 0], [40, 20]];
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  view.k = Math.min((W - 110) / Math.max(1, x1 - x0), Math.max(60, H - 146) / Math.max(1, y1 - y0)); // room for load arrows under the buttons
  framed = true;
  view.x = (x0 + x1) / 2 - (W + 46) / 2 / view.k; // clear of the scale on the left
  view.y = (y0 + y1) / 2 + (H + 54) / 2 / view.k;
}
function zoom(factor, px = canvas.clientWidth / 2, py = canvas.clientHeight / 2) {
  framed = false;
  const x = view.x + px / view.k, y = view.y - py / view.k;
  view.k = Math.min(2000, Math.max(0.2, view.k * factor));
  view.x = x - px / view.k; view.y = y + py / view.k;
}
/** Change the view and glide there, so it is clear where the drawing went. */
let gliding = 0;
function glide(change) {
  cancelAnimationFrame(gliding);
  const from = { ...view };
  change();
  const to = { ...view }, start = performance.now(), W = canvas.clientWidth / 2, H = canvas.clientHeight / 2;
  if (calm()) { draw(); return; }
  // Follows the middle of the drawing and the logarithm of the scale, which looks even.
  const mid = (v) => [v.x + W / v.k, v.y - H / v.k], [a, b] = [mid(from), mid(to)];
  const frame = (now) => {
    const t = Math.min(1, Math.max(0, (now - start) / 200)), e = 1 - (1 - t) ** 3;
    if (t === 1) Object.assign(view, to);
    else {
      view.k = from.k * (to.k / from.k) ** e;
      view.x = a[0] + (b[0] - a[0]) * e - W / view.k; view.y = a[1] + (b[1] - a[1]) * e + H / view.k;
      gliding = requestAnimationFrame(frame);
    }
    draw();
  };
  gliding = requestAnimationFrame(frame);
}
const stopGliding = () => cancelAnimationFrame(gliding);
const nice = (raw) => { const p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 5, 10].map((s) => s * p).find((s) => s >= raw); };

// ---- Drawing -------------------------------------------------------------------
const path = (pts, close = '') => `M${pts.map(([x, y]) => `${X(x).toFixed(1)} ${Y(y).toFixed(1)}`).join('L')}${close}`;
const line = (cls, d, more = {}) => svg('path', { class: cls, d, ...more });
const lineOf = (p) => (p.kind === 'ground' ? m.ground : p.kind === 'water' ? m.water : m.layers[p.index]?.points);

function draw() {
  const W = canvas.clientWidth, H = canvas.clientHeight;
  if (!W) return;
  const out = [], [xEnd, yEnd] = [view.x + W / view.k, view.y - H / view.k], grid = nice(70 / view.k);
  for (let i = Math.ceil(view.x / grid); i * grid <= xEnd; i++) out.push(line('gridline', `M${X(i * grid)} 0V${H}`));
  for (let i = Math.ceil(yEnd / grid); i * grid <= view.y; i++) out.push(line('gridline', `M0 ${Y(i * grid)}H${W}`));

  if (m.ground) {
    const floor = Math.min(floorOf(m), ...m.layers.flatMap((l) => l.points.map((p) => p[1] - 1))), xs = breaks(m);
    // Drawn from the same bands the analysis uses, so the picture is what gets calculated.
    const fills = m.soils.map(() => '');
    for (let i = 1; i < xs.length; i++) {
      const [a, b] = [xs[i - 1], xs[i]], e = (b - a) * 1e-6;
      const mid = bandsAt(m, (a + b) / 2), L = tops(a + e), R = tops(b - e);
      for (const s of mid) {
        const top = [L, R].map((t) => t[s.top === mid[0].top ? 'ground' : nearestLine(s.top, (a + b) / 2)]);
        const under = s.bottom === -Infinity ? [floor, floor] : [L, R].map((t) => t[nearestLine(s.bottom, (a + b) / 2)]);
        fills[s.soil] += path([[a, top[0]], [b, top[1]], [b, under[1]], [a, under[0]]], 'Z');
      }
    }
    const old = m.at > 0 && m.stages[m.at - 1].ground;
    if (old && JSON.stringify(old) !== JSON.stringify(m.ground)) out.push(line('earlier', path(old)));
    fills.forEach((d, i) => d && out.push(line('fill', d, { fill: m.soils[i].colour, stroke: m.soils[i].colour })));
    if (m.floor !== null) out.push(line('hard', path([[m.ground[0][0], m.floor], [m.ground.at(-1)[0], m.floor]])));
  }
  if (m.ground && m.water) { // standing water
    const w = { ...m, layers: [{ soil: 0, points: m.water }] }, xs = breaks(w);
    for (let i = 1; i < xs.length; i++) {
      const [a, b] = [xs[i - 1], xs[i]], g = [a, b].map((x) => heightAt(m.ground, x)), l = [a, b].map((x) => heightAt(m.water, x));
      if (l[0] + l[1] > g[0] + g[1] + 1e-6) out.push(line('pond', path([[a, l[0]], [b, l[1]], [b, g[1]], [a, g[0]]], 'Z')));
    }
  }
  if (result) {
    // A tension crack ends the slip and runs straight up from there.
    const trim = (pts, k) => { if (!k) return pts; const up = heightAt(pts, pts.at(-1)[0]) >= pts[0][1]; return up ? [...pts.filter((p) => p[0] < k.x), [k.x, k.y], [k.x + 1e-6, k.top]] : [[k.x - 1e-6, k.top], [k.x, k.y], ...pts.filter((p) => p[0] > k.x)]; };
    const c = result.circle, shapes = { circle: c && trim(arc(c), c.crack), shape: result.shape && trim(result.shape.pts, result.shape.crack) }, main = shapes[result.governs], other = shapes[result.governs === 'shape' ? 'circle' : 'shape'];
    const top = withBuilt(m).ground.filter((p) => p[0] > main[0][0] && p[0] < main.at(-1)[0]);
    if (other) out.push(line('slip second', path(other)));
    out.push(line('mass', path([...main, ...top.reverse()], 'Z')), line('slip', path(main)));
    if (result.governs === 'circle') out.push(line('radius', path([[c.xa, c.ya], [c.cx, c.cy], [c.xb, c.yb]])), svg('circle', { class: 'centre', cx: X(c.cx), cy: Y(c.cy), r: 4 }));
  }
  if (result?.seepage) {
    const pts = result.seepage.line.filter(([x, y]) => y < heightAt(m.ground, x) - 1e-3);
    if (pts.length > 1) out.push(line('flowline', path(pts)));
  }
  if (tab === 'settle' && settled && !settled.wrong) { // drawn far larger than life, from the older ground
    const { points: pts, worst, before } = settled, scale = worst[1] ? 60 / view.k / Math.abs(worst[1]) : 0, base = ([x]) => heightAt(before.ground, x);
    out.push(line('sunk', path([...pts.map((p) => [p[0], base(p)]), ...pts.map((p) => [p[0], base(p) - p[1] * scale]).reverse()], 'Z')));
    if (scale) out.push(svg('text', { class: 'answer', x: X(worst[0]), y: Y(base(worst) - worst[1] * scale) + (worst[1] > 0 ? 36 : -14), 'text-anchor': 'middle' }, `${mm(worst[1])} mm`));
  }
  if (tab === 'move' && ground?.shear) {
    ground.elements.forEach((e, i) => { if (ground.shear[i] > 0.08) out.push(svg('path', { class: 'strain', 'fill-opacity': (0.1 + 0.75 * ground.shear[i]).toFixed(2), d: path(e, 'Z') })); });
    if (ground.F) out.push(svg('text', { class: 'answer', x: X((m.ground[0][0] + m.ground.at(-1)[0]) / 2), y: Y(Math.max(...m.ground.map((p) => p[1]))) - 34, 'text-anchor': 'middle' }, `FS = ${ground.F.toFixed(2)}`));
  }
  if (tab === 'move' && ground?.moved) { // the mesh after loading, drawn far larger than life
    const scale = ground.most ? 45 / view.k / ground.most : 0, at = (i) => { const [x, y, dx, dy] = ground.moved[i]; return [x + dx * scale, y + dy * scale]; };
    out.push(svg('path', { class: 'moved', d: ground.elements.map((e) => path(e.map(at), 'Z')).join('') }));
  }
  const chosen = (kind, index) => pick?.kind === kind && (index === undefined || pick.index === index);
  m.layers.forEach((l, i) => out.push(line(chosen('layer', i) ? 'edge on' : 'edge', path(l.points)), line('grab', path(l.points), { 'data-kind': 'layer', 'data-index': i })));
  if (m.water) {
    const mid = m.water[Math.floor(m.water.length / 2)];
    out.push(line(chosen('water') ? 'waterline on' : 'waterline', path(m.water)), line('waterline', `M${X(mid[0]) - 6} ${Y(mid[1]) - 11}h12l-6 9z`), line('grab', path(m.water), { 'data-kind': 'water', 'data-index': 0 }));
  }
  if (m.ground) out.push(line(chosen('ground') ? 'surface-line on' : 'surface-line', path(m.ground)), line('grab', path(m.ground), { 'data-kind': 'ground', 'data-index': 0 }));
  m.built.forEach((b) => {
    const q = blocksOf(b), k = m.built.filter((o) => o.kind === b.kind).indexOf(b) + 1, tall = q.at(-1);
    for (const r of q) out.push(svg('rect', { class: 'solid', 'data-goto': 'built', x: X(r.x1), y: Y(r.y2), width: (r.x2 - r.x1) * view.k, height: (r.y2 - r.y1) * view.k }));
    if (b.kind === 'footing' && b.V > 0) out.push(line('surcharge thick', `M${X(b.x)} ${Y(tall.y2) - 40}V${Y(tall.y2) - 2}m-5-8 5 8 5-8`));
    out.push(svg('text', { class: 'mark', x: X((tall.x1 + tall.x2) / 2), y: Y(tall.y2) - (b.kind === 'footing' && b.V > 0 ? 46 : 8), 'text-anchor': 'middle' }, `${b.kind === 'wall' ? 'Wall' : 'Footing'} ${k}`));
  });
  m.holes.forEach((h) => out.push(...stick(h)));
  if (m.ground) {
    for (const l of m.loads) {
      const n = Math.max(2, Math.round((l.x2 - l.x1) * view.k / 22));
      const at = Array.from({ length: n + 1 }, (_, i) => l.x1 + (l.x2 - l.x1) * i / n), y = (x) => Y(heightAt(m.ground, x));
      out.push(line('surcharge', at.map((x) => `M${X(x)} ${y(x) - 24}V${y(x) - 3}m-3-5 3 5 3-5`).join('') + `M${at.map((x) => `${X(x)} ${y(x) - 24}`).join('L')}`), line('grab', `M${at.map((x) => `${X(x)} ${y(x) - 18}`).join('L')}`, { 'data-goto': 'loads' }));
      out.push(svg('text', { class: 'mark', x: X((l.x1 + l.x2) / 2), y: y((l.x1 + l.x2) / 2) - 31, 'text-anchor': 'middle' }, `${show(l.q)} kPa`));
    }
    m.anchors.forEach((a, i) => {
      const y1 = heightAt(m.ground, a.x), L = Math.hypot(a.x2 - a.x, a.y2 - y1) || 1, t = Math.max(0, 1 - a.bond / L), start = [a.x + (a.x2 - a.x) * t, y1 + (a.y2 - y1) * t];
      out.push(line('anchor', path([[a.x, y1], [a.x2, a.y2]])), line('bond', path([start, [a.x2, a.y2]])), line('grab', path([[a.x, y1], [a.x2, a.y2]]), { 'data-goto': 'loads' }), svg('rect', { class: 'head', x: X(a.x) - 4, y: Y(y1) - 4, width: 8, height: 8 }),
        svg('text', { class: 'mark', x: X(a.x2) + (a.x2 >= a.x ? 7 : -7), y: Y(a.y2) + 4, 'text-anchor': a.x2 >= a.x ? 'start' : 'end' }, `Anchor ${i + 1}`));
    });
    const xs = breaks(m), widest = new Map();
    // Name each soil where its band is thickest.
    for (let i = 1; i < xs.length; i++) {
      const x = (xs[i - 1] + xs[i]) / 2;
      for (const s of bandsAt(m, x)) {
        const bottom = Math.max(s.bottom, floorOf(m)), size = Math.min((s.top - bottom) * 3, xs[i] - xs[i - 1]);
        if ((s.top - bottom) * view.k > 18 && size > (widest.get(s.soil)?.size ?? 0)) widest.set(s.soil, { size, x, y: (s.top + bottom) / 2 });
      }
    }
    widest.forEach((p, i) => out.push(svg('text', { class: 'soil-name', x: X(p.x), y: Y(p.y) + 4, 'text-anchor': 'middle' }, m.soils[i].name)));
  }
  if (result) {
    const c = result.circle, pts = result.shape?.pts, mid = pts && (pts[0][0] + pts.at(-1)[0]) / 2;
    const [x, y] = result.governs === 'circle' ? [X(c.cx) + 9, Y(c.cy) - 6] : [X(mid), Y(Math.max(...m.ground.map((p) => p[1]))) - 48];
    out.push(svg('text', { class: 'answer', x, y: Math.max(22, y), 'text-anchor': result.governs === 'circle' ? 'start' : 'middle' }, `FS = ${result.lowest.toFixed(3)}`));
  }
  const p = pick && lineOf(pick);
  if (p) p.forEach(([x, y], i) => out.push(svg('rect', { class: i === pick.vertex ? 'node on' : 'node', x: X(x) - 5, y: Y(y) - 5, width: 10, height: 10, 'data-vertex': i })));
  if (draft) {
    const pts = cursor && !draft.typed ? [...draft.pts, cursor] : draft.pts;
    if (pts.length) out.push(line('draft', draft.kind === 'load' ? path(pts.map(([x]) => [x, m.ground ? heightAt(m.ground, x) : 0])) : path(pts)));
    draft.pts.forEach(([x, y]) => out.push(svg('circle', { class: 'draft-dot', cx: X(x), cy: Y(y), r: 4 })));
  }
  if (measure) out.push(line('draft', path(measure.length === 1 && cursor ? [measure[0], cursor] : measure)));
  if (cursor && tool !== 'select') out.push(line('cross', `M${X(cursor[0])} 0V${H}M0 ${Y(cursor[1])}H${W}`));
  // Scales along the edges, on top of everything.
  out.push(line('ruler', `M0 ${H - 22}H${W}V${H}H0ZM0 0H46V${H}H0Z`));
  for (let i = Math.ceil((view.x + 60 / view.k) / grid); i * grid <= xEnd; i++) out.push(svg('text', { class: 'tick', x: X(i * grid), y: H - 7, 'text-anchor': 'middle' }, show(i * grid)));
  for (let i = Math.ceil((yEnd + 34 / view.k) / grid); i * grid <= view.y; i++) out.push(svg('text', { class: 'tick', x: 40, y: Y(i * grid) + 4, 'text-anchor': 'end' }, show(i * grid)));
  out.push(svg('text', { class: 'tick', x: 40, y: H - 7, 'text-anchor': 'end' }, 'm'));
  canvas.replaceChildren(svg('svg', { width: W, height: H, 'aria-hidden': 'true' }, ...out));
  $('empty').hidden = Boolean(m.ground || draft || m.holes.length);
}
/** A borehole as a narrow column of its soils, with its water level and blow counts. */
function stick(h) {
  const x = X(h.x), y = (d) => Y(h.level - d), out = [], end = h.strata.at(-1).base;
  let top = 0;
  for (const s of h.strata) {
    const soil = m.soils.find((o) => o.name.toLowerCase() === s.name.toLowerCase());
    out.push(svg('rect', { class: 'log', x: x - 6, y: y(top), width: 12, height: (s.base - top) * view.k, fill: soil?.colour ?? '#fff' }));
    top = s.base;
  }
  out.push(svg('text', { class: 'mark', x, y: y(0) - 9, 'text-anchor': 'middle' }, h.name));
  if (h.water !== null) out.push(line('log-water', `M${x - 22} ${y(h.water)}h14M${x - 20} ${y(h.water) - 9}h10l-5 7z`));
  let last = -Infinity;
  for (const [d, n] of h.spt) if (d <= end && y(d) - last > 13) { last = y(d); out.push(svg('text', { class: 'blows', x: x + 10, y: last + 4 }, `N ${show(n)}`)); }
  return out;
}
// Heights of every line at x, held under the ground as the analysis does.
const tops = (x) => { const g = heightAt(m.ground, x); return { ground: g, ...Object.fromEntries(m.layers.map((l, i) => [i, Math.min(g, heightAt(l.points, x))])) }; };
const nearestLine = (y, x) => { const t = tops(x); return Object.keys(t).reduce((a, k) => (Math.abs(t[k] - y) < Math.abs(t[a] - y) ? k : a)); };

// ---- Pointer -------------------------------------------------------------------
function place(e, skip) {
  const r = canvas.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
  const w = [view.x + px / view.k, view.y - py / view.k];
  const all = [m.ground, m.water, ...m.layers.map((l) => l.points), draft?.pts, ...m.holes.map((h) => [[h.x, h.level], ...h.strata.map((s) => [h.x, tidy(h.level - s.base)])])].filter(Boolean).flat();
  let near = null, best = 11;
  for (const p of all) { if (p === skip) continue; const d = Math.hypot(X(p[0]) - px, Y(p[1]) - py); if (d < best) { best = d; near = p; } }
  if (near) return [...near];
  const s = Number($('snap').value);
  const out = s ? w.map((v) => tidy(Math.round(v / s) * s)) : w.map(tidy);
  if (e.shiftKey && draft?.pts.length) out[1] = draft.pts.at(-1)[1];
  return out;
}
let drag = null;
const fingers = new Map();
canvas.addEventListener('pointerdown', (e) => {
  if (e.button > 1) return;
  stopGliding();
  if (document.activeElement?.closest('#panel')) document.activeElement.blur(); // finish that edit first
  canvas.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size === 2) { drag = { pinch: spread() }; return; }
  const node = e.target.closest?.('[data-vertex]'), grab = e.target.closest?.('[data-kind]');
  if (e.button === 1 || tool === 'select') {
    if (node && e.button === 0) { pick.vertex = Number(node.dataset.vertex); drag = { vertex: pick.vertex, before: snap() }; refresh(); return; }
    if (grab && e.button === 0) { pick = { kind: grab.dataset.kind, index: Number(grab.dataset.index), vertex: null }; tab = 'lines'; refresh(); return; }
    drag = { pan: [e.clientX, e.clientY], at: { ...view }, still: true, goto: e.button === 0 && e.target.closest?.('[data-goto]')?.dataset.goto };
    return;
  }
  drag = { click: [e.clientX, e.clientY] };
});
const spread = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
canvas.addEventListener('pointermove', (e) => {
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (drag?.pinch && fingers.size === 2) {
    const s = spread(), r = canvas.getBoundingClientRect();
    view.x -= (s.x - drag.pinch.x) / view.k; view.y += (s.y - drag.pinch.y) / view.k;
    zoom(s.d / drag.pinch.d, s.x - r.left, s.y - r.top);
    draw();
    drag.pinch = s;
    return;
  }
  if (drag?.pan) {
    if (Math.hypot(e.clientX - drag.pan[0], e.clientY - drag.pan[1]) > 3) drag.still = false;
    if (!drag.still) framed = false;
    view.x = drag.at.x - (e.clientX - drag.pan[0]) / view.k; view.y = drag.at.y + (e.clientY - drag.pan[1]) / view.k;
    draw();
    return;
  }
  const pts = pick && lineOf(pick);
  if (drag?.vertex !== undefined && pts) {
    const p = pts[drag.vertex], [x, y] = place(e, p);
    p[0] = between(pts, drag.vertex, x); p[1] = y;
    result = null;
    draw();
  }
  cursor = place(e, pts?.[drag?.vertex]);
  $('where').textContent = `x ${cursor[0].toFixed(2)}  y ${cursor[1].toFixed(2)}`;
  if (tool !== 'select') draw();
});
const between = (pts, i, x) => tidy(Math.min((pts[i + 1]?.[0] ?? Infinity) - GAP, Math.max((pts[i - 1]?.[0] ?? -Infinity) + GAP, x)));
canvas.addEventListener('pointerup', (e) => {
  const d = drag, many = fingers.size > 1;
  fingers.delete(e.pointerId);
  if (many) return;
  drag = null;
  if (d?.vertex !== undefined) commit(d.before);
  else if (d?.pan && d.still && d.goto) { pick = null; tab = d.goto; refresh(); }
  else if (d?.pan && d.still && pick) { pick = null; refresh(); }
  else if (d?.click && Math.hypot(e.clientX - d.click[0], e.clientY - d.click[1]) < 12) point(place(e));
});
canvas.addEventListener('pointercancel', (e) => { fingers.delete(e.pointerId); if (drag?.vertex !== undefined) commit(drag.before); drag = null; });
canvas.addEventListener('pointerleave', () => { if (!drag) { cursor = null; draw(); } });
canvas.addEventListener('dblclick', () => { if (draft) finish(); });
canvas.addEventListener('contextmenu', (e) => { if (draft) { e.preventDefault(); finish(); } });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  stopGliding();
  const r = canvas.getBoundingClientRect();
  zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
  draw();
}, { passive: false });

// ---- Tools ---------------------------------------------------------------------
const NAMES = { ground: 'ground', layer: 'layer line', water: 'water table', load: 'load', anchor: 'anchor', cut: 'bottom of the cut', fill: 'top of the fill', wall: 'wall', footing: 'footing' };
function use(next) {
  if (next !== 'select' && next !== 'ground' && next !== 'measure' && !m.ground) { say('Draw the ground surface first.'); return; }
  tool = next; pick = null; measure = next === 'measure' ? [] : null;
  draft = NAMES[next] ? { kind: next, pts: [] } : null;
  hint();
  refresh();
}
function point(p) {
  if (tool === 'measure') {
    if (measure.length === 2) measure = [];
    measure.push(p);
    if (measure.length === 2) {
      const dx = measure[1][0] - measure[0][0], dy = measure[1][1] - measure[0][1];
      say(`Distance ${Math.hypot(dx, dy).toFixed(3)} m, across ${Math.abs(dx).toFixed(3)} m, up ${dy.toFixed(3)} m, angle ${(Math.atan2(Math.abs(dy), Math.abs(dx)) * 180 / Math.PI).toFixed(2)}°.`);
    }
    draw();
    return;
  }
  if (!draft) return;
  const pts = draft.pts, last = pts.at(-1);
  if (draft.kind === 'wall') { // upright, so the two points may share an x
    pts.push(last ? p : [p[0], tidy(heightAt(m.ground, p[0]))]);
    if (pts.length === 2) finish(); else draw();
    return;
  }
  if (last && Math.abs(p[0] - last[0]) < GAP) {
    // The second press of a double-click lands on the same place.
    if (Math.abs(p[1] - last[1]) > GAP) say('Each point must be further across than the last. For a near-vertical face, move across by at least 0.01 m.');
    return;
  }
  if (pts.length > 1 && Math.sign(p[0] - last[0]) !== Math.sign(last[0] - pts[0][0])) { say('Keep going the same way: a line cannot double back.'); return; }
  if (draft.kind === 'anchor' && !last) p = [p[0], tidy(heightAt(m.ground, p[0]))];
  pts.push(p);
  if (['load', 'anchor', 'footing'].includes(draft.kind) && pts.length === 2) { finish(); return; }
  draw();
}
function finish() {
  if (!draft) return;
  const { kind, pts } = draft;
  if (pts.length < 2) { say('Add at least two points, or press Esc to stop.'); return; }
  if (kind === 'wall' && pts[1][1] - pts[0][1] < 0.5) { pts.pop(); say('The top must be at least 0.5 m above the foot. Click it again.'); draw(); return; }
  if (kind === 'footing' && (Math.abs(pts[1][0] - pts[0][0]) < 0.2 || pts[0][1] > Math.min(heightAt(m.ground, pts[0][0]), heightAt(m.ground, pts[1][0])))) { pts.pop(); say('A footing must be at least 0.2 m wide, with its underside in the ground. Click the second corner again.'); draw(); return; }
  if (!['anchor', 'wall'].includes(kind) && pts[0][0] > pts.at(-1)[0]) pts.reverse();
  if (kind === 'anchor' && pts[1][1] >= heightAt(m.ground, pts[1][0])) { pts.pop(); say('The far end of an anchor must be below the ground. Click it again.'); draw(); return; }
  const first = !m.ground, count = JSON.stringify(m.ground);
  draft = null; tool = 'select';
  let next = null;
  change(() => {
    if (kind === 'ground') { m.ground = pts; next = { kind, index: 0, vertex: null }; }
    if (kind === 'cut') excavate(m, pts);
    if (kind === 'fill') fill(m, pts);
    if (kind === 'wall') addWall(m, ...pts);
    if (kind === 'footing') m.built.push({ kind, x: tidy((pts[0][0] + pts[1][0]) / 2), base: pts[0][1], B: tidy(pts[1][0] - pts[0][0]), t: 0.5, V: 100 });
    if (kind === 'water') { m.water = pts; next = { kind, index: 0, vertex: null }; }
    if (kind === 'layer') { m.layers.push({ soil: addSoil(m), points: pts }); next = { kind, index: m.layers.length - 1, vertex: null }; }
    if (kind === 'load') m.loads.push({ x1: pts[0][0], x2: pts[1][0], q: 10 });
    if (kind === 'anchor') m.anchors.push({ x: pts[0][0], x2: pts[1][0], y2: pts[1][1], bond: tidy(Math.min(5, Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) / 2)), T: 100 });
  });
  if (['cut', 'fill'].includes(kind) && JSON.stringify(m.ground) === count) { say(kind === 'cut' ? 'Nothing was cut: that line is above the ground.' : 'Nothing was filled: that line is below the ground.'); refresh(); return; }
  pick = next;
  tab = ['load', 'anchor'].includes(kind) ? 'loads' : ['wall', 'footing'].includes(kind) ? 'built' : 'lines';
  if (first) fit();
  say({ ground: 'Ground added. Add layer lines, or go to Soils and enter the soil values.', layer: 'Layer added with a new soil below it. Enter its values under Soils.', water: 'Water table added.', cut: 'Ground cut.', fill: 'Filled. The old ground is now a layer line. Enter the values of the soil named Fill under Soils.', load: 'Load added at 10 kPa. Change its size under Loads.', anchor: 'Anchor added at 100 kN for each metre along the slope. Change it under Loads.', wall: `Wall added in usual proportions.${JSON.stringify(m.ground) === count ? '' : ' The gap behind it is filled with the soil named Fill.'} Change its sizes under Walls.`, footing: 'Footing added with 100 kN for each metre of length. Change it under Walls.' }[kind]);
  refresh();
}
function cancel() {
  if (draft?.pts.length) { draft.pts = []; say('Line cancelled.'); draw(); return; }
  use('select');
}
function erase() {
  const pts = pick && lineOf(pick);
  if (!pts) return;
  const { kind, index, vertex } = pick;
  if (vertex !== null && pts.length > 2) { change(() => pts.splice(vertex, 1)); pick.vertex = null; refresh(); return; }
  if (vertex !== null) { say('A line needs at least two points.'); return; }
  pick = null;
  change(() => { if (kind === 'ground') m.ground = null; else if (kind === 'water') m.water = null; else m.layers.splice(index, 1); });
}

// ---- Command line ----------------------------------------------------------------
const COMMANDS = {
  ground: () => use('ground'), layer: () => use('layer'), water: () => use('water'), load: () => use('load'), anchor: () => use('anchor'), cut: () => use('cut'), fill: () => use('fill'), wall: () => use('wall'), footing: () => use('footing'), stage: () => newStage(), borehole: () => { tab = 'holes'; addHole(); refresh(); }, measure: () => use('measure'), select: () => use('select'),
  fit: () => glide(fit), undo: () => step(undo, redo), redo: () => step(redo, undo), end: finish, calculate,
  help: () => $('help').showModal(),
};
$('command').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.target.value = ''; cancel(); return; }
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const text = e.target.value.trim().toLowerCase();
  e.target.value = '';
  if (!text) { if (draft) finish(); return; }
  const xy = /^(@?)\s*([+-]?[\d.]+(?:e[+-]?\d+)?)\s*[,;\s]\s*([+-]?[\d.]+(?:e[+-]?\d+)?)$/.exec(text);
  if (xy) {
    if (tool === 'select') { say('Choose what to draw first, for example ground.'); return; }
    const from = xy[1] ? (draft?.pts ?? measure)?.at(-1) ?? [0, 0] : [0, 0];
    const p = [tidy(from[0] + Number(xy[2])), tidy(from[1] + Number(xy[3]))];
    if (!p.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e5)) { say('That is not a usable coordinate.'); return; }
    const count = draft?.pts.length;
    point(p);
    if (draft && draft.pts.length > count) say(`Points so far: ${draft.pts.length}. Press Enter on an empty line to finish.`);
    return;
  }
  const name = Object.keys(COMMANDS).find((k) => k === text) ?? Object.keys(COMMANDS).find((k) => k.startsWith(text));
  if (name) COMMANDS[name](); else say(`“${text}” is not a command. Type help to see them.`);
});
addEventListener('keydown', (e) => {
  if (e.target.closest('input, select, textarea, dialog')) return;
  const key = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && key === 'z') { e.preventDefault(); if (e.shiftKey) step(redo, undo); else step(undo, redo); return; }
  if ((e.ctrlKey || e.metaKey) && key === 'y') { e.preventDefault(); step(redo, undo); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (key === 'escape') cancel();
  if (key === 'enter' && draft && !e.target.closest('button, a, summary')) finish();
  if ((key === 'delete' || key === 'backspace') && pick) { e.preventDefault(); erase(); }
});

// ---- Side panel ------------------------------------------------------------------
/** A number box that only ever stores a usable value. */
function field(label, unit, get, set, { min = -1e5, max = 1e5, optional = false, bare = false } = {}) {
  const input = el('input', { type: 'text', inputmode: 'decimal', 'aria-label': unit ? `${label}, ${unit}` : label, autocomplete: 'off' });
  const note = el('p', { class: 'error', hidden: true });
  const value = get();
  input.value = value === null ? '' : show(value);
  input.addEventListener('change', () => {
    const text = input.value.trim(), n = Number(text);
    const bad = text === '' ? !optional : !Number.isFinite(n) || n < min || n > max;
    input.setAttribute('aria-invalid', String(bad));
    note.hidden = !bad;
    note.textContent = bad ? (min > -1e5 || max < 1e5 ? `Enter a number from ${show(min)} to ${show(max)}.` : 'Enter a number.') : '';
    if (bad) return;
    typing = true;
    try { change(() => set(text === '' ? null : n)); } finally { typing = false; }
    const now = get();
    input.value = now === null ? '' : show(now); // it may have been held between its neighbours
  });
  const box = el('div', { class: 'box' }, input, unit && !bare && el('span', { class: 'unit' }, unit));
  return bare ? box : el('div', { class: 'field' }, el('label', {}, el('span', { class: 'name' }, label), box), note);
}
const button = (text, onclick, cls = 'quiet', more = {}) => el('button', { type: 'button', class: cls, onclick, ...more }, ...[text].flat());
/** A folded part of a soil card that stays as it was left when the panel is built again. */
const unfolded = new Set();
function more(i, key, title, inside) {
  const id = `${i}.${key}`, d = el('details', { ontoggle: () => { if (d.open) unfolded.add(id); else unfolded.delete(id); } }, el('summary', {}, title), el('div', { class: 'inner' }, ...inside().filter(Boolean)));
  d.open = unfolded.has(id);
  return d;
}
function soilPicker(label, get, set) {
  const s = el('select', { 'aria-label': label, onchange: () => change(() => set(Number(s.value))) }, ...m.soils.map((o, i) => el('option', { value: i, 'data-own': '' }, o.name)));
  s.value = String(get());
  return el('div', { class: 'box' }, s);
}
function points(pts) {
  return el('div', {}, el('table', { class: 'points' }, el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Point'), el('th', { scope: 'col' }, 'x (m)'), el('th', { scope: 'col' }, 'y (m)'), el('th', {}, el('span', { class: 'sr' }, 'Remove')))),
    el('tbody', {}, ...pts.map((p, i) => el('tr', { class: i === pick.vertex ? 'on' : null }, el('th', { scope: 'row' }, String(i + 1)),
      el('td', {}, field(`Point ${i + 1} x`, 'm', () => p[0], (v) => { p[0] = between(pts, i, v); }, { bare: true })),
      el('td', {}, field(`Point ${i + 1} y`, 'm', () => p[1], (v) => { p[1] = v; }, { bare: true })),
      el('td', {}, pts.length > 2 && button('×', () => { pick.vertex = null; change(() => pts.splice(i, 1)); }, 'quiet', { 'aria-label': `Remove point ${i + 1}` })))))),
  button('Add a point after the last', () => change(() => { const [x, y] = pts.at(-1); pts.push([tidy(x + 5), y]); }), 'add'));
}
function lineCard(kind, index, name, extra) {
  const on = pick?.kind === kind && pick.index === index;
  return el('div', { class: on ? 'card on' : 'card' },
    el('div', { class: 'card-top' }, button(name, () => { pick = on ? null : { kind, index, vertex: null }; refresh(); }, 'link', { 'aria-expanded': String(on) }),
      button('Delete', () => { pick = { kind, index, vertex: null }; erase(); }, 'quiet', { 'aria-label': `Delete ${name}` })),
    extra, on && points(lineOf(pick)));
}
let notes = []; // what to know about the last import or build
function addHole() {
  if (m.holes.length >= MAX_HOLES) { say(`A section can have up to ${MAX_HOLES} boreholes.`); return; }
  const last = m.holes.at(-1), x = last ? tidy(last.x + 20) : m.ground ? m.ground[0][0] : 0;
  let n = m.holes.length + 1;
  while (m.holes.some((h) => h.name === `BH${n}`)) n++;
  change(() => m.holes.push({ name: `BH${n}`, x, level: m.ground ? tidy(heightAt(m.ground, x)) : last?.level ?? 10, water: null, spt: [], strata: last ? structuredClone(last.strata) : [{ name: 'Soil 1', base: 5 }] }));
  if (!m.ground) { fit(); draw(); }
  say(`BH${n} added. Enter its distance, level and soils.`);
}
function buildLayers() {
  const first = !m.ground, before = snap();
  try { notes = build(m); } catch (e) { m = JSON.parse(before); say(e.message); return; }
  pick = null; draft = null; tool = 'select';
  commit(before);
  if (first) fit();
  say('Layers built from the boreholes. Next, enter the soil values under Soils.');
  refresh();
}
function newStage() {
  if (!m.ground) { say('Draw the ground surface first.'); return; }
  if (m.stages.length >= MAX_STAGES) { say(`A section can have up to ${MAX_STAGES} stages.`); return; }
  change(() => addStage(m));
  pick = null; tab = 'lines';
  say(`${m.stages[m.at].name} starts as a copy. Now cut, fill or change the water.`);
  refresh();
  $('stage-name')?.select();
}
function stageCard() {
  const name = el('input', { type: 'text', id: 'stage-name', maxlength: 60, 'aria-label': 'Stage name', autocomplete: 'off', onchange: () => change(() => { m.stages[m.at].name = name.value.trim() || `Stage ${m.at + 1}`; }) });
  name.value = m.stages[m.at].name;
  return el('div', { class: 'card' }, el('div', { class: 'card-top' }, el('div', { class: 'box' }, name),
    m.stages.length > 1 && button('Delete stage', () => { change(() => removeStage(m, m.at)); pick = null; say('Stage deleted. You can undo it.'); refresh(); }, 'quiet')));
}
function stageBar() {
  $('stages').hidden = !m.ground;
  $('stages').replaceChildren(...m.stages.map((s, i) => {
    const a = answerOf(i);
    return el('button', { type: 'button', 'aria-pressed': String(i === m.at), onclick: () => { goTo(i); $('stages').children[i]?.focus(); } }, el('span', { 'data-own': '' }, s.name), a && el('span', { class: 'num' }, a.lowest.toFixed(2)));
  }), el('button', { type: 'button', class: 'plus', onclick: newStage }, 'Add stage'));
}
function stageTable() {
  return el('table', { class: 'values' }, el('caption', {}, 'Every stage'), el('tbody', {}, ...m.stages.map((s, i) => {
    const a = answerOf(i), ok = a && a.lowest >= m.target;
    return el('tr', {}, el('th', { scope: 'row', 'data-own': '' }, s.name), el('td', { class: 'num' }, a ? a.lowest.toFixed(3) : '–'), el('td', {}, a ? el('span', { class: ok ? 'verdict ok' : 'verdict low' }, `${ok ? 'Meets' : 'Below'} ${show(m.target)}`) : problems(stageOf(m, i)).length ? 'Not ready' : 'Not calculated'));
  })));
}
/** The usual engineering name, beside the plain words. */
const term = (name) => el('small', { class: 'term' }, ` (${name})`);
let limitsOpen = true;
function limits(...items) {
  const box = el('details', { class: 'limits' }, el('summary', {}, 'Assumptions and limits'), el('ul', { class: 'bullets' }, ...items.map((t) => el('li', {}, t))));
  box.open = limitsOpen;
  box.addEventListener('toggle', () => { limitsOpen = box.open; });
  return box;
}
const PANELS = {
  lines: () => [
    m.ground && stageCard(),
    m.ground ? lineCard('ground', 0, 'Ground surface', el('label', { class: 'inline' }, 'Soil below', soilPicker('Soil below the ground surface', () => m.soil, (v) => { m.soil = v; }))) : el('p', { class: 'hint' }, 'No ground yet. Choose Ground in the toolbar and click points from left to right.'),
    ...m.layers.map((l, i) => lineCard('layer', i, `Layer line ${i + 1}`, el('label', { class: 'inline' }, 'Soil below', soilPicker(`Soil below layer line ${i + 1}`, () => l.soil, (v) => { l.soil = v; })))),
    m.water && lineCard('water', 0, 'Water table'),
  ],
  soils: () => [...m.soils.map((s, i) => {
    const preset = el('select', { 'aria-label': `Typical values for ${s.name}`, onchange: () => preset.value && change(() => Object.assign(s, PRESETS[Number(preset.value)][1])) },
      el('option', { value: '' }, 'Fill with typical values'), ...PRESETS.map(([n], k) => el('option', { value: k }, n)));
    const name = el('input', { type: 'text', maxlength: 60, 'aria-label': 'Soil name', onchange: () => change(() => { s.name = name.value.trim() || `Soil ${i + 1}`; }) });
    name.value = s.name;
    const colour = el('input', { type: 'color', 'aria-label': `Colour of ${s.name}`, onchange: () => change(() => { s.colour = colour.value; }) });
    colour.value = s.colour;
    return el('div', { class: 'card' }, el('div', { class: 'card-top' }, colour, el('div', { class: 'box' }, name), m.soils.length > 1 && button('Delete', () => change(() => removeSoil(m, i)), 'quiet', { 'aria-label': `Delete ${s.name}` })),
      el('div', { class: 'pair' },
        field('Unit weight above water', 'kN/m³', () => s.g, (v) => { s.g = v; }, { min: 1, max: 40 }), field('Unit weight below water', 'kN/m³', () => s.gsat, (v) => { s.gsat = v; }, { min: 1, max: 40 }),
        field('Cohesion', 'kPa', () => s.c, (v) => { s.c = v; }, { min: 0, max: 1e4 }), field('Friction angle', '°', () => s.phi, (v) => { s.phi = v; }, { min: 0, max: 60 })),
      el('div', { class: 'box' }, preset),
      more(i, 'flow', 'For water flow', () => [field('Permeability', 'm/s', () => s.k, (v) => { s.k = v; }, { min: 1e-14, max: 10, optional: true }), el('p', { class: 'hint' }, 'Rough guide: gravel 1e-2, clean sand 1e-4, silt 1e-7, clay 1e-9.')]),
      more(i, 'settle', 'For settlement', () => {
        const law = el('select', { 'aria-label': `How ${s.name} settles`, onchange: () => change(() => { s.law = law.value || null; }) }, el('option', { value: '' }, 'Choose how it settles'), el('option', { value: 'clay' }, 'Clay, by compression index'), el('option', { value: 'stiff' }, 'Sand or rock, by stiffness'), el('option', { value: 'none' }, 'Does not settle'));
        law.value = s.law ?? '';
        const f = (label, key, unit, min, max) => field(label, unit, () => s[key], (v) => { s[key] = v; }, { min, max, optional: true });
        return [el('div', { class: 'box' }, law),
          s.law === 'clay' && el('div', { class: 'pair' }, f('Void ratio', 'e0', '', 0.05, 20), f('Compression index', 'Cc', '', 1e-4, 20), f('Recompression index', 'Cr', '', 1e-5, 20), f('Overconsolidation ratio', 'ocr', '', 1, 100)),
          s.law === 'stiff' && f('Stiffness with no sideways movement', 'M', 'kPa', 1, 1e8), s.law === 'stiff' && el('p', { class: 'hint' }, 'The constrained modulus. Rough guide: loose sand 15000, dense sand 60000.')];
      }),
      more(i, 'move', 'For ground movement', () => [field('Stiffness', 'kPa', () => s.E, (v) => { s.E = v; }, { min: 1, max: 1e8, optional: true }), el('p', { class: 'hint' }, 'Young’s modulus. Rough guide: soft clay 5000, stiff clay 25000, loose sand 15000, dense sand 50000.')]));
  }), button('Add soil', () => change(() => addSoil(m)), 'add'), activeProject()?.layers.length > 0 && button('Take soils from the project', takeSoils, 'add'), el('p', { class: 'hint' }, 'Typical values are rough guides. Replace them with results from your site.')],
  loads: () => [...m.loads.map((l, i) => el('div', { class: 'card' }, el('div', { class: 'card-top' }, el('b', {}, `Load ${i + 1}`), button('Delete', () => change(() => m.loads.splice(i, 1)), 'quiet', { 'aria-label': `Delete load ${i + 1}` })),
    el('div', { class: 'pair' }, field('From x', 'm', () => l.x1, (v) => { l.x1 = Math.min(v, l.x2 - GAP); }), field('To x', 'm', () => l.x2, (v) => { l.x2 = Math.max(v, l.x1 + GAP); }), field('Pressure', 'kPa', () => l.q, (v) => { l.q = v; }, { min: 0 })))),
  !m.loads.length && !m.anchors.length && el('p', { class: 'hint' }, 'No loads or anchors. Choose Load or Anchor in the toolbar and click its two ends.'),
  ...m.anchors.map((a, i) => el('div', { class: 'card' }, el('div', { class: 'card-top' }, el('b', {}, `Anchor ${i + 1}`), button('Delete', () => change(() => m.anchors.splice(i, 1)), 'quiet', { 'aria-label': `Delete anchor ${i + 1}` })),
    el('div', { class: 'pair' }, field('Head at x', 'm', () => a.x, (v) => { a.x = v; }), field('Force', 'kN/m', () => a.T, (v) => { a.T = v; }, { min: 0 }), field('End x', 'm', () => a.x2, (v) => { a.x2 = v; }), field('End y', 'm', () => a.y2, (v) => { a.y2 = v; }), field('Bonded length', 'm', () => a.bond, (v) => { a.bond = v; }, { min: 0.1, max: 1000 })),
    el('p', { class: 'hint' }, 'Force for each metre along the slope: the design force of one anchor divided by the spacing. For a soil nail, make the whole length bonded.'))),
  el('div', { class: 'card' }, el('b', {}, 'Earthquake'), field('Sideways force as a share of weight', '', () => m.kh, (v) => { m.kh = v; }, { min: 0, max: 1 }))],
  built: () => [...m.built.map((b, i) => {
    const wall = b.kind === 'wall', name = `${wall ? 'Wall' : 'Footing'} ${m.built.slice(0, i + 1).filter((o) => o.kind === b.kind).length}`;
    const size = (label, key, min = 0.05, unit = 'm') => field(label, unit, () => b[key], (v) => { b[key] = v; }, { min, max: unit === 'm' ? 1000 : 1e6 });
    const place = (label, key) => field(label, 'm', () => b[key], (v) => { b[key] = v; });
    return el('div', { class: 'card' }, el('div', { class: 'card-top' }, el('b', {}, name), button('Delete', () => change(() => m.built.splice(i, 1)), 'quiet', { 'aria-label': `Delete ${name}` })),
      el('div', { class: 'pair' }, ...(wall ? [place('Front of stem at x', 'x'), place('Underside level', 'base'), size('Total height', 'H'), size('Base width', 'B'), size('Toe length', 'toe', 0), size('Stem thickness', 'ts'), size('Base thickness', 'tb')]
        : [place('Middle at x', 'x'), place('Underside level', 'base'), size('Width', 'B'), size('Thickness', 't'), size('Load', 'V', 0, 'kN/m')])),
      wall && button('Turn to face the other way', () => change(() => { b.side = -b.side; }), 'quiet'),
      el('a', { href: checkLink(m, b) }, wall ? 'Check sliding, tipping and ground pressure' : 'Check bearing capacity'),
      el('p', { class: 'hint' }, wall ? 'The link fills in sizes and the soil above the heel, with two thirds of the friction angle under the base. It takes the average rise of the ground over one wall height behind the stem, and assumes that the soil drains.' : 'The link fills in sizes and soils for a long footing on level ground. Near a slope the real capacity is lower.'));
  }), !m.built.length && el('p', { class: 'hint' }, 'No walls or footings. Choose Wall or Footing in the toolbar.'),
  m.built.length > 0 && el('p', { class: 'hint' }, 'Stability looks for slips that pass under or beside the concrete, at 24 kN/m³. Slips never cut through it.')],
  holes: () => [
    el('div', { class: 'row' }, button('Import AGS or CSV', () => $('file').click(), 'outline'), button('Add borehole', addHole, 'outline'), button('Save a CSV example', () => { download(CSV_EXAMPLE, 'text/csv', 'csv', 'borehole-example'); say('CSV example saved to your downloads.'); }, 'quiet')),
    !m.holes.length && el('p', { class: 'hint' }, 'Import borehole logs, or add them by hand. Then build the ground and soil layers from them.'),
    m.holes.length > 0 && button(m.layers.length ? 'Build the layers again' : 'Build the layers', buildLayers, 'main wide'),
    m.holes.length > 0 && el('p', { class: 'hint' }, `${m.ground ? 'Keeps your ground line and replaces the soil layers.' : 'Draws the ground and the soil layers.'}${m.holes.some((h) => h.water !== null) ? ' The water table is drawn too.' : ''}${m.stages.length > 1 ? ` Only the stage “${m.stages[m.at].name}” changes.` : ''} Layers with the same name are joined.`),
    notes.length > 0 && el('div', { class: 'alert', role: 'group', 'aria-label': 'Notes on the boreholes' }, ...notes.map((n) => el('p', {}, n))),
    ...m.holes.map((h, i) => {
      const box = (label, value, set, more = {}) => { const input = el('input', { type: 'text', maxlength: 60, 'aria-label': label, autocomplete: 'off', onchange: () => { typing = true; try { change(() => set(input.value.trim())); } finally { typing = false; } }, ...more }); input.value = value; return el('div', { class: 'box' }, input); };
      return el('div', { class: 'card' }, el('div', { class: 'card-top' }, box(`Name of borehole ${i + 1}`, h.name, (v) => { h.name = v || `BH${i + 1}`; }), button('Delete', () => change(() => m.holes.splice(i, 1)), 'quiet', { 'aria-label': `Delete ${h.name}` })),
        el('div', { class: 'pair' }, field('Distance x', 'm', () => h.x, (v) => { h.x = v; }), field('Ground level', 'm', () => h.level, (v) => { h.level = v; }), field('Depth to water', 'm', () => h.water, (v) => { h.water = v; }, { min: 0, max: 1e4, optional: true })),
        el('table', { class: 'points strata' }, el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Soil'), el('th', { scope: 'col' }, 'Base (m deep)'), el('th', {}, el('span', { class: 'sr' }, 'Remove')))),
          el('tbody', {}, ...h.strata.map((s, j) => el('tr', {}, el('td', {}, box(`${h.name} layer ${j + 1} soil`, s.name, (v) => { s.name = v || 'Unnamed soil'; }, { list: 'soil-names' })),
            el('td', {}, field(`${h.name} layer ${j + 1} base depth`, 'm', () => s.base, (v) => { s.base = tidy(Math.max((h.strata[j - 1]?.base ?? 0) + GAP, Math.min(v, (h.strata[j + 1]?.base ?? 1e4) - GAP))); }, { min: 0.01, max: 1e4, bare: true })),
            el('td', {}, h.strata.length > 1 && button('×', () => change(() => h.strata.splice(j, 1)), 'quiet', { 'aria-label': `Remove ${h.name} layer ${j + 1}` })))))),
        button('Add a layer below', () => change(() => h.strata.push({ name: `Soil ${h.strata.length + 1}`, base: tidy(h.strata.at(-1).base + 2) })), 'add'));
    }),
    el('datalist', { id: 'soil-names' }, ...[...new Set([...m.soils.map((s) => s.name), ...m.holes.flatMap((h) => h.strata.map((s) => s.name))])].map((n) => el('option', { value: n }))),
  ],
  settle: () => {
    const pickFrom = el('select', { id: 'settle-from', onchange: () => { settleFrom = Number(pickFrom.value); sink(); refresh(); } }, el('option', { value: -1 }, 'The same ground, without its loads'), ...m.stages.map((s, i) => i !== m.at && el('option', { value: i, 'data-own': '' }, s.name)).filter(Boolean));
    pickFrom.value = String(settleFrom !== null && settleFrom !== m.at && settleFrom < m.stages.length ? settleFrom : m.at > 0 && settleFrom === null ? 0 : -1);
    const s = settled, row = (a, b) => el('tr', {}, el('th', { scope: 'row' }, a), el('td', { class: 'num' }, b));
    const open = el('input', { type: 'checkbox', onchange: () => change(() => { m.openBase = open.checked; }) });
    open.checked = m.openBase;
    return [
      el('div', { class: 'card' }, el('div', { class: 'field' }, el('label', { for: 'settle-from' }, 'Starting from'), el('div', { class: 'box' }, pickFrom)),
        el('p', { class: 'hint' }, `Works out how far the ground moves by the stage on screen${m.stages.length > 1 ? `, “${m.stages[m.at].name}”` : ''}. To check new fill, draw the original ground, choose Add stage, then use Fill.`),
        el('label', { class: 'tick-box' }, open, 'Water can also drain out below the base')),
      s?.wrong && el('div', { class: 'alert' }, ...s.wrong.map((w) => el('p', {}, w)), el('p', {}, 'Settlement values are under Soils, in “For settlement”.')),
      !settling && button('Calculate settlement', () => { if (!m.ground) { say('Draw the ground surface first.'); return; } settling = true; sink(); refresh(); appear(...canvas.querySelectorAll('.sunk'), $('panel').querySelector('.result')); }, 'outline wide'),
      s && !s.wrong && el('section', { class: 'card result', 'aria-label': 'Settlement' }, el('p', {}, s.worst[1] < 0 ? 'Largest upward movement' : 'Largest settlement'), el('p', { class: 'big' }, `${mm(Math.abs(s.worst[1]))} mm`),
        el('p', { class: 'hint' }, `At x ${show(s.worst[0])} m, when the clay has finished draining. The drawing shows it much larger than life.`),
        el('table', { class: 'values' }, el('caption', {}, 'Along the ground'), el('tbody', {}, ...s.points.filter((_, i) => i % 8 === 0).map(([x, v]) => row(`x ${x.toFixed(1)} m`, `${mm(v)} mm`)))),
        el('p', { class: 'hint' }, `Counts soil down to ${show(s.floor)} m only. ${m.floor === null ? 'Set the level of a hard base under Stability if compressible soil goes deeper.' : ''} New fill is not counted as settling under its own weight.`),
        ...overTime(row)),
      limits('New load spreads through the ground as if its surface were level (Boussinesq).', 'Soil shortens only up and down. Sideways squeezing and creep are left out.', 'Near failure the real settlement is larger.')];
  },
  move: () => {
    const g = ground, row = (a, b) => el('tr', {}, el('th', { scope: 'row' }, a), el('td', { class: 'num' }, b));
    const result = () => {
      if (g.what === 'weaken') {
        const ok = (g.F ?? g.over ?? 0) >= m.target;
        return [el('p', {}, 'Factor of safety by weakening the soil'), el('p', { class: 'big' }, g.F ? g.F.toFixed(2) : g.over ? 'Over 8' : 'Under 0.1'),
          el('span', { class: ok ? 'verdict ok' : 'verdict low' }, `${ok ? 'Meets' : 'Below'} ${show(m.target)}`),
          el('p', { class: 'hint' }, 'The red area shows where the soil shears as it fails. No slip shape was assumed.'),
          el('p', { class: 'hint' }, 'Compare it with the answer under Stability. Expect this one to be a few percent lower.')];
      }
      if (g.fails === 'dry') return [el('p', { class: 'alert' }, 'No soil here holds water back. Draw the water table above some of the soil, or use “Work out the movement”.')];
      if (g.fails === 'soon' || g.fails === 'later') return [el('p', { class: 'alert' }, g.fails === 'soon' ? 'The ground fails as soon as the change is made, before the water has time to drain. Building in smaller steps, with time between them, may be needed.' : `The ground fails about ${lasts(g.at)} after the change, while the water is still moving.`)];
      if (g.fails) return [el('p', { class: 'alert' }, g.fails === 'before' ? 'The ground does not stand up even at the start, so there is no movement to work out.' : 'The ground fails on the way to this stage. Use “Find how it fails” to see where.')];
      const down = g.tops.reduce((a, p) => (p[3] < a[3] ? p : a)), side = g.moved.reduce((a, p) => (Math.abs(p[2]) > Math.abs(a[2]) ? p : a)), time = g.what === 'drain' && [[0, 0], ...g.curve], end = time && time.at(-1)[1], t = time && read(time, end), up = g.tops.reduce((a, p) => (p[3] > a[3] ? p : a));
      return [el('p', {}, time ? 'Largest settlement, once the water has drained' : 'Largest settlement of the ground'), el('p', { class: 'big' }, `${mm(Math.max(0, -down[3]))} mm`), el('p', { class: 'hint' }, `At x ${down[0].toFixed(1)} m. The drawing shows it much larger than life.`),
        el('table', { class: 'values' }, el('caption', {}, 'Other movement'), el('tbody', {}, row('Largest sideways', `${mm(Math.abs(side[2]))} mm at x ${side[0].toFixed(1)}, y ${side[1].toFixed(1)}`), up[3] > 1e-5 && row('Largest heave', `${mm(up[3])} mm at x ${up[0].toFixed(1)}`))),
        ...(time ? [el('table', { class: 'values' }, el('caption', {}, `Over time, at x ${g.spot[0].toFixed(1)} m`), el('tbody', {}, row('Straight away', `${mm(g.curve[0][1])} mm`), ...SPANS.map(([name, at]) => row(name, `${mm(t.by(at))} mm`)), row('Half of it', t.when(0.5) <= g.curve[0][0] ? 'Straight away' : lasts(t.when(0.5))), row('90% of it', t.when(0.9) <= g.curve[0][0] ? 'Straight away' : lasts(t.when(0.9))), row('Highest extra water pressure at the start', `${g.first.toFixed(1)} kPa`))),
          el('p', { class: 'hint' }, 'The change is made all at once, and new fill is taken to drain freely. A minus sign means upwards. Permeability can easily be ten times out, and the time with it.')] : [])];
    };
    const pickFrom = el('select', { id: 'move-from', onchange: () => { moveFrom = Number(pickFrom.value); drop(); refresh(); } }, el('option', { value: -1 }, 'This stage, without its loads'), ...m.stages.map((s, i) => i !== m.at && el('option', { value: i, 'data-own': '' }, s.name)).filter(Boolean));
    pickFrom.value = String(startOf(moveFrom));
    const pulls = el('input', { type: 'checkbox', onchange: () => change(() => { m.tear = pulls.checked; }) });
    pulls.checked = m.tear;
    const open = el('input', { type: 'checkbox', onchange: () => change(() => { m.openBase = open.checked; }) });
    open.checked = m.openBase;
    return [el('div', { class: 'card' }, el('p', { class: 'hint' }, 'Finite elements follow the stress and movement of the whole ground, with no slip shape chosen first. It can take up to a minute.'),
      el('label', { class: 'tick-box' }, pulls, el('span', {}, 'Let the soil crack where it is pulled', term('tension cut-off'))),
      withBuilt(m).blocks.length > 0 && el('div', { class: 'pair' }, field('Grip between soil and concrete (interface factor)', '', () => m.grip, (v) => { m.grip = v; }, { min: 0.3, max: 1 })),
      withBuilt(m).blocks.length > 0 && el('p', { class: 'hint' }, 'The share of the soil’s strength that acts along concrete. Two thirds is common. 1 means fully stuck.')),
      button(['Find how it fails', term('strength reduction')], () => dig('weaken'), 'outline wide'), el('div', { class: 'card' }, el('div', { class: 'field' }, el('label', { for: 'move-from' }, 'Movement starting from'), el('div', { class: 'box' }, pickFrom))), button(['Work out the movement', term('stress and deformation')], () => dig('move'), 'outline wide'),
      el('div', { class: 'card' }, el('p', { class: 'hint' }, 'Soft clay moves in two steps: some at once, the rest as water is squeezed out.'), el('label', { class: 'tick-box' }, open, 'Water can also drain out below the base')), button(['Follow it over time', term('coupled consolidation')], () => dig('drain'), 'outline wide'),
      g?.wrong && el('div', { class: 'alert' }, ...g.wrong.map((w) => el('p', {}, w))),
      g && !g.wrong && el('section', { class: 'card result', 'aria-label': 'Ground movement' }, ...result().filter(Boolean)),
      limits('The base is held firm. The ends are held sideways but can move up and down (rollers), so leave room around the slope or load.', 'Soil can slip along concrete, but no gap opens between them. Check walls in their own calculator too.', 'Water does not fill the cracks.', 'Earthquakes count only in “Find how it fails”.', 'Anchors pull with a steady force.', 'Soil that reaches its strength keeps yielding without changing volume.')];
  },
  check: () => {
    const wrong = problems(m);
    return [el('div', { class: 'card' }, el('div', { class: 'pair' },
      field('Required factor of safety', '', () => m.target, (v) => { m.target = v; }, { min: 0.5, max: 5 }),
      field('Ignore slips shallower than', 'm', () => m.minDepth, (v) => { m.minDepth = v; }, { min: 0, max: 1000 }),
      field('Level of a hard base', 'm', () => m.floor, (v) => { m.floor = v; }, { optional: true }),
      field('Unit weight of water', 'kN/m³', () => m.gw, (v) => { m.gw = v; }, { min: 9, max: 11 }),
      field('Depth of tension crack', 'm', () => m.crack, (v) => { m.crack = v; }, { min: 0, max: 100 }),
      m.crack > 0 && field('Share of crack filled with water', '', () => m.crackFull, (v) => { m.crackFull = v; }, { min: 0, max: 1 })),
    el('label', { class: 'tick-box' }, (() => { const c = el('input', { type: 'checkbox', onchange: () => change(() => { m.seep = c.checked; }) }); c.checked = m.seep; return c; })(), el('span', {}, 'Work out how water flows through the ground', term('steady seepage'))),
    m.seep && el('p', { class: 'hint' }, 'Uses only the two ends of your water line, and any water standing on the ground. The line between is worked out from the permeability of each soil.'),
    el('p', { class: 'hint' }, m.floor === null && m.ground ? `With no hard base, slips go no lower than ${show(floorOf(m))} m.` : '')),
    wrong.length ? el('div', { class: 'alert' }, ...wrong.map((w) => el('p', {}, w))) : null,
    button('Check stability', () => calculate(), 'outline wide'),
    m.stages.length > 1 && button('Check every stage', () => calculate(true), 'outline wide'),
    m.stages.length > 1 && el('div', { class: 'card' }, stageTable()),
    result && answer(),
    limits('Pore pressure is the depth below the water table times the unit weight of water. Water drawn above the ground counts as standing water: its weight and its push on the slope are included.', 'A search can miss the very worst slip. Draw thin weak layers as their own layer, because each layer line is a starting point.', 'The strength of the anchor itself is not checked.')];
  },
};
// How long the settlement takes, at the place that moves most.
const SPANS = [['After 1 month', YEAR / 12], ['After 6 months', YEAR / 2], ['After 1 year', YEAR], ['After 5 years', 5 * YEAR], ['After 20 years', 20 * YEAR]];
const lasts = (t) => { const [v, unit] = t < DAY ? [t / 3600, 'hours'] : t < 60 * DAY ? [t / DAY, 'days'] : t < 2 * YEAR ? [t / YEAR * 12, 'months'] : [t / YEAR, 'years']; return t < 3600 ? 'Under 1 hour' : `${Number(v.toPrecision(2))} ${unit}`; };
const timed = () => settled && !settled.wrong && drainage(settled.column, m.soils, m.openBase, m.gw);
function overTime(row) {
  const t = timed();
  if (!t) return [];
  if (t.dry) return [el('p', { class: 'hint' }, `To see how long it takes, enter the permeability of ${t.dry.map((i) => m.soils[i].name).join(', ')} under Soils, in “For water flow”.`)];
  return [el('table', { class: 'values' }, el('caption', {}, 'How long it takes'), el('tbody', {}, row('Half of it', lasts(t.when(0.5))), row('90% of it', lasts(t.when(0.9))), ...SPANS.map(([name, at]) => row(name, `${mm(t.by(at))} mm`)))),
    el('p', { class: 'hint' }, 'At the place that moves most, with all of the load put on at once and water draining straight up or down. Permeability can easily be ten times out, and the time with it. A buried sand layer is not taken as an open drain, so the real time can be shorter.'),
    el('p', { class: 'hint' }, 'To speed it up, see ', el('a', { href: '/calculators/vertical-drains' }, 'Vertical drains'), '.')];
}
const sci = (v) => (v !== 0 && (Math.abs(v) < 0.001 || Math.abs(v) >= 1e5) ? v.toExponential(2) : String(Number(v.toPrecision(3))));
function answer() {
  const { circle: c, shape, governs, lowest } = result, ok = lowest >= m.target, ends = governs === 'shape' ? [shape.pts[0][0], shape.pts.at(-1)[0]] : [c.xa, c.xb];
  const edge = (m.ground.at(-1)[0] - m.ground[0][0]) / 500;
  const row = (a, b) => el('tr', {}, el('th', { scope: 'row' }, a), el('td', { class: 'num' }, b)), or = (v) => v?.toFixed(3) ?? 'No solution';
  const hits = m.anchors.map((a) => anchorAt(m, a, governs === 'shape' ? { xa: ends[0], xb: ends[1], y: (x) => heightAt(shape.pts, x) } : { xa: c.xa, xb: c.xb, y: (x) => c.cy - Math.sqrt(Math.max(0, c.R ** 2 - (x - c.cx) ** 2)) }));
  return el('section', { class: 'card result', 'aria-label': 'Result' }, el('p', {}, 'Lowest factor of safety'), el('p', { class: 'big' }, lowest.toFixed(3)),
    el('span', { class: ok ? 'verdict ok' : 'verdict low' }, `${ok ? 'Meets' : 'Below'} ${show(m.target)}`),
    lowest < 1 && el('p', { class: 'alert' }, 'Below 1: the slope would slide.'),
    (ends[0] - m.ground[0][0] < edge || m.ground.at(-1)[0] - ends[1] < edge) && el('p', { class: 'alert' }, 'The slip reaches the end of the drawing. Extend the ground on that side, because a wider slip may be worse.'),
    el('table', { class: 'values' }, el('caption', {}, 'Worst slip of each kind'), el('tbody', {}, row('Any shape, Spencer', or(shape?.spencer)), row('Circle, Bishop', or(c?.bishop)))),
    c && el('table', { class: 'values' }, el('caption', {}, 'The same circle by other methods'), el('tbody', {}, row('Spencer', or(c.spencer)), row('Fellenius (ordinary)', or(c.fellenius)))),
    m.anchors.length > 0 && el('table', { class: 'values' }, el('caption', {}, 'Anchor force used'), el('tbody', {}, ...hits.map((h, i) => row(`Anchor ${i + 1}`, h ? `${(m.anchors[i].T * h.share).toFixed(1)} kN/m` : 'Not crossed')))),
    result.seepage && el('table', { class: 'values' }, el('caption', {}, 'Water'), el('tbody', {}, row('Flow through the section', `${sci(result.seepage.flow * 86400)} m³/day per m`))),
    el('table', { class: 'values' }, el('caption', {}, 'Position'), el('tbody', {}, row('Meets the ground at x', `${ends[0].toFixed(2)} and ${ends[1].toFixed(2)} m`),
      c && row('Circle centre', `${c.cx.toFixed(2)}, ${c.cy.toFixed(2)} m`), c && row('Circle radius', `${c.R.toFixed(2)} m`), row('Slips tried', result.tried.toLocaleString('en')))));
}
function panel() {
  stale = false;
  for (const b of document.querySelectorAll('[data-tab]')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
  // Rebuilding must not lose the place of someone moving through the boxes with Tab.
  const host = $('panel'), at = [...host.querySelectorAll('input, select, button')].indexOf(document.activeElement);
  host.replaceChildren(...PANELS[tab]().filter(Boolean));
  if (at >= 0) host.querySelectorAll('input, select, button')[at]?.focus({ preventScroll: true });
}
function refresh() {
  draw(); panel(); buttons();
}
function buttons() {
  stageBar();
  for (const b of document.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
  $('undo').disabled = !undo.length; $('redo').disabled = !redo.length;
  $('finish').hidden = !draft || ['load', 'anchor', 'wall', 'footing'].includes(draft.kind);
  $('project').value = m.name;
  showPlace();
  if (hinting) hint();
}

/** Fade something in that has just been put there. */
function appear(...items) { for (const i of items) i?.animate({ opacity: [0, 1] }, { duration: calm() ? 80 : 220, easing: 'ease-out' }); }

// ---- Calculating -----------------------------------------------------------------
let worker, job = 0;
/** Works out the stage on screen, or with true every stage that has no answer yet. */
function calculate(every) {
  tab = 'check';
  const list = (every === true ? m.stages.map((_, i) => i) : [m.at]).filter((i) => !problems(stageOf(m, i)).length);
  const todo = list.map(inputs).map((section) => ({ section, key: JSON.stringify(section) })).filter((t) => !answers.has(t.key));
  if (!list.length) { refresh(); return; }
  worker?.terminate();
  const id = ++job, none = [];
  const finish = () => {
    hideLoader();
    result = answerOf(m.at) ?? null;
    if (none.length) say(none.includes('seepage') ? 'The water flow did not settle to a steady answer. Smooth very steep faces or thin layers, or turn the flow option off.' : none.some((v) => v !== 'none') ? 'The calculation failed. Check the lines and soil values.' : 'No possible slip was found. Check the hard base and the shallowest slip setting.');
    else if (every === true) {
      const worst = list.reduce((a, i) => (answerOf(i).lowest < answerOf(a).lowest ? i : a));
      say(`Worst stage: ${m.stages[worst].name}, ${answerOf(worst).lowest.toFixed(3)}.${list.length < m.stages.length ? ' Some stages are not ready.' : ''}`);
    } else say(`Lowest factor of safety ${result.lowest.toFixed(3)}.`);
    if (own) store();
    refresh();
    if (todo.length) appear(...canvas.querySelectorAll('.mass, .slip, .radius, .centre, .answer'), $('panel').querySelector('.result'));
  };
  if (!todo.length) { finish(); return; }
  worker = new Worker('/js/section/worker.mjs', { type: 'module' });
  showLoader('Calculating', () => { worker.terminate(); job++; refresh(); say('Cancelled.'); });
  let left = todo.length;
  worker.onmessage = ({ data }) => {
    if (data.id !== job) return;
    if (data.result) { if (answers.size > 200) answers.clear(); answers.set(data.key, data.result); } else none.push(data.error ?? 'none');
    if (!--left) finish();
  };
  worker.onerror = () => { hideLoader(); say('The calculation could not start. Reload the page and try again.'); };
  for (const t of todo) worker.postMessage({ id, ...t });
}

// ---- Files -----------------------------------------------------------------------
function download(text, type, ending, name = m.name || 'section') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  el('a', { href: url, download: `${name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'section'}.${ending}` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('save-file').addEventListener('click', () => { download(JSON.stringify(m, null, 1), 'application/json', 'json'); say('Section file saved to your downloads.'); });
$('save-dxf').addEventListener('click', () => { if (!m.ground) { say('There is nothing to export yet.'); return; } download(toDxf(m, result ?? {}), 'application/dxf', 'dxf'); say('DXF saved. It opens in AutoCAD and most CAD programs, in metres.'); });
$('open-file').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (e) => {
  const [file] = e.target.files;
  e.target.value = '';
  if (!file) return;
  if (file.size > 5e6) { say('That file is over 5 MB. Export only the section lines and try again.'); return; }
  try {
    const text = await file.text();
    if (/\.(ags|csv|txt)$/i.test(file.name)) {
      const read = /\.csv$/i.test(file.name) || !/"(GROUP|\*\*)/.test(text.slice(0, 5000)) ? fromCsv(text) : fromAgs(text), fresh = !m.ground, count = `${read.holes.length} borehole${read.holes.length === 1 ? '' : 's'}`;
      const first = snap(), had = m.holes.length;
      m.holes = read.holes;
      let more = [];
      if (fresh) more = build(m);
      pick = null; draft = null; tool = 'select'; tab = 'holes';
      notes = [...read.notes, ...more];
      commit(first);
      fit(); refresh();
      say(`${had ? `Replaced the boreholes with ${count}` : `Imported ${count}`}. ${fresh ? 'The ground and layers are drawn from them.' : 'Your drawing is unchanged until you build the layers.'}`);
    } else if (/\.dxf$/i.test(file.name)) {
      const { model, skipped } = fromDxf(text);
      replace(model);
      say(`Imported the ground and ${model.layers.length} layer line${model.layers.length === 1 ? '' : 's'}, read as metres.${model.water ? ' The water table was imported too.' : ''}${skipped ? ` Other shapes left out: ${skipped}.` : ''} Now enter the soil values.`);
    } else {
      let raw;
      try { raw = JSON.parse(text); } catch { throw new Error('This is not a CiviLITE section file.'); }
      replace(clean(raw));
      say(`Opened ${file.name}.`);
    }
  } catch (err) { say(err.message); }
});
$('new').addEventListener('click', () => { const had = m.ground; replace(blank()); say(had ? 'Cleared. Press Undo to bring it back.' : 'Cleared.'); });
for (const id of ['example', 'example-2']) $(id).addEventListener('click', () => { const had = m.ground; replace(example()); tab = 'check'; say(`Example loaded. Press Check stability.${had ? ' Undo brings your section back.' : ''}`); refresh(); });
$('import-holes').addEventListener('click', () => $('file').click());
$('draw-ground').addEventListener('click', () => use('ground'));
$('project').addEventListener('change', (e) => change(() => { m.name = e.target.value.trim().slice(0, 60); }));
$('undo').addEventListener('click', () => step(undo, redo));
$('redo').addEventListener('click', () => step(redo, undo));
$('finish').addEventListener('click', finish);
$('zoom-in').addEventListener('click', () => glide(() => zoom(1.3)));
$('zoom-out').addEventListener('click', () => glide(() => zoom(1 / 1.3)));
$('fit').addEventListener('click', () => glide(fit));
$('help-open').addEventListener('click', () => $('help').showModal());
$('help').addEventListener('click', (e) => { const r = $('help').getBoundingClientRect(); if (e.clientX && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) $('help').close(); });
for (const b of document.querySelectorAll('[data-tool]')) b.addEventListener('click', () => use(b.dataset.tool));
for (const b of document.querySelectorAll('[data-tab]')) b.addEventListener('click', () => { if (tab === b.dataset.tab) return; tab = b.dataset.tab; sink(); refresh(); appear($('panel')); });
$('calculate').addEventListener('click', () => { calculate(); });

// ---- Printing --------------------------------------------------------------------
if (reportLogo()) $('sheet-logo').src = reportLogo(); else $('sheet-logo').remove();
$('print').addEventListener('click', () => print());
let before;
addEventListener('beforeprint', () => {
  stopGliding();
  before = { ...view, framed, theme: document.documentElement.dataset.theme };
  document.documentElement.dataset.theme = 'light';
  canvas.style.cssText = 'width:680px;height:400px';
  fit(); draw();
  const table = (caption, head, rows) => el('table', { class: 'compare' }, el('caption', {}, caption), el('thead', {}, el('tr', {}, ...head.map((h) => el('th', { scope: 'col' }, h)))), el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', {}, String(c)))))));
  const line = (pts) => pts.map((p) => `(${show(p[0])}, ${show(p[1])})`).join('; ');
  $('sheet-title').textContent = [m.name || 'Section', m.stages.length > 1 && m.stages[m.at].name].filter(Boolean).join(': ');
  $('sheet').replaceChildren(...[
    result && answer(), m.stages.length > 1 && stageTable(),
    timed()?.total && table('How long the settlement takes', ['Time', 'Settlement (mm)'], SPANS.map(([name, at]) => [name, mm(timed().by(at))])),
    settled && !settled.wrong && table('Settlement', ['x (m)', 'Settlement (mm)'], settled.points.filter((_, i) => i % 8 === 0).map(([x, v]) => [x.toFixed(1), mm(v)])),
    table('Soils', ['Soil', 'Above water (kN/m³)', 'Below water (kN/m³)', 'Cohesion (kPa)', 'Friction angle (°)', ...(m.seep ? ['Permeability (m/s)'] : []), ...(settling ? ['Settlement'] : [])], m.soils.map((s) => [s.name, s.g ?? '', s.gsat ?? '', s.c ?? '', s.phi ?? '', ...(m.seep ? [s.k ?? ''] : []), ...(settling ? [s.law === 'clay' ? `e₀ ${s.e0}, Cc ${s.Cc}, Cr ${s.Cr}, OCR ${s.ocr}` : s.law === 'stiff' ? `${s.M} kPa` : ''] : [])])),
    m.ground && table('Lines (x, y in metres)', ['Line', 'Points'], [['Ground', line(m.ground)], ...m.layers.map((l, i) => [`Layer line ${i + 1}, ${m.soils[l.soil].name} below`, line(l.points)]), ...(m.water ? [['Water table', line(m.water)]] : [])]),
    m.built.length && table('Walls and footings', ['Kind', 'x (m)', 'Underside (m)', 'Width (m)', 'Other sizes'], m.built.map((b) => [b.kind === 'wall' ? 'Wall' : 'Footing', show(b.x), show(b.base), show(b.B), b.kind === 'wall' ? `height ${show(b.H)}, toe ${show(b.toe)}, stem ${show(b.ts)}, base ${show(b.tb)} m` : `thickness ${show(b.t)} m, load ${show(b.V)} kN/m`])),
    m.holes.length && table('Boreholes', ['Name', 'x (m)', 'Ground level (m)', 'Water depth (m)', 'Soils, with base depth (m)'], m.holes.map((h) => [h.name, show(h.x), show(h.level), h.water === null ? '' : show(h.water), h.strata.map((q) => `${q.name} ${show(q.base)}`).join('; ')])),
    m.anchors.length && table('Anchors', ['Head x (m)', 'End x, y (m)', 'Bonded length (m)', 'Force (kN/m)'], m.anchors.map((a) => [show(a.x), `${show(a.x2)}, ${show(a.y2)}`, show(a.bond), show(a.T)])),
    m.loads.length && table('Loads', ['From x (m)', 'To x (m)', 'Pressure (kPa)'], m.loads.map((l) => [show(l.x1), show(l.x2), show(l.q)])),
    el('p', {}, `Earthquake share of weight ${show(m.kh)}. Shallowest slip ${show(m.minDepth)} m. Lowest level ${m.ground ? show(floorOf(m)) : ''} m. Unit weight of water ${show(m.gw)} kN/m³.${m.crack ? ` Tension crack ${show(m.crack)} m deep, ${show(m.crackFull * 100)}% full of water.` : ''}`)].filter(Boolean));
});
addEventListener('afterprint', () => {
  canvas.style.cssText = '';
  if (before.theme) document.documentElement.dataset.theme = before.theme; else delete document.documentElement.dataset.theme;
  Object.assign(view, { x: before.x, y: before.y, k: before.k });
  framed = before.framed;
  draw();
});

const asked = Number(new URLSearchParams(location.search).get('drawing')), found = asked && drawings().find((d) => d.id === asked);
if (found) { own = asked; if (found.project && found.project !== activeId()) openProject(found.project); } else if (asked) say('That drawing is not in this browser. This is the last one drawn here.');
try { const saved = found ? found.data : JSON.parse(localStorage.getItem(KEY)); if (saved) m = clean(saved); } catch { /* start empty */ }
addEventListener('project', refresh);
let size = '';
new ResizeObserver(() => { const now = `${canvas.clientWidth}x${canvas.clientHeight}`; if (now === size) return; if (!size || framed) { stopGliding(); fit(); } size = now; draw(); }).observe(canvas);
if (!asked || found) hint();
refresh();
