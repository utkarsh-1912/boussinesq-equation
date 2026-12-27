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
    if (x === x1) return y1; // exactly, so that lines meeting at a point tie there
    if (x < x1) { const [x0, y0] = points[i - 1]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
  }
  return points.at(-1)[1];
}

/** Soil bands at x, from the ground down: [{ top, bottom, soil }]. The last one has no bottom. */
export function bandsAt(section, x) {
  const ground = heightAt(section.ground, x);
  // Ordered by the lines as drawn, so that where the ground is cut below several of them the lowest still decides.
  const tops = section.layers.map((l, i) => ({ raw: heightAt(l.points, x), soil: l.soil, i })).sort((a, b) => b.raw - a.raw || a.i - b.i).map((t) => ({ ...t, y: Math.min(ground, t.raw) }));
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

/** The base of a slip as functions of x: height and tangent angle. */
const roundBase = (c) => ({ xa: c.xa, xb: c.xb, ya: c.ya, yb: c.yb, y: (x) => c.cy - Math.sqrt(Math.max(0, c.R ** 2 - (x - c.cx) ** 2)), angle: (x) => Math.asin((x - c.cx) / c.R) });
const lineBase = (pts) => ({
  xa: pts[0][0], xb: pts.at(-1)[0], ya: pts[0][1], yb: pts.at(-1)[1], pts, y: (x) => heightAt(pts, x),
  angle: (x) => { let i = 1; while (i < pts.length - 1 && x > pts[i][0]) i++; return Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]); },
});

const prepared = new WeakMap();
/**
 * Between two neighbouring corners or crossings every line is straight and the soils keep their order. Each such strip
 * holds the ground, the water and the soils from the top down as [height at its left edge, slope, soil].
 */
function strips(section) {
  if (!prepared.has(section)) {
    const { water } = section, corners = breaks(water ? { ...section, layers: [...section.layers, { points: water }] } : section), list = [];
    const sides = (section.blocks ?? []).flatMap((b) => [b.x1, b.x2]).filter((x) => x > corners[0] && x < corners.at(-1));
    const marks = [...corners, ...sides].sort((a, b) => a - b).filter((x, i, l) => !i || x - l[i - 1] > 1e-7);
    for (let i = 1; i < marks.length; i++) {
      const [a, b] = [marks[i - 1], marks[i]];
      const flat = (f) => { const l = f(a), k = (f(b) - l) / (b - a); return { y: l, k }; };
      const ground = flat((x) => heightAt(section.ground, x));
      const tops = section.layers.map((l, j) => ({ ...flat((x) => heightAt(l.points, x)), soil: l.soil, j })).map((t) => {
        const raw = t.y + t.k * (b - a) / 2;
        return raw > ground.y + ground.k * (b - a) / 2 ? { ...ground, soil: t.soil, j: t.j, raw } : { ...t, raw };
      }).sort((p, q) => q.raw - p.raw || p.j - q.j);
      list.push({ a, b, ground, water: water ? flat((x) => heightAt(water, x)) : null, soils: [{ ...ground, soil: section.soil }, ...tops] });
    }
    prepared.set(section, { marks, list });
  }
  return prepared.get(section);
}
const on = (t, strip, x) => t.y + t.k * (x - strip.a);
/** The points of a slip line, plus every place where it passes under a corner of the drawing or crosses a layer line. */
function edges(section, pts) {
  const xs = new Set(pts.map((p) => p[0]));
  for (const x of strips(section).marks) if (x > pts[0][0] && x < pts.at(-1)[0]) xs.add(x);
  const all = [...xs].sort((a, b) => a - b), extra = [];
  for (const { points } of section.layers) {
    let last = heightAt(pts, all[0]) - heightAt(points, all[0]);
    for (let i = 1; i < all.length; i++) {
      const now = heightAt(pts, all[i]) - heightAt(points, all[i]);
      if (last * now < 0) extra.push(all[i - 1] + (all[i] - all[i - 1]) * last / (last - now));
      last = now;
    }
  }
  return [...all, ...extra].sort((a, b) => a - b).filter((x, i, l) => !i || x - l[i - 1] > 1e-7).map((x) => [x]);
}

/** Where an anchor leaves the sliding mass, and the share of its force that the ground beyond can hold. */
export function anchorAt(section, a, base) {
  const head = [a.x, heightAt(section.ground, a.x)], dx = a.x2 - head[0], dy = a.y2 - head[1], L = Math.hypot(dx, dy);
  const inside = (t) => { const x = head[0] + dx * t; return x > base.xa && x < base.xb && head[1] + dy * t >= base.y(x) - 1e-9; };
  if (!L || !inside(0) || inside(1)) return null;
  let lo = 0, hi = 1;
  for (let k = 0; k < 40; k++) { const t = (lo + hi) / 2; if (inside(t)) lo = t; else hi = t; }
  if (lo * L < 1) return null; // cut right behind its head, an anchor holds nothing
  return { x: head[0] + dx * lo, y: head[1] + dy * lo, share: Math.min(1, (1 - lo) * L / Math.min(L, a.bond || L)), ux: dx / L, uy: dy / L };
}

/** Concrete does not shear, so a slip may pass under, over or beside a wall or footing but never through it. Blocks with the same `body` move as one. */
function cutsConcrete(blocks, base) {
  const side = new Map();
  for (const b of blocks) {
    const from = Math.max(b.x1, base.xa), to = Math.min(b.x2, base.xb);
    if (to - from < 1e-6) continue;
    let under = false, over = false;
    for (let i = 0; i <= 8; i++) {
      const y = base.y(from + (to - from) * i / 8);
      if (y <= b.y1 + 1e-6) under = true; else if (y >= b.y2 - 1e-6) over = true; else return true;
    }
    if (under && over) return true;
    const body = b.body ?? b, now = under ? -1 : 1;
    if (side.has(body) && side.get(body) !== now) return true;
    side.set(body, now);
  }
  return false;
}

/**
 * A tension crack ends the slip where it first lies `crack` below the ground, coming from the top. Slips that never get
 * that deep keep their full length.
 */
export function crackAt(section, base) {
  const { crack = 0 } = section;
  if (!(crack > 0)) return null;
  const s = base.yb >= base.ya ? 1 : -1, top = s > 0 ? base.xb : base.xa, end = s > 0 ? base.xa : base.xb, deep = (x) => heightAt(section.ground, x) - base.y(x) - crack;
  for (let i = 1; i <= 60; i++) {
    let a = top + (end - top) * (i - 1) / 60, b = top + (end - top) * i / 60;
    if (deep(b) < 0) continue;
    if (i === 60) return null;
    for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (deep(m) < 0) a = m; else b = m; }
    return { x: b, y: base.y(b), top: heightAt(section.ground, b) };
  }
  return null;
}
function shorten(base, c) {
  const s = base.yb >= base.ya ? 1 : -1, cut = { ...base, [s > 0 ? 'xb' : 'xa']: c.x };
  if (base.pts) cut.pts = s > 0 ? [...base.pts.filter((p) => p[0] < c.x - 1e-6), [c.x, c.y]] : [[c.x, c.y], ...base.pts.filter((p) => p[0] > c.x + 1e-6)];
  return cut;
}

/**
 * Cut the sliding mass into about n slices. Returns null when the shape is not a possible slide.
 * Results are turned so that the mass always slides towards -x. For each slice:
 *   x, y   middle of the base          a, dl  angle and length of the base
 *   fx, fy known forces: weight, loads, earthquake, standing water and anchors
 *   m      moment of those forces about the middle of the base, anticlockwise
 *   sx, sm sideways water force on the two sides of the slice, and its moment. Over the whole mass these cancel.
 */
function slice(section, base, n) {
  const crack = crackAt(section, base), s = base.yb >= base.ya ? 1 : -1;
  if (crack) base = shorten(base, crack);
  const { floor = -Infinity, minDepth = 0, loads = [], anchors = [], blocks = [], gc = 24, water, gw = 9.81, kh = 0 } = section;
  if (blocks.length && cutsConcrete(blocks, base)) return null;
  const { xa, xb } = base, out = [], { pore } = section;
  let deepest = 0;
  const cuts = [xa];
  const { list } = strips(section);
  const find = (x) => { let k = 0; while (k < list.length - 1 && x > list[k].b) k++; return list[k]; };
  let y1 = base.y(xa), g1 = on(find(xa).ground, find(xa), xa), w1 = water ? on(find(xa).water, find(xa), xa) : -Infinity;
  const corners = base.pts ? edges(section, base.pts) : [[xa], [xb]];
  for (let i = 1; i < corners.length; i++) {
    const [p, q] = [corners[i - 1][0], corners[i][0]], k = Math.max(1, Math.round(n * (q - p) / (xb - xa)));
    for (let j = 1; j <= k; j++) cuts.push(p + (q - p) * j / k);
  }
  for (let i = 1; i < cuts.length; i++) {
    const x0 = cuts[i - 1], x1 = cuts[i], b = x1 - x0, x = (x0 + x1) / 2, y = base.y(x);
    const strip = find(x), right = find(x1), y0 = y1, g0 = g1, w0 = w1;
    y1 = base.y(x1); g1 = on(right.ground, right, x1); w1 = water ? on(right.water, right, x1) : -Infinity;
    const ground = on(strip.ground, strip, x), h = ground - y;
    if (h < -1e-9 || y < floor - 1e-9) return null;
    deepest = Math.max(deepest, h);
    const level = water ? on(strip.water, strip, x) : -Infinity, wet = Math.min(level, ground);
    let sx = 0, sm = 0;
    if (level > y) {
      for (const side of [1, -1]) {
        if (crack && side === -s && i === (s > 0 ? cuts.length - 1 : 1)) continue; // the open face of the crack
        const g = side > 0 ? g0 : g1, foot = side > 0 ? y0 : y1, wl = side > 0 ? w0 : w1, top = Math.min(wl, g), z = top - foot;
        if (!(z > 0)) continue;
        const over = gw * (wl - top) * z, tri = gw * z * z / 2;
        sx += s * side * (over + tri);
        sm -= s * side * (over * (foot + z / 2 - y) + tri * (foot + z / 3 - y));
      }
    }
    let W = 0, turn = 0, soil = section.soil;
    for (let k = 0; k < strip.soils.length; k++) {
      const t = strip.soils[k], top = on(t, strip, x);
      if (top <= y + 1e-9) break;
      const bottom = k + 1 < strip.soils.length ? Math.max(on(strip.soils[k + 1], strip, x), y) : y;
      if (top - bottom <= 1e-9) continue;
      const split = Math.min(top, Math.max(bottom, wet)), g = section.soils[t.soil];
      const dry = g.g * (top - split) * b, soaked = g.gsat * (split - bottom) * b;
      W += dry + soaked; turn += dry * ((top + split) / 2 - y) + soaked * ((split + bottom) / 2 - y);
      soil = t.soil;
    }
    for (const q of blocks) { // concrete in place of the soil it displaces
      if (x <= q.x1 || x >= q.x2 || y > q.y1 + 1e-6) continue;
      const add = (hi, lo, w) => { if (hi > lo) { const f = w * (hi - lo) * b; W += f; turn += f * ((hi + lo) / 2 - y); } };
      const roof = Math.min(q.y2, ground);
      add(roof, q.y1, gc);
      for (let k = 0; k < strip.soils.length; k++) {
        const hi = Math.min(roof, on(strip.soils[k], strip, x)), lo = Math.max(q.y1, k + 1 < strip.soils.length ? on(strip.soils[k + 1], strip, x) : -Infinity), g = section.soils[strip.soils[k].soil];
        add(hi, Math.max(lo, wet), -g.g); add(Math.min(hi, wet), lo, -g.gsat);
      }
    }
    const a = s * base.angle(x), m = section.soils[soil];
    let fx = -kh * W, fy = -W, moment = kh * turn;
    for (const l of loads) fy -= l.q * Math.max(0, Math.min(l.x2, x1) - Math.max(l.x1, x0));
    if (level > ground) fy -= gw * (level - ground) * b; // standing water presses square to the ground
    const z0 = Math.max(0, w0 - g0), z1 = Math.max(0, w1 - g1);
    if (z0 + z1 > 0) { // its sideways part, exact even where a slice holds an upright face
      const foot = Math.min(g0, w0), rise = Math.min(g1, w1) - foot, push = s * gw * (z0 + z1) / 2 * rise;
      fx += push; moment -= push * (foot + rise * (z0 + 2 * z1) / (3 * (z0 + z1)) - y);
    }
    out.push({ x: s * x, y, b, a, dl: b / Math.cos(a), W, ground, u: pore && level <= ground ? pore(x, y) : Math.max(0, level - y) * gw, c: m.c, tan: Math.tan(m.phi * Math.PI / 180), soil, fx, fy, m: moment, sx, sm });
  }
  if (deepest < minDepth) return null;
  if (crack) { // water standing in the crack pushes the mass out
    const h = (crack.top - crack.y) * (section.crackFull ?? 1), P = gw * h * h / 2, i = s > 0 ? out.at(-1) : out[0];
    i.fx -= P; i.m += P * (crack.y + h / 3 - i.y);
  }
  for (const a of anchors) {
    const hit = anchorAt(section, a, base);
    if (!hit) continue;
    // Spread over a tenth of the slip, so the answer does not hang on which slice the anchor happens to meet.
    const half = (xb - xa) / 20, from = Math.max(xa, hit.x - half), to = Math.min(xb, hit.x + half), T = a.T * hit.share / (to - from);
    for (const i of out) {
      const mid = s * i.x, wide = Math.min(mid + i.b / 2, to) - Math.max(mid - i.b / 2, from);
      if (wide <= 0) continue;
      const fx = s * T * wide * hit.ux, fy = T * wide * hit.uy;
      i.fx += fx; i.fy += fy; i.m += (s * hit.x - i.x) * fy - (hit.y - i.y) * fx;
    }
  }
  return out;
}

/** Driving moment about the centre of a circle, divided by its radius. */
const drive = (s, c) => { const cx = c.yb >= c.ya ? c.cx : -c.cx; return -s.reduce((t, i) => t + (i.x - cx) * i.fy - (i.y - c.cy) * i.fx + i.m, 0) / c.R; };

/** A slip is only believable when its base pushes on the soil. Allows a little pull, as near the top in clay. */
const PULL = 0.1;
/** Searches stop a little short of that limit, so checking the winner with finer slices cannot tip it over. */
const SEARCH_PULL = 0.09;
function pushes(s, limit, normal) {
  let push = 0, pull = 0;
  for (const i of s) { const N = normal(i) - (i.tan ? i.u * i.dl : 0); if (N > 0) push += N; else pull -= N; }
  return pull <= limit * push;
}

export function bishop(s, c, limit = PULL) {
  const D = drive(s, c);
  if (!(D > 0)) return null;
  let F = 1.5;
  for (let k = 0; k < 200; k++) {
    let resist = 0;
    for (const i of s) {
      const m = Math.cos(i.a) + Math.sin(i.a) * i.tan / F;
      if (m < 0.2) return null; // the method breaks down here
      resist += (i.c * i.b + (-i.fy - i.u * i.b) * i.tan) / m;
    }
    const next = resist / D, change = Math.abs(next - F);
    F = next;
    if (!(F > 0)) return null;
    if (change < 1e-10) break;
  }
  return pushes(s, limit, (i) => { const sin = Math.sin(i.a); return (-i.fy - (i.c - i.u * i.tan) * i.dl * sin / F) / (Math.cos(i.a) + sin * i.tan / F); }) ? F : null;
}

export function fellenius(s, c) {
  const D = drive(s, c);
  if (!(D > 0)) return null;
  return s.reduce((t, i) => t + i.c * i.dl + Math.max(0, i.fx * Math.sin(i.a) - i.fy * Math.cos(i.a) - i.u * i.dl) * i.tan, 0) / D;
}

/**
 * Spencer's method for any shape: the forces between slices, apart from water pressure, share one angle, chosen so that
 * forces and moments both balance. Returns { F, theta } or null. `near` is a likely angle, which makes searches faster.
 */
export function spencer(s, near, limit = PULL) {
  // Nothing here depends on F or on the angle, so it is worked out once.
  const parts = s.map((i) => {
    const sin = Math.sin(i.a), cos = Math.cos(i.a), fx = i.fx + i.sx;
    return { sin, cos, tan: i.tan, x: i.x - s[0].x, y: i.y - s[0].y, m: i.m + i.sm, hold: i.c * i.dl + (fx * sin - i.fy * cos - i.u * i.dl) * i.tan, pull: fx * cos + i.fy * sin };
  });
  let start = 1.5;
  const at = (theta) => {
    const S = Math.sin(theta), C = Math.cos(theta);
    let F = start;
    for (let k = 0; k < 60; k++) {
      let top = 0, low = 0, sum = 0, slope = 0;
      for (const i of parts) {
        const A = i.cos * C + i.sin * S, B = (i.sin * C - i.cos * S) * i.tan, d = A * F + B;
        top += i.hold / d; low -= i.pull / d;
        sum += (i.hold + i.pull * F) / d;
        slope += (i.pull * B - i.hold * A) / (d * d);
      }
      // Two plain steps to get close, then Newton's method.
      const next = k < 2 ? top / low : F - sum / slope, change = Math.abs(next - F);
      if (!(next > 0.01 && next < 1000)) return null;
      F = next;
      if (k < 2 || change > 1e-10 * F) continue;
      let turn = 0, scale = 0;
      for (const i of parts) {
        const d = i.cos * C + i.sin * S + (i.sin * C - i.cos * S) * i.tan / F;
        if (d < 0.2) return null;
        const Q = -(i.hold / F + i.pull) / d;
        turn += Q * (i.x * S - i.y * C) - i.m;
        // Not the size of the sum itself, which is nothing at all for a straight slip in balance.
        scale += Math.abs(Q) * (Math.abs(i.x * S) + Math.abs(i.y * C)) + Math.abs(i.m);
      }
      start = F;
      return { F, theta, sum: Math.abs(turn) < 1e-8 * scale ? 0 : turn, scale };
    }
    return null;
  };
  const between = (a, b) => {
    if (!a.sum) return a;
    if (!b.sum) return b;
    let mid = null;
    for (let k = 0; k < 60; k++) { // false position with the Illinois step
      const t = (a.theta * b.sum - b.theta * a.sum) / (b.sum - a.sum);
      const next = at(t);
      if (!next) return null;
      if (mid && Math.abs(next.F - mid.F) < 1e-8 && Math.abs(next.theta - mid.theta) < 1e-7) return next;
      mid = next;
      if (next.sum === 0) return next;
      if (next.sum * b.sum < 0) a = b; else a = { ...a, sum: a.sum / 2 };
      b = next;
    }
    return mid;
  };
  const scan = (from, step, end) => {
    let last = at(from);
    for (let t = from + step; step > 0 ? t <= end : t >= end; t += step) {
      const now = at(t);
      if (last && now && last.sum * now.sum <= 0) return between(last, now);
      last = now;
    }
    return null;
  };
  // A real balance: moments cancel, and the base pushes on the soil instead of pulling it.
  const sound = (r) => {
    if (!r || Math.abs(r.sum) > 1e-5 * r.scale) return null;
    return pushes(s, limit, (i) => {
      const sin = Math.sin(i.a), cos = Math.cos(i.a), t = Math.sin(i.a - r.theta), fx = i.fx + i.sx, known = fx * sin - i.fy * cos;
      return known - ((i.c * i.dl + (known - i.u * i.dl) * i.tan) / r.F + fx * cos + i.fy * sin) / (Math.cos(i.a - r.theta) + t * i.tan / r.F) * t;
    }) ? r : null;
  };
  if (near !== undefined) {
    const lo = at(near - 0.06), hi = at(near + 0.06), r = lo && hi && lo.sum * hi.sum <= 0 && sound(between(lo, hi));
    if (r) return r;
  }
  return sound(scan(0, 0.07, 1.05)) ?? sound(scan(0, -0.07, -0.6));
}

// ---- Searches ------------------------------------------------------------------
/** Walk downhill from p, trying each move at a shrinking size. */
function descend(at, f, p, moves, limit) {
  let size = 1, tried = 0;
  for (let k = 0; k < limit && size > 5e-4; k++) {
    let better = false;
    for (const move of moves) {
      for (const sign of [1, -1]) {
        const q = move(p, sign * size), v = at(q);
        tried++;
        if (v < f) { f = v; p = q; better = true; }
      }
    }
    if (!better) size /= 2;
  }
  return { f, p, tried };
}

/** Steep rises between two corners of the ground as [x at the bottom, x at the top, height], the highest first. */
function faces(ground) {
  const list = [], ys = ground.map((p) => p[1]), high = Math.max(...ys) - Math.min(...ys);
  for (let i = 0; i < ground.length; i++) {
    for (let j = i + 1; j < ground.length; j++) {
      const [a, b] = [ground[i], ground[j]], h = Math.abs(b[1] - a[1]);
      if (h > high / 20 && b[0] - a[0] < 3 * h) list.push(b[1] > a[1] ? [a[0], b[0], h] : [b[0], a[0], h]);
    }
  }
  return list.sort((p, q) => q[2] - p[2]).slice(0, 60);
}

/** The circle with the lowest Bishop factor of safety. */
function searchCircles(section) {
  const from = section.ground[0][0], to = section.ground.at(-1)[0], width = to - from;
  const at = ([xa, xb, sag]) => {
    if (xa < from || xb > to || xb - xa < width / 200 || sag < 0.01 || sag > 0.5) return Infinity;
    const c = circle(section, xa, xb, sag);
    if (c.cy < Math.max(c.ya, c.yb)) return Infinity;
    if ((c.cx > xa && c.cx < xb ? c.cy - c.R : Math.min(c.ya, c.yb)) < (section.floor ?? -Infinity) - 1e-9) return Infinity;
    const s = slice(section, roundBase(c), 30);
    return (s && bishop(s, c, SEARCH_PULL)) ?? Infinity;
  };
  const xs = [...new Set([...section.ground.map((p) => p[0]), ...Array.from({ length: 31 }, (_, i) => from + width * i / 30)])].sort((a, b) => a - b);
  const found = [];
  let tried = 0;
  const start = (x0, x1) => {
    if (Math.abs(heightAt(section.ground, x0) - heightAt(section.ground, x1)) < 1e-6) return;
    for (const sag of [0.03, 0.07, 0.12, 0.18, 0.25, 0.33, 0.42]) {
      const p = [x0, x1, sag], f = at(p);
      tried++;
      if (Number.isFinite(f)) found.push([f, p]);
    }
  };
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) start(xs[i], xs[j]);
  // Those are spaced by the width of the drawing. A short steep face needs starts spaced by its own height.
  for (const [low, top, h] of faces(section.ground)) {
    const dir = Math.sign(top - low);
    for (const p of [0, 0.3, 0.8]) for (const q of [0.15, 0.3, 0.45, 0.6, 0.8, 1.1]) start(...[low - dir * p * h, top + dir * q * h].sort((a, b) => a - b));
  }
  if (!found.length) return { tried };
  found.sort((a, b) => a[0] - b[0]);
  // Improve several starts that are not neighbours, so one local dip does not hide a lower one.
  const starts = [];
  for (const s of found) {
    if (starts.every(([, q]) => Math.abs(q[0] - s[1][0]) + Math.abs(q[1] - s[1][1]) > width / 12 || Math.abs(q[2] - s[1][2]) > 0.1)) starts.push(s);
    if (starts.length === 8) break;
  }
  const moves = [width / 40, width / 40, 0.04].map((step, i) => (p, k) => p.map((v, j) => (j === i ? v + step * k : v)));
  const ends = starts.map(([f, p]) => { const r = descend(at, f, p, moves, 120); tried += r.tried; return r; }).sort((a, b) => a.f - b.f);
  return { circles: ends.map((e) => circle(section, ...e.p)), tried };
}

/** The slip of any shape with the lowest Spencer factor of safety, starting from the worst circles and from every layer line. */
function searchShapes(section, rounds = []) {
  const { ground, floor = -Infinity } = section, from = ground[0][0], to = ground.at(-1)[0], width = to - from;
  const ys = ground.map((p) => p[1]), high = Math.max(...ys) - Math.min(...ys);
  let near;
  const possible = (pts) => {
    if (pts[0][0] < from || pts.at(-1)[0] > to || pts.at(-1)[0] - pts[0][0] < width / 200) return false;
    const up = pts.at(-1)[1] >= pts[0][1] ? 1 : -1;
    if (Math.abs(pts.at(-1)[1] - pts[0][1]) < high / 100) return false;
    let last = -Infinity;
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i][0] - pts[i - 1][0];
      if (dx < width / 2000) return false;
      const a = Math.atan2(pts[i][1] - pts[i - 1][1], dx);
      // Steepest where it breaks out at the top and at the toe, and never bending back on itself.
      if (up * a > 1.25 || up * a < -0.8 || a < last - 0.09) return false;
      last = Math.max(last, a);
      if (i < pts.length - 1 && (pts[i][1] < floor || pts[i][1] > heightAt(ground, pts[i][0]) - 1e-3)) return false;
    }
    return true;
  };
  const at = (pts) => {
    if (!possible(pts)) return Infinity;
    const s = slice(section, lineBase(pts), 30), r = s && spencer(s, near, SEARCH_PULL);
    if (!r) return Infinity;
    near = r.theta;
    return r.F;
  };
  const starts = [];
  let tried = 0;
  for (const round of rounds.filter((c, i) => rounds.findIndex((o) => Math.abs(o.xa - c.xa) + Math.abs(o.xb - c.xb) < width / 50) === i).slice(0, 3)) {
    const b = roundBase(round), n = 8, pts = Array.from({ length: n + 1 }, (_, i) => round.xa + (round.xb - round.xa) * i / n).map((x) => [x, b.y(x)]);
    starts.push([at(pts), pts]);
  }
  // Blocks that run along a layer line, just under and just over it, and break out at each end.
  const tops = section.layers.map((l) => l.points);
  const guides = tops.flatMap((pts, i) => [-1, 1].map((side) => ({ corners: pts.map((p) => p[0]), y: (x) => {
    const y = heightAt(pts, x), gap = Math.min(...[ground, ...tops].map((o) => side * (heightAt(o, x) - y)).filter((d) => d > 1e-6), Infinity);
    return y + side * Math.min(0.05, gap / 2);
  } })));
  for (const b of section.blocks ?? []) guides.push({ corners: [], y: () => b.y1 - 0.02 });
  if (Number.isFinite(floor)) guides.push({ corners: [], y: () => floor + 0.01 });
  /** Run from a point on the guide up to the ground at a slope. */
  const out = (x, y, dir, slope) => {
    let lo = 0, hi = width;
    const over = (d) => y + slope * d - heightAt(ground, x + dir * d);
    if (over(0) > 0) return null;
    for (let k = 0; k < 30; k++) { const d = (lo + hi) / 2; if (over(d) > 0) hi = d; else lo = d; }
    const X = x + dir * hi;
    return X < from || X > to ? null : [X, heightAt(ground, X)];
  };
  for (const g of guides) {
    const list = [];
    for (let i = 0; i < 20; i++) {
      for (let j = i + 1; j <= 20; j++) {
        const x0 = from + width * i / 20, x1 = from + width * j / 20;
        const mid = [x0, ...g.corners.filter((x) => x > x0 + width / 500 && x < x1 - width / 500), x1].map((x) => [x, g.y(x)]);
        const up = heightAt(ground, x1) >= heightAt(ground, x0);
        for (const [toe, back] of [[0.4, 1], [0.7, 1], [0.4, 1.7], [0.7, 1.7]]) {
          const a = out(...mid[0], -1, up ? toe : back), b = out(...mid.at(-1), 1, up ? back : toe);
          if (!a || !b) continue;
          const pts = [a, ...mid, b], f = at(pts);
          tried++;
          if (Number.isFinite(f)) list.push([f, pts]);
        }
      }
    }
    list.sort((p, q) => p[0] - q[0]);
    const next = list.find(([, q]) => Math.abs(q[0][0] - list[0][1][0][0]) + Math.abs(q.at(-1)[0] - list[0][1].at(-1)[0]) > width / 8);
    starts.push(...[list[0], next].filter(Boolean));
  }
  starts.sort((p, q) => p[0] - q[0]);
  const refine = (f, pts) => {
    const n = pts.length - 1, moves = [];
    for (const e of [0, n]) moves.push((p, k) => p.map((v, i) => { if (i !== e) return v; const x = v[0] + k * width / 40; return [x, heightAt(ground, x)]; }));
    // Move an end and its neighbour together, which keeps the slope of the last side.
    for (const [e, o] of [[0, 1], [n, n - 1]]) if (n > 2) moves.push((p, k) => p.map((v, i) => { if (i !== e && i !== o) return v; const x = v[0] + k * width / 40; return i === e ? [x, heightAt(ground, x)] : [x, v[1]]; }));
    for (let i = 1; i < n; i++) {
      moves.push((p, k) => p.map((v, j) => (j === i ? [v[0], v[1] + k * high / 10] : v)));
      // Slide along the line through its neighbours, so a point can stay inside a thin layer.
      for (const o of [-1, 1]) moves.push((p, k) => p.map((v, j) => { if (j !== i) return v; const w = p[i + o], d = Math.hypot(w[0] - v[0], w[1] - v[1]) || 1, t = k * width / 40; return [v[0] + (w[0] - v[0]) / d * t, v[1] + (w[1] - v[1]) / d * t]; }));
    }
    const r = descend(at, f, pts, moves, 80);
    tried += r.tried;
    return r;
  };
  let best = null;
  for (const [f, first] of starts.filter(([v]) => Number.isFinite(v)).slice(0, 6)) {
    let { p } = refine(f, first);
    // Split the longest sides once and settle again, for a smoother shape.
    const pts = p.flatMap((v, i, all) => { const q = all[i + 1]; return q && q[0] - v[0] > (all.at(-1)[0] - all[0][0]) / 7 ? [v, [(v[0] + q[0]) / 2, (v[1] + q[1]) / 2]] : [v]; });
    const v = at(pts);
    if (Number.isFinite(v)) ({ p } = refine(v, pts));
    // Judged again with finer slices, so rough slicing cannot pick the winner.
    const s = slice(section, lineBase(p), 120), r = s && spencer(s);
    if (r && (!best || r.F < best.spencer)) best = { pts: p, spencer: r.F };
  }
  return { shape: best, tried };
}

/** Find the most dangerous slips. */
export function analyse(section) {
  const round = searchCircles(section), free = searchShapes(section, round.circles), out = { tried: round.tried + free.tried, circle: null, shape: free.shape };
  for (const c of round.circles ?? []) {
    const s = slice(section, roundBase(c), 120), F = s && bishop(s, c);
    if (F && (!out.circle || F < out.circle.bishop)) out.circle = { ...c, bishop: F, fellenius: fellenius(s, c), spencer: spencer(s)?.F ?? null };
  }
  if (!out.circle && !out.shape) return null;
  out.governs = out.shape && (!out.circle || out.shape.spencer < out.circle.bishop) ? 'shape' : 'circle';
  out.lowest = out.governs === 'shape' ? out.shape.spencer : out.circle.bishop;
  // Kept for the drawing: where the crack ends each slip.
  if (out.circle) out.circle.crack = crackAt(section, roundBase(out.circle));
  if (out.shape) out.shape.crack = crackAt(section, lineBase(out.shape.pts));
  if (section.seepage) out.seepage = section.seepage;
  return out;
}

export const internals = { circle, slice, roundBase, lineBase };
