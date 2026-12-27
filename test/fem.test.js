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
  for (const [name, s] of [['friction', section(ground, soil(10, 20))], ['water', section(ground, soil(10, 30), { water: [[0, 6], [20, 6], [40, 0], [60, 0]] })]]) {
    near(weaken(s, -5).F, analyse({ ...s, floor: -5 }).circle.bishop, 0.06, name);
  }
  near(weaken(section(ground, soil(50, 0)), -10).F, 1.45, 0.05, 'clay'); // Taylor: about 1.45 to 1.47
  assert.match(unsuited(section([[0, 5], [10, 5], [10.1, 0], [20, 0]], soil(10, 20)))[0], /70/);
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
  const lrfd = 5 * (n - 1) / t * (1 + k * n / ((n - 1) / t)) + q * n * (1 + k * t) + 0.5 * below * B * Ng * (1 - 0.4 * k);
  near(run({ code: 'aashto' })['Design resistance'], 0.45 * lrfd * A, 1e-6, 'AASHTO');
});
