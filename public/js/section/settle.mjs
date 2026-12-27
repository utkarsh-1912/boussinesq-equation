// Settlement of the ground between two drawings of one section.
// Load spreads through the ground as in an elastic half-space (Boussinesq). Each soil then shortens in the vertical
// direction only: clay by its compression indices, other soils by one stiffness.
import { heightAt, bandsAt } from './engine.mjs';

/** Weight of everything over level y at x, in kPa, with the water at `level`. */
function over(section, x, y, level) {
  const { gw = 9.81, gc = 24, blocks = [], soils } = section;
  let w = Math.max(0, level - Math.max(y, heightAt(section.ground, x))) * gw;
  for (const b of bandsAt(section, x)) {
    const top = b.top, low = Math.max(b.bottom, y);
    if (top <= low) break;
    const wet = Math.min(top, Math.max(low, level)), s = soils[b.soil];
    w += s.g * (top - wet) + s.gsat * (wet - low);
    for (const q of blocks) {
      if (x <= q.x1 || x >= q.x2) continue;
      const hi = Math.min(top, q.y2), lo = Math.max(low, q.y1), mid = Math.min(hi, Math.max(lo, level));
      if (hi > lo) w += (gc - s.g) * (hi - mid) + (gc - s.gsat) * (mid - lo);
    }
  }
  return w;
}
const levelAt = (section, x) => (section.water ? heightAt(section.water, x) : -Infinity);

/** Stress at depth z under a strip with pressure q between a and b, both measured across from the point. */
const strip = (q, a, b, z) => { const f = (t) => Math.atan(t / z) + t * z / (t * t + z * z); return q / Math.PI * (f(b) - f(a)); };

export function settlement(before, after, floor, count = 81) {
  const { ground } = before, from = ground[0][0], to = ground.at(-1)[0], width = to - from, old = (x) => Math.min(heightAt(ground, x), heightAt(after.ground, x));
  // Change of pressure on the ground both drawings share, in narrow strips that also end at every load and corner.
  const cuts = [...new Set([...Array.from({ length: 121 }, (_, i) => from + width * i / 120), ...[ground, after.ground, before.water, after.water].filter(Boolean).flat().map((p) => p[0]), ...[...before.loads, ...after.loads].flatMap((l) => [l.x1, l.x2])])].filter((x) => x >= from && x <= to).sort((a, b) => a - b);
  const strips = [];
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1], b = cuts[i], x = (a + b) / 2;
    if (b - a < 1e-9) continue;
    const y = old(x), pressure = (s) => over(s, x, y, levelAt(s, x)) + s.loads.reduce((t, l) => t + (x > l.x1 && x < l.x2 ? l.q : 0), 0);
    strips.push({ a, b, y, q: pressure(after) - pressure(before) });
  }
  // The ground is taken to carry on level past both ends of the drawing.
  strips[0].a -= 20 * width; strips.at(-1).b += 20 * width;
  /** Slices of the ground at x, from the top down: height, change of stress, shortening, and what drainage needs. */
  const column = (x, least) => {
    const at = Math.min(to - width * 1e-7, Math.max(from + width * 1e-7, x)), top = old(at), u0 = levelAt(before, at), u1 = levelAt(after, at);
    const base = over(before, at, top, u0), shared = { ...before, blocks: [] }, out = [];
    for (const b of bandsAt(before, at)) {
      const hi = Math.min(b.top, top), lo = Math.max(b.bottom, floor), s = before.soils[b.soil];
      if (hi - lo < 1e-9) continue;
      const n = Math.min(80, Math.max(least, Math.ceil((hi - lo) / (top - floor) * 60))), dz = (hi - lo) / n;
      for (let k = 0; k < n; k++) {
        const y = hi - (k + 0.5) * dz, slice = { dz, rise: 0, short: 0, soil: b.soil, wet: y < u1 };
        out.push(slice);
        if (s.law === 'none') continue;
        const inside = (level) => over(shared, at, y, level) - over(shared, at, top, level), press = (level) => Math.max(0, level - y) * (before.gw ?? 9.81);
        const s0 = Math.max(0.5, base + inside(u0) - press(u0));
        const s1 = Math.max(0.5, base + inside(u1) - press(u1) + strips.reduce((t, p) => t + (p.q && p.y > y ? strip(p.q, p.a - at, p.b - at, p.y - y) : 0), 0));
        slice.rise = s1 - s0;
        if (s.law === 'stiff') slice.short = dz * (s1 - s0) / s.M;
        else { const pc = s0 * s.ocr; slice.short = dz / (1 + s.e0) * (s1 <= pc ? s.Cr * Math.log10(s1 / s0) : s.Cr * Math.log10(pc / s0) + s.Cc * Math.log10(s1 / pc)); }
      }
    }
    return out;
  };
  const points = Array.from({ length: count }, (_, i) => { const x = from + width * i / (count - 1); return [x, column(x, 4).reduce((t, c) => t + c.short, 0)]; });
  const worst = points.reduce((a, p) => (Math.abs(p[1]) > Math.abs(a[1]) ? p : a));
  return { points, worst, column: column(worst[0], 24) };
}

export const DAY = 86400, YEAR = 365.25 * DAY;
/** Reads a list of [time, amount] that grows to `total`. */
export function read(curve, total) {
  /** When a share of the settlement has taken place, in seconds. */
  const when = (share) => { const i = curve.findIndex(([, s]) => s / total >= share); if (i < 1) return i ? null : 0; const [t0, a] = curve[i - 1], [t1, b] = curve[i]; return t0 + (t1 - t0) * (share * total - a) / (b - a); };
  const by = (t) => { const i = curve.findIndex(([at]) => at >= t); if (i < 0) return total; if (!i) return curve[0][1]; const [t0, a] = curve[i - 1], [t1, b] = curve[i]; return a + (b - a) * (t - t0) / (t1 - t0); };
  return { when, by };
}
/**
 * How the settlement of one column of slices grows while its water drains up, and down too if the base is open.
 * One-dimensional consolidation (Terzaghi) through any order of soils. Each keeps one stiffness, from its own change of
 * stress and shortening. All of the load comes on at once. Returns the soils with no permeability, or settlement by time.
 */
export function drainage(column, soils, open = false, gw = 9.81) {
  const dry = [...new Set(column.filter((c) => c.wet && !(soils[c.soil].k > 0)).map((c) => c.soil))];
  if (dry.length) return { dry };
  const n = column.length, total = column.reduce((t, c) => t + c.short, 0);
  if (!(Math.abs(total) > 1e-7)) return null;
  const k = column.map((c) => (c.wet ? soils[c.soil].k / gw : 0)), store = column.map((c) => (Math.abs(c.rise) > 1e-9 && c.short / c.rise > 0 ? c.short / c.rise : c.dz * 1e-7));
  // Flow between slice i - 1 and slice i for each kPa between them. Slices above the water are free of extra pressure.
  const pass = Array.from({ length: n + 1 }, (_, i) => {
    if (i === n) return open && k[n - 1] ? 2 * k[n - 1] / column[n - 1].dz : 0;
    if (!k[i]) return 0;
    return i && k[i - 1] ? 1 / (column[i - 1].dz / 2 / k[i - 1] + column[i].dz / 2 / k[i]) : 2 * k[i] / column[i].dz;
  });
  let u = column.map((c) => (c.wet ? c.rise : 0));
  const settled = () => column.reduce((t, c, i) => t + (Math.abs(c.rise) > 1e-9 ? c.short * (1 - u[i] / c.rise) : c.short), 0);
  const curve = [[0, settled()]], grow = 1.03;
  for (let t = 1, step = 1; t < 1e5 * YEAR && Math.abs(total - curve.at(-1)[1]) > 1e-3 * Math.abs(total); step = t * (grow - 1), t += step) {
    // One implicit step: a three-banded set of equations, solved from the top down and back.
    const a = [], d = [];
    for (let i = 0; i < n; i++) {
      const up = i && k[i - 1] ? pass[i] * step : 0, down = i < n - 1 && k[i] && k[i + 1] ? pass[i + 1] * step : 0, out = k[i] ? (pass[i] * step - up) + (i === n - 1 ? pass[n] * step : 0) : 0;
      const m = store[i] + up + down + out - (i ? up * a[i - 1] : 0);
      a.push(down / m); d.push((store[i] * u[i] + (i ? up * d[i - 1] : 0)) / m);
    }
    const next = [...d];
    for (let i = n - 2; i >= 0; i--) next[i] += a[i] * next[i + 1];
    u = next.map((v, i) => (column[i].wet ? v : 0));
    curve.push([t, settled()]);
  }
  return { total, curve, ...read(curve, total) };
}

const NEEDS = { clay: [['e0', 'void ratio'], ['Cc', 'compression index'], ['Cr', 'recompression index'], ['ocr', 'overconsolidation ratio']], stiff: [['M', 'stiffness']] };
/** What still has to be entered, as sentences. */
export function missing(before, after, floor) {
  if (!before.ground || !after.ground) return ['Draw the ground surface first.'];
  const out = [], compress = new Set(), weigh = new Set(), [from, to] = [before.ground[0][0], before.ground.at(-1)[0]];
  for (let i = 0; i <= 200; i++) {
    const x = from + (to - from) * i / 200;
    for (const b of bandsAt(before, x)) { if (b.top > floor) { compress.add(b.soil); weigh.add(b.soil); } }
    for (const b of bandsAt(after, x)) if (b.top > floor) weigh.add(b.soil);
  }
  for (const i of weigh) {
    const s = before.soils[i], need = [['g', 'unit weight above water'], ['gsat', 'unit weight below water']].filter(([k]) => s[k] === null).map(([, n]) => n);
    if (compress.has(i)) { if (!s.law) need.push('how it settles'); else need.push(...(NEEDS[s.law] ?? []).filter(([k]) => s[k] === null).map(([, n]) => n)); }
    if (need.length) out.push(`${s.name}: enter ${need.join(', ')}.`);
    else if (s.law === 'clay' && s.Cr > s.Cc) out.push(`${s.name}: the recompression index cannot be more than the compression index.`);
  }
  return out;
}
