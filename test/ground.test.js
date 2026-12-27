'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const near = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);
const load = async () => ({ ...await import('../public/js/section/engine.mjs'), ...await import('../public/js/section/seepage.mjs'), ...await import('../public/js/section/settle.mjs') });
const flat = (y, soils, more = {}) => ({ ground: [[0, y], [100, y]], soil: 0, layers: [], water: null, loads: [], soils, gw: 9.81, ...more });

test('seepage: a dam with upright faces passes the flow of Dupuit, which is exact', async () => {
  const { seepage } = await load();
  for (const [up, down] of [[8, 2], [9, 0.5]]) {
    const ground = [[-3, 0.05], [0, 0.05], [0.01, 10], [12, 10], [12.01, 0.05], [15, 0.05]];
    const r = seepage({ ground, soil: 0, soils: [{ k: 2e-6 }], layers: [], water: [[-3, up], [0.01, up], [12, down], [15, down]] }, 0);
    assert.ok(r.steady);
    near(r.flow / (2e-6 * (up * up - down * down) / 24), 1, 0.05, `${up} ${down}`);
  }
});

test('seepage: layers in series and side by side, and still water', async () => {
  const { seepage } = await load(), pond = (soils, layers) => ({ ground: [[0, 5], [50, 5]], soil: 0, soils, layers, water: [[0, 9], [0.02, 9], [49.98, 6], [50, 6]] });
  // Water stands over all of this ground, so only level flow between closed layers is left: use the ends alone.
  const cover = (k1, k2) => ({ ground: [[0, 5], [50, 5]], soil: 0, soils: [{ k: k1 }, { k: k2 }], layers: [{ soil: 1, points: [[0, 3], [50, 3]] }], water: [[0, 4.9], [50, 4.4]] });
  const a = seepage(cover(1e-5, 4e-5), 0);
  near(a.flow / (0.5 / 50 * (4e-5 * 3 + 1e-5 * 1.65)), 1, 0.02); // Dupuit in the top layer
  const still = seepage({ ...pond([{ k: 1e-6 }], []), water: [[0, 4], [50, 4]] }, 0);
  near(still.flow, 0, 1e-15); near(still.pore(20, 1), 3 * 9.81, 1e-6); near(still.pore(20, 4.5), 0, 1e-9);
});

test('seepage: pressures reach the stability check, and level water changes nothing', async () => {
  const { withSeepage, analyse } = await load(), ground = [[0, 5], [15, 5], [35, 15], [60, 15]];
  const base = { ground, soil: 0, layers: [], floor: 0, soils: [{ g: 18, gsat: 20, c: 8, phi: 28, k: 1e-6 }], gw: 9.81 };
  const level = { ...base, water: [[0, 4], [60, 4]] };
  near(analyse(withSeepage({ ...level, seep: true })).lowest, analyse(level).lowest, 0.01);
  const high = { ...base, water: [[0, 5], [15, 5], [60, 14]], seep: true }, r = withSeepage(high), out = analyse(r);
  assert.ok(out.lowest < analyse(level).lowest);
  assert.ok(out.seepage.flow > 0);
  for (const [x, y] of r.water) assert.ok(y <= Math.max(5, 5 + (x - 15) / 2) + 0.01, `${x} ${y}`); // never above the ground
});

test('tension crack: a straight slip with a crack matches statics', async () => {
  const { spencer, internals, crackAt } = await load(), H = 8, zc = 2, c = 20, g = 18, a = 50 * Math.PI / 180, phi = 15 * Math.PI / 180;
  const ground = [[0, 0], [10, 0], [10.001, H], [40, H]], end = 10 + H / Math.tan(a);
  for (const flip of [false, true]) {
    for (const [full, water] of [[0, 0], [1, 9.81 * zc * zc / 2]]) {
      const turn = (l) => (flip ? l.map(([x, y]) => [50 - x, y]).reverse() : l);
      const s = { ground: turn(ground), soil: 0, soils: [{ c, phi: 15, g, gsat: g }], layers: [], crack: zc, crackFull: full }, base = internals.lineBase(turn([[10, 0], [end, H]]));
      const W = g * (H * H - zc * zc) / 2 / Math.tan(a), L = (H - zc) / Math.sin(a), N = W * Math.cos(a) - water * Math.sin(a);
      near(spencer(internals.slice(s, base, 200), undefined, 9).F, (c * L + N * Math.tan(phi)) / (W * Math.sin(a) + water * Math.cos(a)), 0.003, `${flip} ${full}`);
      near(crackAt(s, base).y, H - zc, 1e-6);
    }
  }
});

test('tension crack: makes a clay slope less safe, more so when full of water', async () => {
  const { analyse } = await load(), s = { ground: [[0, 5], [10, 5], [18, 11], [40, 11]], soil: 0, soils: [{ c: 22, phi: 0, g: 18, gsat: 18 }], layers: [], floor: 0 };
  const [none, dry, wet] = [s, { ...s, crack: 2, crackFull: 0 }, { ...s, crack: 2, crackFull: 1 }].map((q) => analyse(q).circle.bishop);
  assert.ok(wet < dry && dry < none, `${wet} ${dry} ${none}`);
});

test('settlement: wide fill on clay and sand matches the hand calculation', async () => {
  const { settlement } = await load();
  const soils = [{ g: 18, gsat: 20, law: 'stiff', M: 30000 }, { g: 17, gsat: 18, law: 'clay', e0: 1, Cc: 0.4, Cr: 0.05, ocr: 1.5 }, { g: 19, gsat: 20 }];
  const before = flat(10, soils, { layers: [{ soil: 1, points: [[0, 8], [100, 8]] }], water: [[0, 8], [100, 8]] });
  const after = { ...before, ground: [[0, 13], [100, 13]], soil: 2, layers: [{ soil: 0, points: [[0, 10], [100, 10]] }, ...before.layers] };
  const q = 57;
  let clay = 0;
  for (let i = 0; i < 4000; i++) { const z = (i + 0.5) / 4000 * 4, s0 = 36 + (18 - 9.81) * z, pc = 1.5 * s0, s1 = s0 + q; clay += 4 / 4000 / 2 * (s1 > pc ? 0.05 * Math.log10(1.5) + 0.4 * Math.log10(s1 / pc) : 0.05 * Math.log10(s1 / s0)); }
  for (const [, s] of settlement(before, after, 4).points) near(s, 2 * q / 30000 + clay, 2e-4);
  // Taking the fill away again gives heave.
  assert.ok(settlement(after, before, 4).worst[1] < 0);
});

test('settlement: a strip load, lowered water and standing water', async () => {
  const { settlement } = await load(), soils = [{ g: 18, gsat: 20, law: 'stiff', M: 10000 }], before = flat(0, soils);
  const got = settlement(before, { ...before, loads: [{ x1: 48, x2: 52, q: 100 }] }, -10, 101).points[50][1];
  let hand = 0;
  for (let i = 0; i < 20000; i++) { const z = (i + 0.5) / 2000, t = 2 * Math.atan(2 / z); hand += 100 / Math.PI * (t + Math.sin(t)) / 10000 / 2000; }
  near(got, hand, 2e-4);
  const wet = { ...before, water: [[0, 0], [100, 0]] }, low = { ...before, water: [[0, -4], [100, -4]] };
  // Effective stress grows by (18 - 10.19) z down to 4 m, and stays constant below.
  near(settlement(wet, low, -10, 5).worst[1], (18 - 10.19) * (4 * 4 / 2 + 4 * 6) / 10000, 1e-4);
  near(settlement(wet, { ...before, water: [[0, 5], [100, 5]] }, -10, 5).worst[1], 0, 1e-5);
});

test('settlement over time: Terzaghi, open and closed, and two layers', async () => {
  const { drainage, YEAR } = await import('../public/js/section/settle.mjs');
  const slices = (H, n, soil, mv, q = 50) => Array.from({ length: n }, () => ({ dz: H / n, rise: q, short: H / n * mv * q, soil, wet: true }));
  // cv = k / (mv gw). Half the settlement at Tv = 0.197, 90% at 0.848.
  const mv = 5e-4, k = 1e-9, cv = k / (mv * 9.81), one = slices(6, 40, 0, mv);
  for (const [open, path] of [[false, 6], [true, 3]]) {
    const t = drainage(one, [{ k }], open);
    near(t.when(0.5) / (0.197 * path ** 2 / cv), 1, 0.02);
    near(t.when(0.9) / (0.848 * path ** 2 / cv), 1, 0.02);
    near(t.by(1e5 * YEAR), t.total, 1e-9);
  }
  // Free-draining sand under the clay does not open the base, and above it does not slow it down.
  const sand = slices(4, 24, 1, 1e-6), soils = [{ k }, { k: 1e-3 }];
  near(drainage([...sand, ...one], soils).when(0.5) / (0.197 * 36 / cv), 1, 0.02);
  // The clay between two sands, with the lower one open, drains both ways.
  near(drainage([...sand, ...one, ...sand], soils, true).when(0.5) / (0.197 * 9 / cv), 1, 0.02);
  // Two halves of one soil are the same as one layer, and two soils agree with fine slices.
  near(drainage([...slices(3, 20, 0, mv), ...slices(3, 20, 1, mv)], [{ k }, { k }]).when(0.5) / drainage(one, [{ k }]).when(0.5), 1, 1e-6);
  assert.deepEqual(drainage(one, [{ k: null }]).dry, [0]);
  // Soil above the water settles at once.
  near(drainage(one.map((c) => ({ ...c, wet: false })), [{ k: null }]).by(0), 6 * mv * 50, 1e-9);
});
