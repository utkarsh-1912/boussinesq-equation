// Slope stability of a drawn cross-section. Runs in the browser, and in Node for the tests.
// Units: metres, kN/m3, kPa, degrees. x runs left to right and y is up.
//
// A layer line is the top of a soil. At any point the soil belongs to the lowest line that is still above the point, so
// lines may meet, cross or run outside the ground without leaving gaps.

/** Height of a line at x. Lines carry on level beyond their ends. */
export function heightAt(points, x) {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x <= x1) { const [x0, y0] = points[i - 1]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
  }
  return points.at(-1)[1];
}

/** Soil bands at x, from the ground down: [{ top, bottom, soil }]. The last one has no bottom. */
export function bandsAt(section, x) {
  const ground = heightAt(section.ground, x);
  const tops = section.layers.map((l, i) => ({ y: Math.min(ground, heightAt(l.points, x)), soil: l.soil, i })).sort((a, b) => b.y - a.y || a.i - b.i);
  const bands = [{ top: ground, bottom: -Infinity, soil: section.soil }];
  for (const t of tops) { bands.at(-1).bottom = t.y; bands.push({ top: t.y, bottom: -Infinity, soil: t.soil }); }
  return bands.filter((b) => b.top - b.bottom > 1e-9);
}

/** Every x where the pattern of soils can change. */
export function breaks(section) {
  const lines = [section.ground, ...section.layers.map((l) => l.points)];
  const [a, b] = [section.ground[0][0], section.ground.at(-1)[0]];
  const xs = new Set(lines.flat().map((p) => p[0]).filter((x) => x >= a && x <= b));
  const sorted = [...xs].sort((p, q) => p - q);
  for (let i = 1; i < sorted.length; i++) {
    const [x0, x1] = [sorted[i - 1], sorted[i]];
    for (let j = 0; j < lines.length; j++) {
      for (let k = j + 1; k < lines.length; k++) {
        const d0 = heightAt(lines[j], x0) - heightAt(lines[k], x0), d1 = heightAt(lines[j], x1) - heightAt(lines[k], x1);
        if (d0 * d1 < 0) xs.add(x0 + (x1 - x0) * d0 / (d0 - d1));
      }
    }
  }
  return [...xs].sort((p, q) => p - q);
}

/** The circle through two points of the ground that bulges `sag` chord lengths below them. */
function circle(section, xa, xb, sag) {
  const ya = heightAt(section.ground, xa), yb = heightAt(section.ground, xb);
  const dx = xb - xa, dy = yb - ya, chord = Math.hypot(dx, dy), d = sag * chord, R = (chord * chord / 4 + d * d) / (2 * d);
  return { cx: (xa + xb) / 2 - dy / chord * (R - d), cy: (ya + yb) / 2 + dx / chord * (R - d), R, xa, xb, ya, yb };
}

/** Cut the sliding mass into slices. Returns null when the circle is not a possible slide. */
function slice(section, c, n) {
  if (c.cy < Math.max(c.ya, c.yb)) return null;
  const { floor = -Infinity, minDepth = 0, loads = [], water, gw = 9.81, kh = 0 } = section;
  const low = c.cx > c.xa && c.cx < c.xb ? c.cy - c.R : Math.min(c.ya, c.yb);
  if (low < floor - 1e-9) return null;
  const side = c.yb >= c.ya ? 1 : -1; // the mass moves towards the lower end
  const b = (c.xb - c.xa) / n, out = [];
  let deepest = 0;
  for (let i = 0; i < n; i++) {
    const x = c.xa + (i + 0.5) * b, off = x - c.cx, base = c.cy - Math.sqrt(c.R * c.R - off * off);
    const ground = heightAt(section.ground, x), h = ground - base;
    if (h < -1e-9) return null;
    deepest = Math.max(deepest, h);
    const wet = water ? Math.min(heightAt(water, x), ground) : -Infinity;
    let W = 0, turn = 0, soil = section.soil;
    for (const s of bandsAt(section, x)) {
      if (s.top <= base) break;
      const bottom = Math.max(s.bottom, base), split = Math.min(s.top, Math.max(bottom, wet)), m = section.soils[s.soil];
      for (const [hi, lo, g] of [[s.top, split, m.g], [split, bottom, m.gsat]]) { const w = g * (hi - lo) * b; W += w; turn += w * (c.cy - (hi + lo) / 2); }
      soil = s.soil;
    }
    const selfWeight = W;
    for (const l of loads) W += l.q * Math.max(0, Math.min(l.x2, x + b / 2) - Math.max(l.x1, x - b / 2));
    const m = section.soils[soil], sin = side * off / c.R;
    out.push({ x, b, base, ground, W, sin, cos: Math.sqrt(1 - sin * sin), u: Math.max(0, wet - base) * gw, c: m.c, tan: Math.tan(m.phi * Math.PI / 180), soil, quake: kh * selfWeight, quakeTurn: kh * turn / c.R });
  }
  return deepest < minDepth ? null : out;
}

const drive = (s) => s.reduce((t, i) => t + i.W * i.sin + i.quakeTurn, 0);

export function bishop(s) {
  const D = drive(s);
  if (!(D > 0)) return null;
  let F = 1.5;
  for (let k = 0; k < 200; k++) {
    let resist = 0;
    for (const i of s) {
      const m = i.cos + i.sin * i.tan / F;
      if (m < 0.2) return null; // the method breaks down here
      resist += (i.c * i.b + (i.W - i.u * i.b) * i.tan) / m;
    }
    const next = resist / D, change = Math.abs(next - F);
    F = next;
    if (!(F > 0)) return null;
    if (change < 1e-10) break;
  }
  return F;
}

export function fellenius(s) {
  const D = drive(s);
  if (!(D > 0)) return null;
  return s.reduce((t, i) => t + i.c * i.b / i.cos + Math.max(0, i.W * i.cos - i.quake * i.sin - i.u * i.b / i.cos) * i.tan, 0) / D;
}

/** Spencer's method: one angle for every force between slices, chosen so that forces and moments both balance. */
export function spencer(s) {
  if (s.some((i) => i.quake)) return null;
  const solve = (theta, moment) => {
    const sum = (F) => s.reduce((t, i) => {
      const a = Math.asin(i.sin) - theta;
      const Q = (i.c * i.b / i.cos / F + i.tan / F * (i.W * i.cos - i.u * i.b / i.cos) - i.W * i.sin) / (Math.cos(a) * (1 + i.tan / F * Math.tan(a)));
      return t + (moment ? Q * Math.cos(a) : Q);
    }, 0);
    // Resistance falls as F grows, so the sum changes sign once.
    let lo = 0.05, hi = 100;
    if (!(sum(hi) < 0)) return null;
    for (let k = 0; k < 70; k++) { const m = (lo + hi) / 2; if (sum(m) > 0) lo = m; else hi = m; }
    return (lo + hi) / 2;
  };
  const gap = (t) => { const f = solve(t, false), m = solve(t, true); return f === null || m === null ? NaN : f - m; };
  let last = [0, gap(0)];
  for (let d = 2; d <= 60; d += 2) {
    const t = d * Math.PI / 180, g = gap(t);
    if (Number.isNaN(g)) return null;
    if (g * last[1] <= 0) {
      let [a, ga] = last, b = t;
      for (let k = 0; k < 40; k++) { const m = (a + b) / 2, gm = gap(m); if (gm * ga > 0) { a = m; ga = gm; } else b = m; }
      return solve((a + b) / 2, true);
    }
    last = [t, g];
  }
  return null;
}

/** Look for the circle with the lowest Bishop factor of safety. */
export function analyse(section) {
  const from = section.ground[0][0], to = section.ground.at(-1)[0], width = to - from;
  const at = ([xa, xb, sag]) => {
    if (xa < from || xb > to || xb - xa < width / 200 || sag < 0.01 || sag > 0.5) return Infinity;
    const s = slice(section, circle(section, xa, xb, sag), 30);
    return (s && bishop(s)) ?? Infinity;
  };
  const xs = [...new Set([...section.ground.map((p) => p[0]), ...Array.from({ length: 31 }, (_, i) => from + width * i / 30)])].sort((a, b) => a - b);
  const found = [];
  let tried = 0;
  for (let i = 0; i < xs.length; i++) {
    for (let j = i + 1; j < xs.length; j++) {
      if (Math.abs(heightAt(section.ground, xs[i]) - heightAt(section.ground, xs[j])) < 1e-6) continue;
      for (const sag of [0.03, 0.07, 0.12, 0.18, 0.25, 0.33, 0.42]) {
        const p = [xs[i], xs[j], sag], f = at(p);
        tried++;
        if (Number.isFinite(f)) found.push([f, p]);
      }
    }
  }
  if (!found.length) return null;
  found.sort((a, b) => a[0] - b[0]);
  // Improve several starts that are not neighbours, so one local dip does not hide a lower one.
  const starts = [];
  for (const s of found) {
    if (starts.every(([, q]) => Math.abs(q[0] - s[1][0]) + Math.abs(q[1] - s[1][1]) > width / 12 || Math.abs(q[2] - s[1][2]) > 0.1)) starts.push(s);
    if (starts.length === 8) break;
  }
  let best = found[0];
  for (let [f, p] of starts) {
    let step = [width / 40, width / 40, 0.04];
    for (let k = 0; k < 120 && step[0] > width * 1e-5; k++) {
      let better = false;
      for (let i = 0; i < 3; i++) {
        for (const sign of [1, -1]) {
          const q = [...p];
          q[i] += sign * step[i];
          const v = at(q);
          tried++;
          if (v < f) { f = v; p = q; better = true; }
        }
      }
      if (!better) step = step.map((v) => v / 2);
    }
    if (f < best[0]) best = [f, p];
  }
  const c = circle(section, ...best[1]), s = slice(section, c, 120);
  if (!s) return null;
  return { circle: c, bishop: bishop(s), fellenius: fellenius(s), spencer: spencer(s), tried, slices: s.map(({ x, b, base, ground, W, u, soil }) => ({ x, b, base, ground, W, u, soil })) };
}

export const internals = { circle, slice };
