'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { byId } = require('../lib/calculators');
const { calculate } = require('../lib/engine');

const near = (a, b, off, name) => assert.ok(Math.abs(a - b) <= off * Math.abs(b), `${name}: ${a} against ${b}`);
const soil = (c, phi, g = 20, E = 1e5) => ({ g, gsat: g, c, phi, E });
const section = (ground, s, more = {}) => ({ ground, layers: [], soil: 0, soils: [s], water: null, loads: [], anchors: [], blocks: [], kh: 0, gw: 9.81, minDepth: 0.5, ...more });
const load = () => import('../public/js/section/fem.mjs');

test('finite elements: a wide load squeezes the ground by q H / M', async () => {
  const { loadMovement } = await load();
  const r = loadMovement(section([[0, 0], [60, 0]], soil(1e4, 0, 20, 10000), { loads: [{ x1: 0, x2: 60, q: 100 }] }), -10);
  near(-r.tops[10][3], 100 * 10 / (10000 * 0.7 / (1.3 * 0.4)), 1e-6, 'settlement');
});

test('finite elements: a strip on clay fails near (2 + pi) c', async () => {
  const { loadMovement } = await load();
  const at = (q) => loadMovement(section([[-15, 0], [15, 0]], soil(100, 0, 0.001), { loads: [{ x1: -2, x2: 2, q }] }), -8);
  assert.ok(at(490).moved);
  assert.equal(at(550).fails, 'after');
});

test('finite elements: weakened slopes agree with slip circles', async () => {
  const { weaken, unsuited } = await load(), { analyse } = await import('../public/js/section/engine.mjs');
  const ground = [[0, 10], [20, 10], [40, 0], [60, 0]];
  for (const [name, s] of [['friction', section(ground, soil(10, 20))], ['earthquake', section(ground, soil(10, 20), { kh: 0.15 })], ['anchor', section(ground, soil(10, 20), { anchors: [{ x: 30, x2: 14, y2: -1, T: 150, bond: 6 }] })], ['water', section(ground, soil(10, 30), { water: [[0, 6], [20, 6], [40, 0], [60, 0]] })]]) {
    near(weaken(s, -5).F, analyse({ ...s, floor: -5 }).circle.bishop, 0.06, name);
  }
  near(weaken(section(ground, soil(50, 0)), -10).F, 1.45, 0.05, 'clay'); // Taylor: about 1.45 to 1.47
  assert.match(unsuited(section([[0, 5], [10, 5], [11, 0], [20, 0]], soil(10, 20)))[0], /70/);
  assert.deepEqual(unsuited(section([[0, 5], [10, 5], [10.01, 0], [20, 0]], soil(10, 20))), []);
});

test('footing check: Eurocode 7, IS 6403 and AASHTO recalculated', () => {
  const calc = byId.get('footing-code');
  const run = (more) => Object.fromEntries(calculate(calc, { ...Object.fromEntries(calc.fields.map((f) => [f.id, f.def])), ...more }, { decimals: 6 }).results.map((r) => [r.label, Number(r.value)]));
  const B = 2, L = 2.5, A = B * L, k = B / L, q = 1.2 * 18, below = 20 - 9.81 + 18 * 0 + Math.min(1, (4 - 1.2) / B) * (18 - (20 - 9.81)), t = Math.tan(28 * Math.PI / 180);
  const Nq = (x) => Math.exp(Math.PI * x) * Math.tan(Math.PI / 4 + Math.atan(x) / 2) ** 2;
  const annexD = (tan, c) => { const n = Nq(tan), sin = Math.sin(Math.atan(tan)), sq = 1 + k * sin; return c * (n - 1) / tan * (sq * n - 1) / (n - 1) + q * n * sq + 0.5 * below * B * 2 * (n - 1) * tan * (1 - 0.3 * k); };
  const one = run({ code: 'ec7-1' });
  near(one['Combination 1, design resistance'], annexD(t, 5) * A, 1e-6, 'DA1-1');
  near(one['Combination 2, design resistance'], annexD(t / 1.25, 4) * A, 1e-6, 'DA1-2');
  near(one['Combination 2, design load'], 600 + 1.3 * 250, 1e-9, 'load');
  near(run({ code: 'ec7-2' })['Design resistance'], annexD(t, 5) * A / 1.4, 1e-6, 'DA2');
  near(run({ code: 'ec7-2', phi: '0', c: '80' })['Design resistance'], ((Math.PI + 2) * 80 * (1 + 0.2 * k) + q) * A / 1.4, 1e-6, 'undrained');
  const n = Nq(t), root = Math.tan(Math.PI / 4 + 14 * Math.PI / 180), Ng = 2 * (n + 1) * t;
  const net = 5 * (n - 1) / t * (1 + 0.2 * k) * (1 + 0.2 * 0.6 * root) + (q * (n - 1) * (1 + 0.2 * k) + 0.5 * below * B * Ng * (1 - 0.4 * k)) * (1 + 0.1 * 0.6 * root);
  near(run({ code: 'is' })['Safe load'], (net / 3 + q) * A, 1e-6, 'IS');
  const lrfd = 5 * (n - 1) / t * (1 + k * n / ((n - 1) / t)) + q * n * (1 + k * t) + 0.5 * (20 - 9.81 + 2.8 / 3 * (18 - (20 - 9.81))) * B * Ng * (1 - 0.4 * k); // water counts to 1.5 B
  near(run({ code: 'aashto' })['Design resistance'], 0.45 * lrfd * A, 1e-6, 'AASHTO');
});

test('finite elements: digging and filling over a wide area', async () => {
  const { movement } = await load(), flat = (y) => section([[0, y], [60, y]], soil(1e4, 0, 20, 20000)), M = 20000 * 0.7 / (1.3 * 0.4);
  near(movement(flat(0), flat(-2), -10).tops[9][3], 20 * 2 * 8 / M, 1e-6, 'heave');
  near(-movement(flat(0), flat(2), -10).tops[9][3], 20 * 2 * 10 / M, 1e-6, 'settlement');
});

test('an upright cut in clay, dry and under water, by both methods', async () => {
  const { weaken } = await load(), { analyse } = await import('../public/js/section/engine.mjs');
  const cut = (w) => section([[0, 5], [20, 5], [20.01, 0], [40, 0]], soil(50, 0), { water: w && [[0, w], [40, w]] });
  const slip = (w) => analyse({ ...cut(w), floor: -5 }).circle.bishop, dry = slip(null);
  near(weaken(cut(null), -5).F, dry, 0.05, 'dry');
  // Still water takes away its own weight, whatever its depth.
  for (const w of [5, 8]) near(slip(w), dry * 20 / (20 - 9.81), 0.04, `slip circle, water at ${w}`);
  near(weaken(cut(8), -5).F, dry * 20 / (20 - 9.81), 0.05, 'elements under water');
});

test('finite elements: a wall and a footing move, and a weak one fails', async () => {
  const { movement } = await load(), { blank, addWall, withBuilt } = await import('../public/js/section/model.mjs');
  const m = blank();
  m.ground = [[0, 0], [40, 0]];
  Object.assign(m.soils[0], { g: 19, gsat: 20, c: 5, phi: 30, E: 3e4 });
  addWall(m, [15, 0], [15, 5]);
  Object.assign(m.soils[1], { g: 18, gsat: 20, c: 1, phi: 32, E: 2e4 });
  const w = withBuilt(m), push = (q) => movement(w, { ...w, loads: [{ x1: 18, x2: 25, q }] }, -6);
  assert.ok(push(20).most > 1e-3 && push(20).most < 0.1);
  assert.equal(push(2000).fails, 'after');
  const base = section([[0, 0], [30, 0]], soil(5, 30, 20, 2e4), { blocks: [{ x1: 14, x2: 16, y1: -1, y2: -0.5 }] });
  const r = movement(base, { ...base, loads: [{ x1: 14, x2: 16, q: 100 }] }, -8), under = r.tops.filter((p) => p[0] >= 14 && p[0] <= 16);
  near(Math.min(...under.map((p) => p[3])), Math.max(...under.map((p) => p[3])), 0.25, 'the footing settles evenly');
});

const fields = (id) => { const c = byId.get(id); return (more, decimals = 6) => { const o = calculate(c, { ...Object.fromEntries(c.fields.map((f) => [f.id, f.def])), ...more }, { decimals }); return Object.fromEntries([...o.results, ...o.working].map((r) => [r.label, Number(r.value)])); }; };
const tanOf = (deg) => Math.tan(deg * Math.PI / 180);

test('wall check: sliding, overturning and bearing recalculated', () => {
  const run = fields('wall-code'), H = 5, B = 3.9, toe = 0.8, ts = 0.4, tb = 0.5, heel = B - toe - ts, stem = ts * 4.5 * 24, slab = B * tb * 24, soilW = heel * 4.5 * 18;
  const ka = (t) => Math.tan(Math.PI / 4 - Math.atan(t) / 2) ** 2;
  const side = (m, p, q) => { const k = ka(tanOf(32) / m); return { P: k * (18 * 12.5 * p + 10 * 5 * q), M: k * (18 * 12.5 * p * 5 / 3 + 10 * 5 * q * 2.5) }; };
  const W = stem + slab + soilW, Mr = stem * (toe + ts / 2) + slab * B / 2 + soilW * (B - heel / 2);
  const da2 = run({ code: 'ec7-2' });
  near(da2['Sliding, share of resistance used'], 100 * side(1, 1.35, 1.5).P / (W * tanOf(26) / 1.1), 1e-6, 'sliding');
  near(da2['Overturning, share of resistance used'], 100 * side(1.25, 1.1, 1.5).M / (0.9 * Mr), 1e-6, 'overturning');
  near(run({ code: 'is' })['Sliding, share of resistance used'], 100 * 1.4 * side(1, 1, 1).P / (0.9 * W * tanOf(26)), 1e-6, 'IS sliding');
  // Bearing by Annex D for a long base without cohesion, worst of four load cases.
  const t = tanOf(34), Nq = Math.exp(Math.PI * t) * Math.tan(Math.PI / 4 + Math.atan(t) / 2) ** 2, s = side(1, 1.35, 1.5);
  const bear = Math.max(...[1, 1.35].flatMap((f) => [0, 1].map((on) => { const x = on * 1.5 * 10 * heel, V = f * W + x, b = 2 * (f * Mr + x * (B - heel / 2) - s.M) / V, wide = B - Math.abs(B - b), i = 1 - s.P / V; return V / wide * 1.4 / (0.8 * 19 * Nq * i ** 2 + 0.5 * 19 * wide * 2 * (Nq - 1) * t * i ** 3); })));
  near(da2['Bearing, share of resistance used'], 100 * bear, 1e-6, 'bearing');
  const lrfd = side(1, 1.5, 1.75), V = 0.9 * (stem + slab) + soilW;
  near(run({ code: 'aashto' })['Sliding, share of resistance used'], 100 * lrfd.P / (V * tanOf(26)), 1e-6, 'AASHTO sliding');
});

test('slope and pile checks agree with the plain calculators', () => {
  const slope = fields('slope-code'), circle = fields('slip-circle'), own = { c: String(10 / 1.25), phi: String(Math.atan(tanOf(22) / 1.25) * 180 / Math.PI) };
  near(slope({ code: 'ec7-3' })['Factor of safety found'], circle(own)['Lowest factor of safety'], 1e-6, 'DA3');
  near(slope({ code: 'is' })['Share of resistance used'], 150 / circle({})['Lowest factor of safety'], 1e-6, 'IS');
  const pile = fields('pile-code'), one = fields('pile-capacity')({}, 8), shaft = one['Shaft resistance'], base = one['Base resistance'];
  near(pile({ code: 'ec7-1' })['Combination 2, design resistance'], (shaft / 1.3 + base / 1.6) / 1.4, 1e-6, 'DA1-2');
  near(pile({ code: 'ec7-2', made: 'driven' })['Design resistance'], (shaft + base) / 1.1 / 1.4, 1e-6, 'DA2');
  near(pile({ code: 'is' })['Safe load'], (shaft + base) / 2.5, 1e-6, 'IS');
  near(pile({ code: 'aashto' })['Design resistance'], 0.45 * one['Shaft, layer 1 (clay)'] + 0.55 * one['Shaft, layer 2 (sand)'] + 0.5 * base, 1e-6, 'AASHTO');
});

test('finite elements: soil that cannot be pulled, and slip along concrete', async () => {
  const { weaken } = await load();
  // Drucker (1953): an upright cut in soil without tension stands to 2 c / g.
  near(weaken(section([[0, 5], [20, 5], [20.01, 0], [40, 0]], soil(50, 0), { tear: true }), -5).F, 1, 0.05, 'cracked cut');
  // A slab pushed sideways holds on with grip (W tan phi + c B).
  const slab = (grip, kh, c) => weaken(section([[0, 0], [12, 0], [12.01, 1], [16, 1], [16.01, 0], [28, 0]], soil(c, 30), { grip, kh, blocks: [{ x1: 12, x2: 16, y1: 0, y2: 1 }] }), -6).F;
  near(slab(0.67, 0.3, 10), 0.67 * (tanOf(30) + 10 / 24) / 0.3, 0.1, 'grip of 0.67');
  near(slab(0.5, 0.2, 0.01), 0.5 * tanOf(30) / 0.2, 0.1, 'sand');
});

test('finite elements over time: Terzaghi, the drained end, and failure before draining', async () => {
  const { movement } = await load(), { drain } = await import('../public/js/section/drain.mjs'), { read } = await import('../public/js/section/settle.mjs');
  const wet = (width, s, more = {}) => section([[0, 0], [width, 0]], { ...s, k: 1e-9 }, { water: [[0, 0], [width, 0]], ...more }), M = 5000 * 0.7 / (1.3 * 0.4), cv = 1e-9 * M / 9.81;
  const a = wet(60, soil(1e4, 0, 20, 5000)), wide = { ...a, loads: [{ x1: 0, x2: 60, q: 50 }] }, total = 50 * 10 / M;
  for (const [open, path] of [[false, 10], [true, 5]]) {
    const r = drain(a, wide, -10, open), t = read(r.curve, total);
    near(r.curve.at(-1)[1], total, 0.01, 'end');
    near(t.when(0.5), 0.197 * path ** 2 / cv, 0.04, 'half');
    near(t.when(0.9), 0.848 * path ** 2 / cv, 0.04, '90%');
    assert.ok(r.curve[0][1] < 0.08 * total, 'nothing moves before water does');
  }
  const strip = { ...a, loads: [{ x1: 26, x2: 34, q: 50 }] };
  near(drain(a, strip, -12).most, movement(a, strip, -12).most, 0.01, 'drained end of a strip load');
  // Quick loading of clay: (2 + pi) c = 257 kPa.
  const clay = wet(40, soil(50, 0, 20, 5000)), on = (q) => drain(clay, { ...clay, loads: [{ x1: 18, x2: 22, q }] }, -8);
  assert.ok(on(230).curve);
  assert.equal(on(300).fails, 'soon');
  assert.equal(drain(section([[0, 0], [40, 0]], soil(50, 0)), section([[0, 0], [40, 0]], soil(50, 0)), -8).fails, 'dry');
});
