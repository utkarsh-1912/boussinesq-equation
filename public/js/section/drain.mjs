// Movement and drainage together (Biot 1941), by the elements of fem.mjs. Movement is found at eight points of each
// element and extra water pressure at its four corners. Each step in time is implicit, and the soil may yield in it.
import { heightAt } from './engine.mjs';
import { internals } from './fem.mjs';

const { mesh, build, settleDown, corners, POINTS } = internals;
const GROW = 1.35, WATER = 2.2e6; // each time is this much later than the last; stiffness of water, kPa

/** Corners that can hold extra pressure: in wet ground that is there all along, away from open faces. */
function holders(m, one, two, to, open) {
  const free = new Set(), shut = new Set(), edges = new Map(), xs = [m.nodes[0][0], m.nodes[m.last][0]];
  m.elements.forEach((e, i) => {
    if (!two.active[i]) return;
    const c = corners(e);
    c.forEach((n, k) => { const o = c[(k + 1) % 4], id = n < o ? `${n},${o}` : `${o},${n}`; edges.set(id, edges.has(id) ? null : [n, o]); });
    if (!one.active[i]) c.forEach((n) => shut.add(n)); // new fill is taken to drain freely
    else if (!two.stiff[i]) c.forEach((n) => free.add(n));
  });
  for (const pair of edges.values()) {
    if (!pair) continue;
    const base = pair.every((n) => m.foot(n)), end = xs.some((x) => pair.every((n) => Math.abs(m.nodes[n][0] - x) < 1e-9));
    if (end || (base && !open)) continue;
    pair.forEach((n) => shut.add(n));
  }
  return [...free].filter((n) => !shut.has(n) && m.nodes[n][1] < heightAt(to.water, m.nodes[n][0]) - 1e-6);
}

/** L D Lt of a banded symmetric matrix kept by rows. It exists because the two halves have opposite signs. */
function factor(A, size, w) {
  const W = w + 1;
  for (let i = 0; i < size; i++) {
    const I = i * W + w - i, lo = Math.max(0, i - w);
    for (let j = lo; j < i; j++) { const J = j * W + w - j; let s = A[I + j]; for (let k = Math.max(lo, j - w); k < j; k++) s -= A[I + k] * A[J + k]; A[I + j] = s; }
    let d = A[I + i];
    for (let j = lo; j < i; j++) { const g = A[I + j], l = g / A[j * W + w]; d -= g * l; A[I + j] = l; }
    A[I + i] = d;
  }
  return A;
}
function back(A, size, w, f) {
  const W = w + 1;
  for (let i = 0; i < size; i++) { const I = i * W + w - i; let s = f[i]; for (let k = Math.max(0, i - w); k < i; k++) s -= A[I + k] * f[k]; f[i] = s; }
  for (let i = 0; i < size; i++) f[i] /= A[i * W + w];
  for (let i = size - 1; i >= 0; i--) { const I = i * W + w - i, v = f[i]; for (let k = Math.max(0, i - w); k < i; k++) f[k] -= A[I + k] * v; }
  return f;
}

/**
 * How the ground moves from one state to the next while the water squeezed out of it drains away. The change is made at
 * once. Returns the movement at the end, and the settlement by time of the place that settles most.
 */
export function drain(from, to, floor, open = false) {
  if (!to.water) return { fails: 'dry' };
  const m = mesh([from, to], floor), one = build(from, m, true), before = settleDown(one, 1);
  if (!before.ok) return { fails: 'before' };
  const two = build(to, m, true), { gw = 9.81 } = to, stiff = m.elements.map(() => false);
  for (const p of two.pts) if (p.hard) stiff[p.e] = true;
  two.stiff = stiff;
  const hold = holders(m, one, two, to, open);
  if (!hold.length) return { fails: 'dry' };
  // Movement and pressure are numbered together, point by point, to keep the band narrow.
  const holds = new Set(hold), pAt = new Int32Array(m.nodes.length).fill(-1), uAt = new Int32Array(two.size);
  let size = 0;
  m.nodes.forEach((_, i) => { for (const d of [2 * i, 2 * i + 1]) if (two.slot[d] >= 0) uAt[two.slot[d]] = size++; if (holds.has(i)) pAt[i] = size++; });
  // Pressure at each sampling point: the four corner functions, their slopes, and how easily water moves there.
  const wet = [];
  const cvs = [];
  two.pts.forEach((p) => {
    if (stiff[p.e] || !one.active[p.e]) return;
    const c = corners(m.elements[p.e]), q = c.map((n) => pAt[n]);
    if (q.every((v) => v < 0)) return;
    const [a, b] = POINTS[p.key % 4], S = [[-1, -1], [1, -1], [1, 1], [-1, 1]], N = S.map(([s, t]) => (1 + s * a) * (1 + t * b) / 4), da = S.map(([s, t]) => s * (1 + t * b) / 4), db = S.map(([s, t]) => t * (1 + s * a) / 4);
    let xa = 0, xb = 0, ya = 0, yb = 0;
    c.forEach((n, k) => { const [X, Y] = m.nodes[n]; xa += da[k] * X; xb += db[k] * X; ya += da[k] * Y; yb += db[k] * Y; });
    const det = xa * yb - xb * ya, gx = da.map((v, k) => (v * yb - db[k] * ya) / det), gy = da.map((v, k) => (db[k] * xa - v * xb) / det), k = p.k / gw;
    wet.push({ p, q, N, gx, gy, k });
    cvs.push(k * p.d1);
  });
  let w = 0;
  const groups = [...two.pts.map((p) => p.dof.filter((v) => v >= 0).map((v) => uAt[v]))];
  wet.forEach((s) => groups.push([...s.p.dof.filter((v) => v >= 0).map((v) => uAt[v]), ...s.q.filter((v) => v >= 0)]));
  for (const g of groups) w = Math.max(w, Math.max(...g) - Math.min(...g));
  const W = w + 1, still = new Float64Array(size * W), flow = new Float64Array(size * W), put = (A, i, j, v) => { if (j <= i) A[i * W + j - i + w] += v; };
  for (const p of two.pts) for (let a = 0; a < 16; a++) {
    if (p.dof[a] < 0) continue;
    const i = uAt[p.dof[a]], na = a >> 1, ax = a & 1 ? 0 : p.bx[na], ay = a & 1 ? p.by[na] : 0, as = a & 1 ? p.bx[na] : p.by[na];
    const sx = p.d1 * ax + p.d2 * ay, sy = p.d2 * ax + p.d1 * ay, st = p.d3 * as;
    for (let b = 0; b < 16; b++) { if (p.dof[b] < 0) continue; const nb = b >> 1; put(still, i, uAt[p.dof[b]], p.det * (b & 1 ? sy * p.by[nb] + st * p.bx[nb] : sx * p.bx[nb] + st * p.by[nb])); }
  }
  for (const { p, q, N, gx, gy, k } of wet) q.forEach((i, a) => {
    if (i < 0) return;
    for (let b = 0; b < 16; b++) { if (p.dof[b] < 0) continue; const j = uAt[p.dof[b]], v = -p.det * N[a] * (b & 1 ? p.by[b >> 1] : p.bx[b >> 1]); put(still, i, j, v); put(still, j, i, v); }
    q.forEach((j, b) => { if (j < 0) return; put(still, i, j, -p.det * N[a] * N[b] / WATER); put(flow, i, j, -p.det * k * (gx[a] * gx[b] + gy[a] * gy[b])); });
  });
  // The movement so far, for the points that are there both before and after.
  let u = new Float64Array(two.size), press = new Float64Array(size), kept = new Map(one.pts.map((p, i) => [p.key, before.evp.subarray(4 * i, 4 * i + 4)]));
  for (let i = 0; i < two.slot.length; i++) if (two.slot[i] >= 0 && one.slot[i] >= 0) u[two.slot[i]] = before.u[one.slot[i]];
  const start = u, high = Math.max(...to.ground.map((p) => p[1])) - floor, slow = Math.min(...cvs.filter((v) => v > 0)), long = high * high / slow;
  const states = [];
  let t = 0, most = 0, next = 1e-5 * long, first = 0, old = null;
  for (let step = 0; step < 70; step++) {
    // Two steps back as well as one (BDF2), which keeps the timing right with steps this long.
    const dt = next - t, g = old ? dt / old.dt : 0, lead = (1 + 2 * g) / (1 + g), near = (1 + g) / lead, far = g * g / (1 + g) / lead, A = still.slice();
    const mix = (a, b) => (old ? a.map((v, i) => near * v - far * b[i]) : a), uWas = mix(u, old?.u), pWas = mix(press, old?.press);
    for (let i = 0; i < A.length; i++) A[i] += dt / lead * flow[i];
    factor(A, size, w);
    // Water that was in each part of the ground at the last step.
    const held = new Float64Array(size);
    for (const { p, q, N } of wet) {
      let swell = 0, was = 0;
      for (let b = 0; b < 16; b++) if (p.dof[b] >= 0) swell += (b & 1 ? p.by[b >> 1] : p.bx[b >> 1]) * uWas[p.dof[b]];
      q.forEach((i, a) => { if (i >= 0) was += N[a] * pWas[i]; });
      q.forEach((i, a) => { if (i >= 0) held[i] -= p.det * N[a] * (swell + was / WATER); });
    }
    let full;
    two.solve = (f) => { full = held.slice(); for (let i = 0; i < two.size; i++) full[uAt[i]] = f[i]; back(A, size, w, full); return Float64Array.from(uAt, (i) => full[i]); };
    const r = settleDown(two, 1, { kept });
    if (!r.ok) return { fails: step ? 'later' : 'soon', at: next };
    old = { u, press, dt };
    u = r.u; press = full; kept = new Map(two.pts.map((p, i) => [p.key, r.evp.subarray(4 * i, 4 * i + 4)]));
    most = hold.reduce((v, n) => Math.max(v, Math.abs(press[pAt[n]])), 0);
    if (!step) first = most;
    t = next; next = t * GROW;
    states.push([t, u]);
    if (most < 0.01 * first || first < 1e-3) break;
  }
  const both = m.elements.map((_, i) => one.active[i] && two.active[i]), used = new Set(m.elements.flatMap((e, i) => (both[i] ? e : [])));
  const move = (v, i) => (used.has(i >> 1) && two.slot[i] >= 0 && one.slot[i] >= 0 ? v[two.slot[i]] - start[two.slot[i]] : 0);
  const moved = m.nodes.map(([x, y], i) => [x, y, move(u, 2 * i), move(u, 2 * i + 1)]), tops = [];
  for (let c = 0; c < m.nx; c++) { let r = 0; while (r < m.ny && !both[c * m.ny + r]) r++; if (r < m.ny) { const e = m.elements[c * m.ny + r]; tops.push(e[6], e[5], e[4]); } }
  const spot = tops.reduce((a, i) => (Math.abs(moved[i][3]) > Math.abs(moved[a][3]) ? i : a)), curve = states.map(([at, v]) => [at, -move(v, 2 * spot + 1)]);
  return { moved, tops: [...new Set(tops)].map((i) => moved[i]), elements: m.elements.filter((_, i) => both[i]).map(corners), most: Math.max(...moved.map((p) => Math.hypot(p[2], p[3]))), spot: moved[spot].slice(0, 2), curve, first };
}
