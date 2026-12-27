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
  const points = Array.from({ length: count }, (_, i) => {
    const x = from + width * i / (count - 1), at = Math.min(to - width * 1e-7, Math.max(from + width * 1e-7, x)), top = old(at), u0 = levelAt(before, at), u1 = levelAt(after, at);
    const base = over(before, at, top, u0), shared = { ...before, blocks: [] };
    let sum = 0;
    for (const b of bandsAt(before, at)) {
      const hi = Math.min(b.top, top), lo = Math.max(b.bottom, floor), s = before.soils[b.soil];
      if (hi - lo < 1e-9 || s.law === 'none') continue;
      const n = Math.min(80, Math.max(4, Math.ceil((hi - lo) / (top - floor) * 60))), dz = (hi - lo) / n;
      for (let k = 0; k < n; k++) {
        const y = hi - (k + 0.5) * dz, inside = (level) => over(shared, at, y, level) - over(shared, at, top, level), press = (level) => Math.max(0, level - y) * (before.gw ?? 9.81);
        const s0 = Math.max(0.5, base + inside(u0) - press(u0));
        const s1 = Math.max(0.5, base + inside(u1) - press(u1) + strips.reduce((t, p) => t + (p.q && p.y > y ? strip(p.q, p.a - at, p.b - at, p.y - y) : 0), 0));
        if (s.law === 'stiff') sum += dz * (s1 - s0) / s.M;
        else { const pc = s0 * s.ocr; sum += dz / (1 + s.e0) * (s1 <= pc ? s.Cr * Math.log10(s1 / s0) : s.Cr * Math.log10(pc / s0) + s.Cc * Math.log10(s1 / pc)); }
      }
    }
    return [x, sum];
  });
  return { points, worst: points.reduce((a, p) => (Math.abs(p[1]) > Math.abs(a[1]) ? p : a)) };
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
