// Stress and movement in a drawn section by finite elements: plane strain, eight-node elements with four sampling
// points, elastic soil that yields by Mohr-Coulomb without swelling. Yielding is followed by the viscoplastic method of
// Zienkiewicz and Cormeau, and the factor of safety is found by weakening the soil until no balance is reached
// (Griffiths and Lane 1999). Concrete stays elastic. Soil can slip along it in a thin skin with `grip` of its strength,
// and with `tear` it opens in cracks where it is pulled. Anchors are steady forces.
// Compression is negative inside this file. Units: metres, kN, kPa, degrees.
import { heightAt, bandsAt, breaks } from './engine.mjs';

const ROUNDS = 800, SAME = 1e-4, NU = 0.3, STEEP = 2.75, CONCRETE = { E: 2.5e7, nu: 0.2 };
// The skin around concrete is softer, so that slipping settles in a sensible number of rounds.
const SOFT = 2;
const G = 1 / Math.sqrt(3), POINTS = [[-G, -G], [G, -G], [G, G], [-G, G]];
const upright = (p, q) => Math.abs(q[1] - p[1]) > 0.02 && q[0] - p[0] <= Math.max(0.011, 0.02 * Math.abs(q[1] - p[1]));

/** What stops this method from being used on a section, as sentences. */
export function unsuited(section, floor = -Infinity) {
  const out = [], g = section.ground;
  if (g.some((p, i) => i && !upright(g[i - 1], p) && Math.abs(p[1] - g[i - 1][1]) > STEEP * (p[0] - g[i - 1][0]))) out.push('The ground has a face steeper than 70° that is not upright. This method needs it either flatter or straight up.');
  (section.anchors ?? []).forEach((a, i) => { if (a.y2 <= floor || a.x2 <= g[0][0] || a.x2 >= g.at(-1)[0]) out.push(`Anchor ${i + 1} ends outside the ground that is worked out. Set a lower hard base or widen the drawing.`); });
  return out;
}

/** The ground between upright faces, each piece carried on level past its ends so that it can be a line of the mesh. */
function pieces(ground) {
  const out = [[ground[0]]];
  for (let i = 1; i < ground.length; i++) { if (upright(ground[i - 1], ground[i])) out.push([ground[i]]); else out.at(-1).push(ground[i]); }
  return out;
}
const level = (pts, x) => (x <= pts[0][0] ? pts[0][1] : x >= pts.at(-1)[0] ? pts.at(-1)[1] : heightAt(pts, x));

/**
 * Elements in columns, shared by all the given stages of one section. Rows follow the ground, layers and concrete where
 * there is room, and every sampling point looks up its own soil. Elements above a stage's ground are left out of it.
 */
function mesh(stages, floor) {
  const { ground } = stages[0], from = ground[0][0], to = ground.at(-1)[0], width = to - from;
  const all = (f) => stages.flatMap(f), lands = all((s) => pieces(s.ground)), blocks = all((s) => s.blocks ?? []);
  const faces = all((s) => s.ground.flatMap((p, i) => (i && upright(s.ground[i - 1], p) ? [(p[0] + s.ground[i - 1][0]) / 2] : [])));
  const near = Math.max(width * 2e-3, 0.03), tall = Math.max(...lands.flat().map((p) => p[1])) - floor;
  // A thin skin of soil around concrete, where slipping against it takes place.
  const skin = all((s) => (s.blocks?.length && s.grip < 1 ? [1] : [])).length ? Math.max(1.05 * near, 0.012 * tall) : 0;
  const strong = [...faces, ...blocks.flatMap((b) => [b.x1, b.x2]), ...(skin ? blocks.flatMap((b) => [b.x1 - skin, b.x2 + skin]) : []), from, to];
  const soft = [...all((s) => breaks({ ...s, layers: [...s.layers, ...(s.water ? [{ points: s.water }] : [])] })), ...all((s) => s.loads ?? []).flatMap((l) => [l.x1, l.x2]), ...all((s) => s.anchors ?? []).map((a) => a.x)];
  // Faces and concrete come first. Other corners give way when they are very close to one.
  const marks = [];
  for (const x of [...strong, ...soft]) if (x >= from && x <= to && !marks.some((m) => Math.abs(m - x) < near)) marks.push(x);
  marks.sort((a, b) => a - b);
  marks[0] = from; marks[marks.length - 1] = to;
  const roof = (x) => Math.max(...lands.map((l) => level(l, x)));
  const high = tall, wide = Math.max(width / 36, high / 12), xs = [marks[0]];
  for (let i = 1; i < marks.length; i++) { const n = Math.max(1, Math.round((marks[i] - marks[i - 1]) / wide)); for (let k = 1; k <= n; k++) xs.push(marks[i - 1] + (marks[i] - marks[i - 1]) * k / n); }
  const seen = new Set(), flats = [...new Set(blocks.flatMap((b) => [b.y1, b.y2, ...(skin ? [b.y1 - skin, b.y2 + skin] : [])]))];
  const layers = all((s) => s.layers.map((l) => l.points)).filter((p) => { const k = JSON.stringify(p); return seen.has(k) ? false : seen.add(k); });
  const raw = xs.map((x) => { const top = roof(x), clip = (y) => Math.max(floor, Math.min(top, y)); return [top, ...[...lands.map((l) => level(l, x)), ...layers.map((l) => heightAt(l, x)), ...flats].map(clip).sort((a, b) => b - a), floor]; });
  const rows = Array.from({ length: raw[0].length - 1 }, (_, k) => { const most = Math.max(...raw.map((l) => l[k] - l[k + 1])); return most < 1e-3 * high ? 0 : Math.max(1, Math.round(most / high * 11)); });
  const ny = rows.reduce((a, b) => a + b, 0), nx = xs.length - 1;
  const cols = raw.map((l) => {
    const least = (skin ? 0.1 : 0.2) * (l[0] - floor) / ny, y = [...l];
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
  /** The element that holds a point, and where in it, from -1 to 1 each way. */
  const locate = (x, y) => {
    let c = 0;
    while (c < nx - 1 && x > xs[c + 1]) c++;
    const t = Math.min(1, Math.max(0, (x - xs[c]) / (xs[c + 1] - xs[c]))), at = (r) => cols[c][r] + (cols[c + 1][r] - cols[c][r]) * t;
    let r = 0;
    while (r < ny - 1 && y < at(r + 1)) r++;
    return { c, r, e: c * ny + r, a: 2 * t - 1, b: Math.max(-1, Math.min(1, 2 * (y - at(r + 1)) / (at(r) - at(r + 1)) - 1)) };
  };
  return { nodes, elements, nx, ny, locate, skin, last: id(nx, 0), foot: (i) => { const r = i % step; return r === 2 * ny || r === step - 1; } };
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
function build(section, m, stiff, push = 0) {
  const { nodes, elements, nx, ny } = m, { gw = 9.81, gc = 24, water, blocks = [], anchors = [] } = section, n = nodes.length * 2, slot = new Int32Array(n).fill(-1);
  const active = elements.map((e) => { const x = (nodes[e[0]][0] + nodes[e[2]][0]) / 2; return (nodes[e[1]][1] + nodes[e[5]][1]) / 2 < heightAt(section.ground, x); });
  const used = new Uint8Array(nodes.length);
  elements.forEach((e, i) => { if (active[i]) e.forEach((k) => { used[k] = 1; }); });
  let size = 0;
  nodes.forEach((_, i) => { if (!used[i]) return; const side = i < 2 * ny + 1 || i >= m.last, foot = m.foot(i); if (!side && !foot) slot[2 * i] = size++; if (!foot) slot[2 * i + 1] = size++; });
  const pts = [], load = new Float64Array(size);
  const pore = (x, y) => (section.pore ? section.pore(x, y) : water ? Math.max(0, heightAt(water, x) - y) * gw : 0);
  const pull = (e, a, b, fx, fy) => { const { N } = shape(a, b); elements[e].forEach((i, k) => { const h = slot[2 * i], v = slot[2 * i + 1]; if (h >= 0) load[h] += N[k] * fx; if (v >= 0) load[v] += N[k] * fy; }); };
  // An anchor pulls its head into the ground and its bonded length back out. The head sits on a stiff plate.
  const plates = new Set();
  for (const a of anchors) {
    const head = [a.x, heightAt(section.ground, a.x)], dx = a.x2 - head[0], dy = a.y2 - head[1], L = Math.hypot(dx, dy), bond = Math.min(L, a.bond || L);
    let at = m.locate(...head);
    while (!active[at.e] && at.r < ny - 1) at = { ...at, r: at.r + 1, e: at.e + 1, b: 1 };
    plates.add(at.e);
    pull(at.e, at.a, at.b, a.T * dx / L, a.T * dy / L);
    for (let i = 0; i < 10; i++) { const t = 1 - (i + 0.5) / 10 * bond / L, p = m.locate(head[0] + dx * t, head[1] + dy * t); pull(p.e, p.a, p.b, -a.T / 10 * dx / L, -a.T / 10 * dy / L); }
  }
  elements.forEach((nodesOf, e) => {
    if (!active[e]) return;
    const dof = nodesOf.flatMap((i) => [slot[2 * i], slot[2 * i + 1]]);
    const cx = (nodes[nodesOf[0]][0] + nodes[nodesOf[2]][0]) / 2, cy = (nodes[nodesOf[1]][1] + nodes[nodesOf[5]][1]) / 2;
    const beside = (by) => blocks.some((q) => cx > q.x1 - by && cx < q.x2 + by && cy > q.y1 - by && cy < q.y2 + by), solid = beside(0);
    // Soil touching concrete holds on to it with part of its strength (thin layer of Desai and others 1984).
    const grip = !solid && m.skin && beside(m.skin) ? section.grip ?? 1 : 1;
    POINTS.forEach(([a, b], j) => {
      const s = shape(a, b);
      let x = 0, y = 0, xa = 0, xb = 0, ya = 0, yb = 0;
      nodesOf.forEach((i, k) => { const [X, Y] = nodes[i]; x += s.N[k] * X; y += s.N[k] * Y; xa += s.da[k] * X; xb += s.db[k] * X; ya += s.da[k] * Y; yb += s.db[k] * Y; });
      const det = xa * yb - xb * ya, bx = [], by = [];
      for (let k = 0; k < 8; k++) { bx.push((s.da[k] * yb - s.db[k] * ya) / det); by.push((s.db[k] * xa - s.da[k] * xb) / det); }
      const soil = section.soils[bandsAt(section, x).findLast((t) => t.top >= y - 1e-9)?.soil ?? section.soil], u = pore(x, y), wet = water && y < heightAt(water, x);
      const g = solid ? gc : wet ? soil.gsat : soil.g;
      for (let k = 0; k < 8; k++) {
        const v = dof[2 * k + 1], h = dof[2 * k];
        // Water pressure in the ground pushes back on the soil skeleton.
        if (v >= 0) load[v] += (-g * s.N[k] + by[k] * u) * det;
        if (h >= 0) load[h] += (push * g * s.N[k] + bx[k] * u) * det;
      }
      const hard = solid || plates.has(e);
      pts.push({ e, key: 4 * e + j, hard, dof, bx: Float64Array.from(bx), by: Float64Array.from(by), det, c: soil.c * grip, tan: Math.tan(soil.phi * Math.PI / 180) * grip, skin: grip < 1, k: soil.k ?? 0, E: hard ? CONCRETE.E : (stiff ? soil.E : 1e5) / (grip < 1 ? SOFT : 1), nu: hard ? CONCRETE.nu : NU });
    });
  });
  // Pressure on the surface: standing water, then the drawn loads. Upright faces take water only.
  const tops = [], three = [-Math.sqrt(0.6), 0, Math.sqrt(0.6)], edge = (list, f) => {
    const A = nodes[list[0]], B = nodes[list[2]], dx = B[0] - A[0], dy = B[1] - A[1];
    for (const a of three) {
      const w = a ? 5 / 18 : 8 / 18, N = [a * (a - 1) / 2, 1 - a * a, a * (a + 1) / 2], [fx, fy] = f(A[0] + dx * (a + 1) / 2, A[1] + dy * (a + 1) / 2, dx, dy);
      list.forEach((i, k) => { const h = slot[2 * i], v = slot[2 * i + 1]; if (h >= 0) load[h] += fx * N[k] * w; if (v >= 0) load[v] += fy * N[k] * w; });
    }
  };
  const press = (x, y) => (water ? Math.max(0, heightAt(water, x) - y) * gw : 0);
  for (let c = 0; c < nx; c++) {
    let r = 0;
    while (r < ny && !active[c * ny + r]) r++;
    if (r === ny) continue;
    const e = elements[c * ny + r], top = [e[6], e[5], e[4]], mid = nodes[e[5]][0];
    const q = (section.loads ?? []).reduce((t, l) => t + (mid > l.x1 && mid < l.x2 ? l.q : 0), 0);
    tops.push(top);
    edge(top, (x, y, dx, dy) => { const p = press(x, y); return [p * dy, -(p + q) * dx]; });
    for (; r < ny; r++) {
      const k = elements[c * ny + r];
      if (c > 0 && !active[(c - 1) * ny + r]) edge([k[0], k[7], k[6]], (x, y, dx, dy) => [press(x, y) * dy, 0]);
      if (c < nx - 1 && !active[(c + 1) * ny + r]) edge([k[2], k[3], k[4]], (x, y, dx, dy) => [-press(x, y) * dy, 0]);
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
  return { ...m, tear: section.tear, pts, load, size, slot, active, tops, K, w };
}

function solve({ K, w, size }, f) {
  const W = w + 1;
  for (let i = 0; i < size; i++) { const I = i * W + w - i; let s = f[i]; for (let k = Math.max(0, i - w); k < i; k++) s -= K[I + k] * f[k]; f[i] = s / K[I + i]; }
  for (let i = size - 1; i >= 0; i--) { const I = i * W + w - i, v = f[i] /= K[I + i]; for (let k = Math.max(0, i - w); k < i; k++) f[k] -= K[I + k] * v; }
  return f;
}

/** Let the soil yield until forces balance. Returns whether they did, with the movement and the yielding so far. */
function settleDown(model, factor, start) {
  const { pts, size, load, tear } = model, n = pts.length, evp = new Float64Array(n * 4), body = new Float64Array(size);
  const strength = pts.map((p) => { const phi = Math.atan(p.tan / factor); return [Math.sin(phi), p.c / factor * Math.cos(phi)]; });
  // Half the usual limit: next to much stiffer concrete a full step can swing for ever.
  const steps = pts.map((p, i) => (p.hard ? Infinity : 0.5 * 4 * (1 + p.nu) * (1 - 2 * p.nu) / (p.E * (1 - 2 * p.nu + strength[i][0] ** 2))));
  const least = Math.min(...steps.filter((_, i) => !pts[i].skin));
  const spread = (p, i, by) => { // forces that hold the yielded strain in place
    const [x, y, t, z] = by, sx = p.d1 * x + p.d2 * (y + z), sy = p.d1 * y + p.d2 * (x + z), st = p.d3 * t;
    for (let k = 0; k < 8; k++) { const h = p.dof[2 * k], v = p.dof[2 * k + 1]; if (h >= 0) body[h] += (p.bx[k] * sx + p.by[k] * st) * p.det; if (v >= 0) body[v] += (p.by[k] * sy + p.bx[k] * st) * p.det; }
  };
  // Yielding from an earlier stage carries on in the soil that is still there.
  if (start) pts.forEach((p, i) => { const own = start.kept.get(p.key); if (own && !p.hard) { evp.set(own, 4 * i); spread(p, i, own); } });
  let old = null, u, rounds = 0, ok = false;
  for (; rounds < ROUNDS; rounds++) {
    const f = new Float64Array(size);
    for (let i = 0; i < size; i++) f[i] = load[i] + body[i];
    u = model.solve ? model.solve(f) : solve(model, f);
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
      if (p.hard) continue;
      let ex = 0, ey = 0, et = 0;
      for (let k = 0; k < 8; k++) { const h = p.dof[2 * k], v = p.dof[2 * k + 1]; if (h >= 0) { ex += p.bx[k] * u[h]; et += p.by[k] * u[h]; } if (v >= 0) { ey += p.by[k] * u[v]; et += p.bx[k] * u[v]; } }
      ex -= evp[o]; ey -= evp[o + 1]; et -= evp[o + 2]; const ez = -evp[o + 3];
      const sx = p.d1 * ex + p.d2 * (ey + ez), sy = p.d1 * ey + p.d2 * (ex + ez), sz = p.d1 * ez + p.d2 * (ex + ey), t = p.d3 * et;
      const s = (sx + sy) / 2, r = Math.hypot((sx - sy) / 2, t), hi = Math.max(s + r, sz), lo = Math.min(s - r, sz);
      const F = (hi - lo) / 2 + (hi + lo) / 2 * strength[i][0] - strength[i][1];
      // Soil that cannot be pulled gives way across the pull, as a crack opening.
      const T = tear ? hi : 0, open = T > 0.05;
      if (F <= 0 && !open) continue;
      yielding = true;
      // Direction of flow: half the largest less half the smallest principal stress, differentiated.
      const q = r > 1e-12 ? (sx - sy) / (4 * r) : 0, h = r > 1e-12 ? t / r : 0, a = s + r >= sz ? 1 : 0, b = s - r <= sz ? 1 : 0, k = (p.skin ? steps[i] : least) * Math.max(0, F) / 2;
      const d = [k * (a * (0.5 + q) - b * (0.5 - q)), k * (a * (0.5 - q) - b * (0.5 + q)), k * (a + b) * h, k * ((1 - a) - (1 - b))];
      if (open) { const v = T / p.d1, f = a ? v : 0; d[0] += f * (0.5 + q); d[1] += f * (0.5 - q); d[2] += f * h; if (!a) d[3] += v; }
      for (let j = 0; j < 4; j++) evp[o + j] += d[j];
      spread(p, i, d);
    }
    if (!yielding) { ok = true; break; }
  }
  return { ok, u, evp, rounds };
}

/** Shear strain locked in at each element in use, as a share of the largest. */
function bands(model, evp) {
  const out = new Float64Array(model.elements.length);
  model.pts.forEach((p, i) => { out[p.e] += Math.hypot(evp[4 * i] - evp[4 * i + 1], evp[4 * i + 2]) / 4; });
  const top = Math.max(...out);
  return Array.from(out, (v) => (top ? v / top : 0)).filter((_, i) => model.active[i]);
}
const corners = (e) => [e[0], e[2], e[4], e[6]];

function reduce(section, m, push) {
  const model = build(section, m, false, push), at = (F) => settleDown(model, F);
  let lo = 0, hi = null, failed = null;
  for (let F = 1; !hi; F *= 1.35) { const r = at(F); if (r.ok) { lo = F; if (F > 8) return { F: null, over: F }; } else { hi = F; failed = r; } }
  if (!lo) { for (let F = hi / 1.35; F > 0.1; F /= 1.35) { const r = at(F); if (r.ok) { lo = F; break; } hi = F; failed = r; } if (!lo) return { F: null, under: hi }; }
  while (hi - lo > 0.01 * lo) { const F = (lo + hi) / 2, r = at(F); if (r.ok) lo = F; else { hi = F; failed = r; } }
  return { F: lo, elements: m.elements.filter((_, i) => model.active[i]).map((e) => corners(e).map((k) => m.nodes[k])), shear: bands(model, failed.evp) };
}
/** The factor of safety by weakening the soil, and where the shearing gathers when it fails. */
export function weaken(section, floor) {
  const m = mesh([section], floor), { kh = 0, ground } = section, fall = ground[0][1] - ground.at(-1)[1], ys = ground.map((p) => p[1]);
  if (!kh) return reduce(section, m, 0);
  // The earthquake pushes downhill. With the ends about level either way could be worse.
  const ways = Math.abs(fall) > 0.1 * (Math.max(...ys) - Math.min(...ys)) ? [Math.sign(fall)] : [1, -1];
  return ways.map((w) => reduce(section, m, w * kh)).reduce((a, b) => ((b.F ?? b.over ?? 0) < (a.F ?? a.over ?? 0) ? b : a));
}

/** How far the ground moves from one state to the next: loads put on, soil dug out or placed, water raised or lowered. */
export function movement(from, to, floor) {
  const m = mesh([from, to], floor), one = build(from, m, true), before = settleDown(one, 1);
  if (!before.ok) return { fails: 'before' };
  const kept = new Map(one.pts.map((p, i) => [p.key, before.evp.subarray(4 * i, 4 * i + 4)]));
  const two = build(to, m, true), after = settleDown(two, 1, { kept });
  if (!after.ok) return { fails: 'after' };
  // Soil that is only there in one of the two has no movement to show.
  const both = m.elements.map((_, i) => one.active[i] && two.active[i]), used = new Set(m.elements.flatMap((e, i) => (both[i] ? e : [])));
  const part = (i) => (used.has(i >> 1) && two.slot[i] >= 0 && one.slot[i] >= 0 ? after.u[two.slot[i]] - before.u[one.slot[i]] : 0);
  const moved = m.nodes.map(([x, y], i) => [x, y, part(2 * i), part(2 * i + 1)]), tops = [];
  for (let c = 0; c < m.nx; c++) { let r = 0; while (r < m.ny && !both[c * m.ny + r]) r++; if (r < m.ny) { const e = m.elements[c * m.ny + r]; tops.push(e[6], e[5], e[4]); } }
  return { moved, tops: [...new Set(tops)].map((i) => moved[i]), elements: m.elements.filter((_, i) => both[i]).map(corners), most: Math.max(...moved.map((p) => Math.hypot(p[2], p[3]))) };
}
/** Movement when the loads of one section are put on. */
export const loadMovement = (section, floor) => movement({ ...section, loads: [] }, section, floor);
export const internals = { mesh, build, settleDown, corners, POINTS };
