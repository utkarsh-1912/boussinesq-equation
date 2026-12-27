'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const near = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);
const load = async () => ({ ...await import('../public/js/section/engine.mjs'), ...await import('../public/js/section/model.mjs') });
const soil = (c, phi, g = 19.5) => ({ c, phi, g, gsat: g });
const ground = [[20, 25], [30, 25], [50, 35], [70, 35]];
const three = {
  ground, soil: 0, soils: [soil(0, 38), soil(5.3, 23), soil(7.2, 20)], floor: 20,
  layers: [{ soil: 1, points: [[20, 25], [30, 25], [40, 27], [50, 29], [54, 31], [70, 31]] }, { soil: 2, points: [[20, 25], [30, 25], [40, 27], [52, 24], [70, 24]] }],
};

test('published test slopes', async () => {
  const { analyse } = await load();
  const one = analyse({ ground, soil: 0, soils: [soil(3, 19.6, 20)], layers: [], floor: 20 });
  near(one.bishop, 0.987, 0.01); near(one.spencer, 0.986, 0.01);
  const r = analyse(three);
  near(r.bishop, 1.405, 0.01); near(r.spencer, 1.375, 0.01);
  // The same slope with an earthquake of 0.15 of the weight: 1.015 by Bishop.
  near(analyse({ ...three, kh: 0.15 }).bishop, 1.015, 0.01);
});

test('agrees with the slip circle calculator, dry and with pore pressure', async () => {
  const { analyse } = await load();
  const { byId } = require('../lib/calculators');
  const { calculate } = require('../lib/engine');
  const c = byId.get('slip-circle');
  const other = Number(calculate(c, { H: '10', beta: '26.565051177', c: '10', phi: '22', g: '19', ru: '0', hard: '5' }).results[0].value);
  near(analyse({ ground, soil: 0, soils: [soil(10, 22, 19)], layers: [], floor: 20 }).bishop, other, 0.01);
  // A soil weighing 19 with water at the surface has the pore pressure ratio 9.81/19.
  const wet = Number(calculate(c, { H: '10', beta: '26.565051177', c: '10', phi: '22', g: '19', ru: String(9.81 / 19), hard: '5' }).results[0].value);
  near(analyse({ ground, water: ground, gw: 9.81, soil: 0, soils: [soil(10, 22, 19)], layers: [], floor: 20 }).bishop, wet, 0.01);
});

test('direction does not matter, layers that change nothing change nothing, and loads and water make it worse', async () => {
  const { analyse } = await load();
  const flip = (p) => p.map(([x, y]) => [90 - x, y]).reverse();
  const base = analyse(three).bishop;
  near(analyse({ ...three, ground: flip(ground), layers: three.layers.map((l) => ({ ...l, points: flip(l.points) })) }).bishop, base, 1e-6);
  const plain = { ground, soil: 0, soils: [soil(10, 25), soil(10, 25)], layers: [], floor: 20 };
  near(analyse({ ...plain, layers: [{ soil: 1, points: [[25, 22], [65, 31]] }] }).bishop, analyse(plain).bishop, 1e-9);
  assert.ok(analyse({ ...three, loads: [{ x1: 50, x2: 60, q: 40 }] }).bishop < base);
  assert.ok(analyse({ ...three, water: [[20, 25], [30, 25], [50, 32], [70, 33]] }).bishop < base);
  assert.equal(analyse({ ...plain, ground: [[0, 0], [10, 0]] }), null);
});

test('soil at a point is that of the lowest line above it', async () => {
  const { bandsAt, breaks } = await load();
  const s = { ground: [[0, 10], [10, 10]], soil: 0, layers: [{ soil: 1, points: [[0, 8], [10, 2]] }, { soil: 2, points: [[0, 2], [10, 8]] }] };
  assert.deepEqual(bandsAt(s, 1).map((b) => b.soil), [0, 1, 2]);
  assert.deepEqual(bandsAt(s, 9).map((b) => b.soil), [0, 2, 1]);
  assert.deepEqual(breaks(s), [0, 5, 10]);
});

test('DXF goes out and comes back, and CAD shapes are read', async () => {
  const { example, toDxf, fromDxf, clean, problems, blank } = await load();
  const m = example();
  assert.deepEqual(problems(m), []);
  assert.deepEqual(clean(JSON.parse(JSON.stringify(m))), m);
  const { model, skipped } = fromDxf(toDxf(m, { cx: 20, cy: 25, R: 18, xa: 10, xb: 30 }));
  assert.deepEqual([model.ground, model.water, model.layers.map((l) => l.points)], [m.ground, m.water, m.layers.map((l) => l.points)]);
  assert.equal(skipped, 1);
  const cad = ['0', 'SECTION', '2', 'ENTITIES', '0', 'LWPOLYLINE', '8', 'TOP', '90', '3', '10', '20', '20', '5', '10', '10', '20', '3', '10', '0', '20', '3', '0', 'LINE', '8', 'clay', '10', '0', '20', '1', '11', '20', '21', '2', '0', 'CIRCLE', '8', 'x', '10', '1', '20', '1', '40', '2', '0', 'ENDSEC', '0', 'EOF'].join('\n');
  const got = fromDxf(cad).model;
  assert.deepEqual([got.ground, got.layers[0].points], [[[0, 3], [10, 3], [20, 5]], [[0, 1], [20, 2]]]);
  assert.throws(() => fromDxf('hello'), /DXF/);
  for (const bad of [null, {}, { soils: [] }, { soils: [{}], ground: [[1, 1], [0, 0]] }]) assert.throws(() => clean(bad));
  assert.equal(clean({ soils: [{ colour: '"><script>' }] }).soils[0].colour, blank().soils[0].colour);
});
