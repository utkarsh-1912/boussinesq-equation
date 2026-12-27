// Steady flow of water through a drawn section, by finite elements with straight-sided triangles.
// The water line at the two ends of the drawing, and any water standing on the ground, set the levels that drive the
// flow. The line in between is found here: soil above it lets almost no water through, and water may leave through the
// face of a slope. The base of the section and the ground above water are closed.
import { heightAt, bandsAt, breaks } from './engine.mjs';

const DRY = 1e-3; // share of the permeability left above the water line

/** Solve K h = f for a symmetric banded matrix, stored as the lower half: K[i * (w + 1) + i - j]. K and f are used up. */
function solve(K, f, n, w) {
  const at = (i, j) => i * (w + 1) + i - j;
  for (let j = 0; j < n; j++) {
    for (let k = Math.max(0, j - w); k < j; k++) {
      const v = K[at(j, k)];
      if (v) for (let i = j, end = Math.min(n - 1, k + w); i <= end; i++) K[at(i, j)] -= K[at(i, k)] * v;
    }
    const d = Math.sqrt(K[at(j, j)]);
    for (let i = j, end = Math.min(n - 1, j + w); i <= end; i++) K[at(i, j)] /= d;
  }
  for (let i = 0; i < n; i++) { for (let k = Math.max(0, i - w); k < i; k++) f[i] -= K[at(i, k)] * f[k]; f[i] /= K[at(i, i)]; }
  for (let i = n - 1; i >= 0; i--) { for (let k = i + 1, end = Math.min(n - 1, i + w); k <= end; k++) f[i] -= K[at(k, i)] * f[k]; f[i] /= K[at(i, i)]; }
  return f;
}

/** Points in columns. Rows follow the ground and every layer line, so no triangle holds two soils. */
function mesh(section, floor) {
  const { ground, layers, water } = section, lines = layers.map((l) => l.points), from = ground[0][0], to = ground.at(-1)[0], width = to - from;
  const marks = breaks({ ...section, layers: [...layers, { points: water }] }), xs = [marks[0]], tall = Math.max(...ground.map((p) => p[1])) - floor; // steep faces are cut by height
  for (let i = 1; i < marks.length; i++) {
    const a = marks[i - 1], b = marks[i], n = Math.max(1, Math.ceil((b - a) / (width / 100)), Math.ceil(Math.abs(heightAt(ground, b) - heightAt(ground, a)) / tall * 40));
    for (let k = 1; k <= n; k++) xs.push(a + (b - a) * k / n);
  }
  const levels = xs.map((x) => { const g = heightAt(ground, x); return [g, ...lines.map((l) => Math.max(floor, Math.min(g, heightAt(l, x)))).sort((a, b) => b - a), floor]; });
  const high = Math.max(...levels.map((l) => l[0])) - floor, rows = [];
  for (let k = 0; k <= lines.length; k++) rows.push(Math.max(3, Math.ceil(Math.max(...levels.map((l) => l[k] - l[k + 1])) / high * 28)));
  const nodes = [], ids = xs.map((x, c) => {
    const col = [];
    for (let k = 0; k < rows.length; k++) {
      for (let r = k ? 1 : 0; r <= rows[k]; r++) {
        const y = levels[c][k] + (levels[c][k + 1] - levels[c][k]) * r / rows[k];
        if (col.length && nodes[col.at(-1)].y - y < 1e-7) col.push(col.at(-1)); else { nodes.push({ x, y, top: !col.length, end: c === 0 || c === xs.length - 1 }); col.push(nodes.length - 1); }
      }
    }
    return col;
  });
  const parts = [];
  for (let c = 1; c < xs.length; c++) {
    for (let r = 1; r < ids[c].length; r++) {
      const [p, q, s, t] = [ids[c - 1][r - 1], ids[c - 1][r], ids[c][r], ids[c][r - 1]];
      // Cut each four-sided cell along its shorter diagonal.
      const d = (a, b) => Math.hypot(nodes[a].x - nodes[b].x, nodes[a].y - nodes[b].y);
      for (const tri of d(p, s) < d(q, t) ? [[p, q, s], [p, s, t]] : [[p, q, t], [q, s, t]]) {
        if (new Set(tri).size < 3) continue;
        const [A, B, C] = tri.map((i) => nodes[i]), area = Math.abs((B.x - A.x) * (C.y - A.y) - (C.x - A.x) * (B.y - A.y)) / 2;
        if (area < 1e-12) continue;
        const x = (A.x + B.x + C.x) / 3, y = (A.y + B.y + C.y) / 3, soil = section.soils[bandsAt(section, x).findLast((b) => b.top >= y).soil];
        // Flow along x and y between each pair of corners, before the permeability.
        const bx = [B.y - C.y, C.y - A.y, A.y - B.y], by = [C.x - B.x, A.x - C.x, B.x - A.x];
        parts.push({ tri, k: soil.k, m: bx.map((v, i) => bx.map((u, j) => (v * u + by[i] * by[j]) / (4 * area))) });
      }
    }
  }
  return { xs, nodes, ids, parts, high };
}

/** Returns { line, pore(x, y), flow, steady }. `line` is the water line, flow is in m3/s for each metre along the slope. */
export function seepage(section, floor) {
  const { ground, water, gw = 9.81 } = section, { xs, nodes, ids, parts, high } = mesh(section, floor), n = nodes.length;
  let w = 0;
  for (const p of parts) for (const i of p.tri) for (const j of p.tri) w = Math.max(w, i - j);
  const big = Math.max(...parts.map((p) => p.k)), level = nodes.map((p) => heightAt(water, p.x));
  // Heads that are known: under standing water, and in the ground at both ends of the drawing.
  const held = nodes.map((p, i) => ((p.top && level[i] >= p.y - 1e-9) || (p.end && p.y <= level[i] + 1e-9) ? level[i] : null));
  if (held.every((v) => v === null)) return null;
  // Held points in neighbouring columns belong to one body of water.
  const pool = new Int32Array(n);
  let body = 0, joined = false;
  for (const col of ids) { const wet = col.filter((i) => held[i] !== null); if (!wet.length) { joined = false; continue; } if (!joined) body++; joined = true; for (const i of wet) pool[i] = body; }
  const turns = new Uint8Array(n), face = nodes.map((p, i) => p.top && held[i] === null), open = new Uint8Array(n);
  let h = nodes.map((p, i) => level[i]), share = parts.map(() => 1), flow = 0, steady = false;
  const ramp = high / 60, assemble = () => {
    const K = new Float64Array(n * (w + 1));
    parts.forEach((p, e) => { for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { const i = p.tri[a], j = p.tri[b]; if (i >= j) K[i * (w + 1) + i - j] += p.k / big * share[e] * p.m[a][b]; } });
    return K;
  };
  for (let round = 0; round < 200; round++) {
    const mix = round < 10 ? 1 : round < 50 ? 0.5 : round < 90 ? 0.2 : 0.05;
    parts.forEach((p, e) => {
      const press = p.tri.reduce((t, i) => t + h[i] - nodes[i].y, 0) / 3, want = Math.max(DRY, Math.min(1, 1 + press / ramp + 0.5));
      share[e] += (want - share[e]) * mix;
    });
    const fixed = nodes.map((p, i) => held[i] ?? (open[i] ? p.y : null)), K = assemble(), f = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      for (let j = Math.max(0, i - w); j < i; j++) {
        const at = i * (w + 1) + i - j, v = K[at];
        if (!v) continue;
        if (fixed[i] !== null && fixed[j] === null) f[j] -= v * fixed[i];
        if (fixed[j] !== null && fixed[i] === null) f[i] -= v * fixed[j];
        if (fixed[i] !== null || fixed[j] !== null) K[at] = 0;
      }
    }
    for (let i = 0; i < n; i++) if (fixed[i] !== null) { K[i * (w + 1)] = 1; f[i] = fixed[i]; }
    const next = solve(K, f, n, w), into = new Float64Array(n);
    parts.forEach((p, e) => { for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) into[p.tri[a]] += p.k * share[e] * p.m[a][b] * next[p.tri[b]]; });
    let swaps = 0, move = 0;
    for (let i = 0; i < n; i++) {
      move = Math.max(move, Math.abs(next[i] - h[i]));
      if (!face[i]) continue;
      if (turns[i] > 8) continue; // hovering between open and closed: leave it
      if (open[i] ? into[i] > 0 : next[i] > nodes[i].y + 1e-9) { open[i] = open[i] ? 0 : 1; swaps++; turns[i]++; }
    }
    h = Array.from(next);
    // What each body of water gives or takes as a whole. Single points beside a steep face can trade water back and forth.
    const net = new Map();
    for (let i = 0; i < n; i++) if (held[i] !== null) net.set(pool[i], (net.get(pool[i]) ?? 0) + into[i]);
    flow = [...net.values()].reduce((t, v) => t + Math.max(0, v), 0);
    if (round > 10 && !swaps && move < high * (round < 60 ? 1e-4 : 1e-3)) { steady = true; break; }
  }
  // Under standing water the line is the water itself. Elsewhere it is the highest point without suction.
  const tops = xs.map((x, c) => {
    const col = [...new Set(ids[c])], first = nodes[col[0]], over = heightAt(water, x);
    if (over >= first.y) return [x, over];
    let last = null;
    for (const i of col) {
      const p = h[i] - nodes[i].y;
      if (p >= -1e-9) return [x, last ? nodes[i].y + (last.y - nodes[i].y) * p / Math.max(1e-12, p - last.p) : nodes[i].y];
      last = { p, y: nodes[i].y };
    }
    return [x, floor];
  });
  const pillars = xs.map((x, c) => [...new Set(ids[c])].map((i) => [nodes[i].y, (h[i] - nodes[i].y) * gw]));
  const down = (col, y) => {
    if (y >= col[0][0]) return col[0][1];
    let lo = 0, hi = col.length - 1;
    if (y <= col[hi][0]) return col[hi][1];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (col[m][0] > y) lo = m; else hi = m; }
    return col[lo][1] + (col[hi][1] - col[lo][1]) * (col[lo][0] - y) / (col[lo][0] - col[hi][0]);
  };
  const pore = (x, y) => {
    let lo = 0, hi = xs.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m; else hi = m; }
    const t = Math.max(0, Math.min(1, (x - xs[lo]) / (xs[hi] - xs[lo])));
    return Math.max(0, down(pillars[lo], y) * (1 - t) + down(pillars[hi], y) * t);
  };
  return { line: thin(tops, high / 400), pore, flow, steady, ground };
}

/** Drop points that are within `off` of a straight line, for fewer corners in the searches. */
function thin(pts, off) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts.at(-1)];
  let worst = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = Math.abs(a[1] + (b[1] - a[1]) * (pts[i][0] - a[0]) / (b[0] - a[0]) - pts[i][1]); if (d > worst) [worst, at] = [d, i]; }
  return worst <= off ? [a, b] : [...thin(pts.slice(0, at + 1), off).slice(0, -1), ...thin(pts.slice(at), off)];
}

/** The section with its water worked out, ready for the stability search. */
export function withSeepage(section) {
  if (!section.seep || !section.water) return section;
  const s = seepage(section, section.floor);
  if (!s) return section;
  if (!s.steady) throw new Error('seepage');
  return { ...section, water: s.line, pore: s.pore, seepage: { line: s.line, flow: s.flow } };
}
