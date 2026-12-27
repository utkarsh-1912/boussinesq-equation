// Stress and movement in a drawn section by finite elements: plane strain, eight-node elements with four sampling
// points, elastic soil that yields by Mohr-Coulomb without swelling. Yielding is followed by the viscoplastic method of
// Zienkiewicz and Cormeau, and the factor of safety is found by weakening the soil until no balance is reached
// (Griffiths and Lane 1999). Compression is negative inside this file. Units: metres, kN, kPa, degrees.
import { heightAt, bandsAt, breaks } from './engine.mjs';

const ROUNDS = 800, SAME = 1e-4, NU = 0.3;
const G = 1 / Math.sqrt(3), POINTS = [[-G, -G], [G, -G], [G, G], [-G, G]];

/** What stops this method from being used on a section, as sentences. */
export function unsuited(section) {
  const out = [];
  if (section.blocks?.length) out.push('Walls and footings are not included in this method yet. Use a stage without them.');
  if (section.anchors?.length) out.push('Anchors are not included in this method yet. Use a stage without them.');
  if (section.kh > 0) out.push('Earthquake loading is not included in this method. Set it to 0 for this stage.');
  const g = section.ground;
  if (g.some((p, i) => i && Math.abs(p[1] - g[i - 1][1]) > 2.75 * (p[0] - g[i - 1][0]))) out.push('The ground has a face steeper than 70°, which this method cannot model well.');
  return out;
}

/** Elements in columns. Rows follow the layer lines where there is room, and every sampling point looks up its own soil. */
function mesh(section, floor) {
  const { ground, layers, water, loads = [] } = section, from = ground[0][0], to = ground.at(-1)[0], width = to - from;
  const marks = [...breaks({ ...section, layers: [...layers, ...(water ? [{ points: water }] : [])] }), ...loads.flatMap((l) => [l.x1, l.x2])].filter((x) => x >= from && x <= to).sort((a, b) => a - b).filter((x, i, l) => !i || x - l[i - 1] > width * 2e-3);
  marks[marks.length - 1] = to;
  const high = Math.max(...ground.map((p) => p[1])) - floor, wide = Math.max(width / 36, high / 12), xs = [marks[0]];
  for (let i = 1; i < marks.length; i++) { const n = Math.max(1, Math.round((marks[i] - marks[i - 1]) / wide)); for (let k = 1; k <= n; k++) xs.push(marks[i - 1] + (marks[i] - marks[i - 1]) * k / n); }
  const raw = xs.map((x) => { const top = heightAt(ground, x); return [top, ...layers.map((l) => Math.max(floor, Math.min(top, heightAt(l.points, x)))).sort((a, b) => b - a), floor]; });
  const rows = Array.from({ length: layers.length + 1 }, (_, k) => Math.max(1, Math.round(Math.max(...raw.map((l) => l[k] - l[k + 1])) / high * 11)));
  const ny = rows.reduce((a, b) => a + b, 0), nx = xs.length - 1;
  const cols = raw.map((l) => {
    const least = 0.25 * (l[0] - floor) / ny, y = [...l];
    // Where a layer thins out its elements keep a little height, borrowed from the soil beside it.
    for (let k = 1; k < y.length - 1; k++) y[k] = Math.min(y[k], y[k - 1] - least * rows[k - 1]);
    for (let k = y.length - 2; k > 0; k--) y[k] = Math.max(y[k], y[k + 1] + least * rows[k]);
    const out = [y[0]];
    rows.forEach((n, k) => { for (let r = 1; r <= n; r++) out.push(y[k] + (y[k + 1] - y[k]) * r / n); });
    return out;
  });
  const nodes = [], step = 3 * ny + 2, id = (c, r) => c * step + r, mid = (c, r) => c * step + 2 * ny + 1 + r;
  for (let c = 0; c <= nx; c++) {
    for (let r = 0; r <= 2 * ny; r++) nodes.push([xs[c], r % 2 ? (cols[c][(r - 1) / 2] + cols[c][(r + 1) / 2]) / 2 : cols[c][r / 2]]);
    if (c < nx) for (let r = 0; r <= ny; r++) nodes.push([(xs[c] + xs[c + 1]) / 2, (cols[c][r] + cols[c + 1][r]) / 2]);
  }
  const elements = [];
  // Corners and middles in turn, anticlockwise from the bottom left.
  for (let c = 0; c < nx; c++) for (let r = 0; r < ny; r++) elements.push([id(c, 2 * r + 2), mid(c, r + 1), id(c + 1, 2 * r + 2), id(c + 1, 2 * r + 1), id(c + 1, 2 * r), mid(c, r), id(c, 2 * r), id(c, 2 * r + 1)]);
  const tops = Array.from({ length: nx }, (_, c) => [id(c, 0), mid(c, 0), id(c + 1, 0)]);
  return { nodes, elements, tops, nx, ny, last: id(nx, 0), foot: (i) => { const r = i % step; return r === 2 * ny || r === step - 1; } };
}

const CORNER = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
/** Slopes of the eight shape functions, and the functions themselves, at (a, b). */
function shape(a, b) {
  const N = [], da = [], db = [];
  for (const [p, q] of CORNER) {
    if (p && q) { N.push((1 + a * p) * (1 + b * q) * (a * p + b * q - 1) / 4); da.push(p * (1 + b * q) * (2 * a * p + b * q) / 4); db.push(q * (1 + a * p) * (a * p + 2 * b * q) / 4); }
    else if (p) { N.push((1 + a * p) * (1 - b * b) / 2); da.push(p * (1 - b * b) / 2); db.push(-b * (1 + a * p)); }
    else { N.push((1 - a * a) * (1 + b * q) / 2); da.push(-a * (1 + b * q)); db.push(q * (1 - a * a) / 2); }
  }
  return { N, da, db };
}

/** Everything that does not change while the soil is weakened: elements, loads, soil and water at each sampling point. */
function build(section, floor, stiff) {
  const m = mesh(section, floor), { nodes, elements } = m, { gw = 9.81, water } = section, n = nodes.length * 2, slot = new Int32Array(n).fill(-1);
  let size = 0;
  nodes.forEach(([,], i) => { const side = i < 2 * m.ny + 1 || i >= m.last, foot = m.foot(i); if (!side && !foot) slot[2 * i] = size++; if (!foot) slot[2 * i + 1] = size++; });
  const pts = [], weight = new Float64Array(size), extra = new Float64Array(size);
  const pore = (x, y) => (section.pore ? section.pore(x, y) : water ? Math.max(0, heightAt(water, x) - y) * gw : 0);
  elements.forEach((nodesOf, e) => {
    const dof = nodesOf.flatMap((i) => [slot[2 * i], slot[2 * i + 1]]);
    for (const [a, b] of POINTS) {
      const s = shape(a, b);
      let x = 0, y = 0, xa = 0, xb = 0, ya = 0, yb = 0;
      nodesOf.forEach((i, k) => { const [X, Y] = nodes[i]; x += s.N[k] * X; y += s.N[k] * Y; xa += s.da[k] * X; xb += s.db[k] * X; ya += s.da[k] * Y; yb += s.db[k] * Y; });
      const det = xa * yb - xb * ya, bx = [], by = [];
      for (let k = 0; k < 8; k++) { bx.push((s.da[k] * yb - s.db[k] * ya) / det); by.push((s.db[k] * xa - s.da[k] * xb) / det); }
      const soil = section.soils[bandsAt(section, x).findLast((t) => t.top >= y - 1e-9)?.soil ?? section.soil], u = pore(x, y), wet = water && y < heightAt(water, x);
      const g = wet ? soil.gsat : soil.g;
      for (let k = 0; k < 8; k++) {
        const v = dof[2 * k + 1], h = dof[2 * k];
        // Water pressure in the ground pushes back on the soil skeleton.
        if (v >= 0) weight[v] += (-g * s.N[k] + by[k] * u) * det;
        if (h >= 0) weight[h] += bx[k] * u * det;
      }
      const E = stiff ? soil.E : 1e5;
      pts.push({ e, dof, bx: Float64Array.from(bx), by: Float64Array.from(by), det, c: soil.c, tan: Math.tan(soil.phi * Math.PI / 180), E, nu: stiff ? soil.nu ?? NU : NU });
    }
  });
  // Pressure on the ground surface: standing water, then the drawn loads.
  for (const top of m.tops) {
    const [A, , B] = top.map((i) => nodes[i]), dx = B[0] - A[0], dy = B[1] - A[1], mid = (A[0] + B[0]) / 2;
    for (const a of [-Math.sqrt(0.6), 0, Math.sqrt(0.6)]) {
      const w = a ? 5 / 9 : 8 / 9, N = [a * (a - 1) / 2, 1 - a * a, a * (a + 1) / 2], x = A[0] + dx * (a + 1) / 2, y = A[1] + dy * (a + 1) / 2;
      const p = water ? Math.max(0, heightAt(water, x) - y) * gw : 0, q = (section.loads ?? []).reduce((t, l) => t + (mid > l.x1 && mid < l.x2 ? l.q : 0), 0);
      top.forEach((i, k) => {
        const h = slot[2 * i], v = slot[2 * i + 1], f = N[k] * w / 2;
        if (h >= 0) weight[h] += p * dy * f;
        if (v >= 0) { weight[v] -= p * dx * f; extra[v] -= q * dx * f; }
      });
    }
  }
  // Stiffness as a band, then its Cholesky factor.
  let w = 0;
  for (let i = 0; i < pts.length; i += 4) { const d = pts[i].dof.filter((v) => v >= 0); w = Math.max(w, Math.max(...d) - Math.min(...d)); }
  const K = new Float64Array(size * (w + 1)), W = w + 1;
  for (const p of pts) {
    const k = p.E / ((1 + p.nu) * (1 - 2 * p.nu));
    [p.d1, p.d2, p.d3] = [k * (1 - p.nu), k * p.nu, k * (1 - 2 * p.nu) / 2];
    for (let a = 0; a < 16; a++) {
      const i = p.dof[a];
      if (i < 0) continue;
      const na = a >> 1, ax = a & 1 ? 0 : p.bx[na], ay = a & 1 ? p.by[na] : 0, as = a & 1 ? p.bx[na] : p.by[na];
      const sx = p.d1 * ax + p.d2 * ay, sy = p.d2 * ax + p.d1 * ay, st = p.d3 * as;
      for (let b = 0; b < 16; b++) {
        const j = p.dof[b];
        if (j < 0 || j > i) continue;
        const nb = b >> 1;
        K[i * W + j - i + w] += p.det * (b & 1 ? sy * p.by[nb] + st * p.bx[nb] : sx * p.bx[nb] + st * p.by[nb]);
      }
    }
  }
  for (let i = 0; i < size; i++) {
    const I = i * W + w - i, lo = Math.max(0, i - w);
    for (let j = lo; j <= i; j++) {
      const J = j * W + w - j;
      let s = K[I + j];
      for (let k = Math.max(lo, j - w); k < j; k++) s -= K[I + k] * K[J + k];
      K[I + j] = i === j ? Math.sqrt(s) : s / K[J + j];
    }
  }
  return { ...m, pts, weight, extra, size, slot, K, w };
}

function solve({ K, w, size }, f) {
  const W = w + 1;
  for (let i = 0; i < size; i++) { const I = i * W + w - i; let s = f[i]; for (let k = Math.max(0, i - w); k < i; k++) s -= K[I + k] * f[k]; f[i] = s / K[I + i]; }
  for (let i = size - 1; i >= 0; i--) { const I = i * W + w - i, v = f[i] /= K[I + i]; for (let k = Math.max(0, i - w); k < i; k++) f[k] -= K[I + k] * v; }
  return f;
}

/** Let the soil yield until forces balance. Returns whether they did, with the movement and the yielding so far. */
function settleDown(model, load, factor, start) {
  const { pts, size } = model, n = pts.length, evp = start ? Float64Array.from(start.evp) : new Float64Array(n * 4), body = new Float64Array(size);
  const strength = pts.map((p) => { const phi = Math.atan(p.tan / factor); return [Math.sin(phi), p.c / factor * Math.cos(phi)]; });
  const dt = Math.min(...pts.map((p, i) => 4 * (1 + p.nu) * (1 - 2 * p.nu) / (p.E * (1 - 2 * p.nu + strength[i][0] ** 2))));
  const spread = (p, i, by) => { // forces that hold the yielded strain in place
    const [x, y, t, z] = by, sx = p.d1 * x + p.d2 * (y + z), sy = p.d1 * y + p.d2 * (x + z), st = p.d3 * t;
    for (let k = 0; k < 8; k++) { const h = p.dof[2 * k], v = p.dof[2 * k + 1]; if (h >= 0) body[h] += (p.bx[k] * sx + p.by[k] * st) * p.det; if (v >= 0) body[v] += (p.by[k] * sy + p.bx[k] * st) * p.det; }
  };
  if (start) pts.forEach((p, i) => spread(p, i, evp.subarray(4 * i, 4 * i + 4)));
  let old = start?.u ?? null, u, rounds = 0, ok = false;
  for (; rounds < ROUNDS; rounds++) {
    const f = new Float64Array(size);
    for (let i = 0; i < size; i++) f[i] = load[i] + body[i];
    u = solve(model, f);
    if (old) {
      let most = 0, change = 0;
      for (let i = 0; i < size; i++) { most = Math.max(most, Math.abs(u[i])); change = Math.max(change, Math.abs(u[i] - old[i])); }
      if (rounds && change <= SAME * most) { ok = true; break; }
      if (!Number.isFinite(most)) break;
    }
    old = u;
    let yielding = false;
    for (let i = 0; i < n; i++) {
      const p = pts[i], o = 4 * i;
      let ex = 0, ey = 0, et = 0;
      for (let k = 0; k < 8; k++) { const h = p.dof[2 * k], v = p.dof[2 * k + 1]; if (h >= 0) { ex += p.bx[k] * u[h]; et += p.by[k] * u[h]; } if (v >= 0) { ey += p.by[k] * u[v]; et += p.bx[k] * u[v]; } }
      ex -= evp[o]; ey -= evp[o + 1]; et -= evp[o + 2]; const ez = -evp[o + 3];
      const sx = p.d1 * ex + p.d2 * (ey + ez), sy = p.d1 * ey + p.d2 * (ex + ez), sz = p.d1 * ez + p.d2 * (ex + ey), t = p.d3 * et;
      const s = (sx + sy) / 2, r = Math.hypot((sx - sy) / 2, t), hi = Math.max(s + r, sz), lo = Math.min(s - r, sz);
      const F = (hi - lo) / 2 + (hi + lo) / 2 * strength[i][0] - strength[i][1];
      if (F <= 0) continue;
      yielding = true;
      // Direction of flow: half the largest less half the smallest principal stress, differentiated.
      const q = r > 1e-12 ? (sx - sy) / (4 * r) : 0, h = r > 1e-12 ? t / r : 0, a = s + r >= sz ? 1 : 0, b = s - r <= sz ? 1 : 0, k = dt * F / 2;
      const d = [k * (a * (0.5 + q) - b * (0.5 - q)), k * (a * (0.5 - q) - b * (0.5 + q)), k * (a + b) * h, k * ((1 - a) - (1 - b))];
      for (let j = 0; j < 4; j++) evp[o + j] += d[j];
      spread(p, i, d);
    }
    if (!yielding) { ok = true; break; }
  }
  return { ok, u, evp, rounds };
}

const largest = (u) => u.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
/** Shear strain locked in at each element, as a share of the largest. */
function bands(model, evp) {
  const out = new Float64Array(model.elements.length);
  model.pts.forEach((p, i) => { out[p.e] += Math.hypot(evp[4 * i] - evp[4 * i + 1], evp[4 * i + 2]) / 4; });
  const top = Math.max(...out);
  return Array.from(out, (v) => (top ? v / top : 0));
}
const outline = (model) => model.elements.map((e) => [0, 2, 4, 6].map((k) => model.nodes[e[k]]));

/** The factor of safety by weakening the soil, and where the shearing gathers when it fails. */
export function weaken(section, floor) {
  const model = build(section, floor, false), load = model.weight.map((v, i) => v + model.extra[i]);
  const at = (F) => settleDown(model, load, F);
  let lo = 0, hi = null, failed = null;
  for (let F = 1; !hi; F *= 1.35) { const r = at(F); if (r.ok) { lo = F; if (F > 8) return { F: null, over: F }; } else { hi = F; failed = r; } }
  if (!lo) { for (let F = hi / 1.35; F > 0.1; F /= 1.35) { const r = at(F); if (r.ok) { lo = F; break; } hi = F; failed = r; } if (!lo) return { F: null, under: hi }; }
  while (hi - lo > 0.01 * lo) { const F = (lo + hi) / 2, r = at(F); if (r.ok) lo = F; else { hi = F; failed = r; } }
  return { F: lo, elements: outline(model), shear: bands(model, failed.evp) };
}

/** How far the ground moves when the drawn loads are put on. Returns { fails } when it cannot carry them. */
export function loadMovement(section, floor) {
  const model = build(section, floor, true), before = settleDown(model, model.weight, 1);
  if (!before.ok) return { fails: 'before' };
  const after = settleDown(model, model.weight.map((v, i) => v + model.extra[i]), 1, before);
  if (!after.ok) return { fails: 'after' };
  const part = (i) => (model.slot[i] < 0 ? 0 : after.u[model.slot[i]] - before.u[model.slot[i]]);
  const moved = model.nodes.map(([x, y], i) => [x, y, part(2 * i), part(2 * i + 1)]);
  return { moved, tops: [...new Set(model.tops.flat())].map((i) => moved[i]), elements: model.elements.map((e) => [e[0], e[2], e[4], e[6]]), most: largest(moved.flatMap((p) => [Math.hypot(p[2], p[3])])) };
}
export const internals = { build, settleDown };
