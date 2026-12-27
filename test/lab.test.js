'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { byId } = require('../lib/calculators');
const { calculate, InputError } = require('../lib/engine');

const run = (id, inputs = {}, options = {}) => {
  const c = byId.get(id), out = calculate(c, { ...Object.fromEntries(c.fields.map((f) => [f.id, f.def])), ...inputs }, { decimals: 12, ...options });
  return { ...out, get: (s) => { const r = [...out.results, ...out.working].find((x) => x.symbol === s || x.label === s); return r && r.unit === '' && Number.isNaN(Number(r.value)) ? r.value : r && Number(r.value); } };
};
const near = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);
const failsOn = (field, fn) => assert.throws(fn, (e) => e instanceof InputError && field in e.fields);
const R = Math.PI / 180;

test('shear strength: tests made from a known soil give it back', () => {
  const shear = [50, 120, 300].map((sn) => ({ sn: String(sn), tau: String(12 + sn * Math.tan(27 * R)) }));
  let out = run('shear-strength', { shear });
  near(out.get('φ′'), 27, 1e-9); near(out.get('c′'), 12, 1e-9); near(out.get('R²'), 1, 1e-12);
  const K = Math.tan((45 + 31 / 2) * R) ** 2, dev = (s3) => s3 * (K - 1) + 2 * 8 * Math.sqrt(K);
  out = run('shear-strength', { test: 'triaxial', cells: [50, 150, 400].map((s) => ({ s3: String(s + 30), dev: String(dev(s)), uf: '30' })) });
  near(out.get('φ′'), 31, 1e-9); near(out.get('c′'), 8, 1e-9);
  // Quick tests on clay: the same strength whatever the cell pressure.
  out = run('shear-strength', { test: 'triaxial', cells: [100, 200, 300].map((s) => ({ s3: String(s), dev: '120', uf: '' })) });
  near(out.get('φ′'), 0, 1e-12); near(out.get('c′'), 60, 1e-9);
  // Scatter: checked with the usual least-squares sums, by hand.
  out = run('shear-strength');
  near(out.get('tan φ′'), (50 * 41 + 100 * 69 + 200 * 128 - 350 * 238 / 3) / (2500 + 10000 + 40000 - 350 ** 2 / 3), 1e-10);
  out = run('shear-strength', { shear: [{ sn: '100', tau: '50' }, { sn: '200', tau: '120' }] });
  assert.equal(out.get('c′'), 0); assert.equal(out.notes.length, 2);
  failsOn('shear', () => run('shear-strength', { shear: [{ sn: '100', tau: '50' }] }));
  failsOn('shear', () => run('shear-strength', { shear: [{ sn: '100', tau: '50' }, { sn: '100', tau: '60' }] }));
  failsOn('cells.0.uf', () => run('shear-strength', { test: 'triaxial', cells: [{ s3: '50', dev: '100', uf: '60' }, { s3: '100', dev: '150', uf: '0' }] }));
});

test('soil classification: every group in both systems', () => {
  const sieves = (...r) => r.map(([d, p]) => ({ d: String(d), p: String(p) }));
  const group = (s, LL = '', PL = '') => { const o = run('soil-classification', { sieves: s, LL: String(LL), PL: String(PL) }); return [o.get('Unified group'), o.get('Indian Standard group')]; };
  const clay = sieves([2, 100], [0.075, 80]);
  for (const [LL, PL, want] of [[30, 18, ['CL', 'CL']], [40, 20, ['CL', 'CI']], [70, 25, ['CH', 'CH']], [30, 27, ['ML', 'ML']], [42, 32, ['ML', 'MI']], [70, 45, ['MH', 'MH']], [25, 19, ['CL-ML', 'CL-ML']], ['', '', ['ML', 'ML']], [50, 20, ['CH', 'CI']], [50, 35, ['MH', 'MI']]]) assert.deepEqual(group(clay, LL, PL), want, `${LL} ${PL}`);
  const wide = (f, coarse) => sieves([75, 100], [4.75, coarse], [0.075, f]);
  assert.deepEqual(group(wide(30, 50), 30, 18), ['GC', 'GC']); assert.deepEqual(group(wide(30, 50)), ['GM', 'GM']); assert.deepEqual(group(wide(30, 50), 25, 19), ['GC-GM', 'GC-GM']);
  assert.deepEqual(group(wide(30, 90), 30, 18), ['SC', 'SC']); assert.deepEqual(group(wide(30, 90)), ['SM', 'SM']); assert.deepEqual(group(wide(30, 90), 25, 19), ['SC-SM', 'SC-SM']);
  // Well graded: D10 0.15, D30 0.6, D60 1.8 mm gives Cu 12 and Cc 1.33.
  const good = (f) => sieves([4.75, 100], [1.8, 60], [0.6, 30], [0.15, 10], [0.075, f]);
  const out = run('soil-classification', { sieves: good(3) });
  near(out.get('Cu'), 12, 1e-9); near(out.get('Cc'), 0.36 / 0.27, 1e-9);
  assert.equal(out.get('Unified group'), 'SW'); assert.equal(group(good(7))[0], 'SW-SM'); assert.equal(group(good(7), 40, 20)[0], 'SW-SC');
  assert.equal(group(sieves([1, 100], [0.4, 60], [0.3, 30], [0.2, 10], [0.075, 1]))[0], 'SP');
  assert.equal(group(sieves([60, 100], [18, 60], [6, 30], [1.5, 10], [0.075, 2]))[0], 'GW');
  assert.equal(group(sieves([60, 100], [18, 60], [15, 30], [10, 10], [0.075, 2]))[0], 'GP');
  assert.equal(group(sieves([60, 100], [18, 60], [6, 30], [1.5, 10], [0.075, 8]), 40, 20)[0], 'GW-GC');
  // Halfway between sieves on a log scale is the geometric mean; the order of the rows does not matter.
  near(run('soil-classification', { sieves: sieves([0.075, 0], [1, 100], [0.25, 20]) }).get('D₆₀'), Math.sqrt(0.25), 1e-9);
  failsOn('PL', () => run('soil-classification', { LL: '40' }));
  failsOn('sieves', () => run('soil-classification', { sieves: sieves([2, 100], [0.425, 30]) }));
  failsOn('sieves', () => run('soil-classification', { sieves: sieves([2, 100], [0.075, 11]) }));
  failsOn('sieves.1.p', () => run('soil-classification', { sieves: sieves([2, 100], [1, 50], [0.5, 60], [0.075, 3]).map((r, i) => (i === 1 ? { d: '0.4', p: '70' } : r)) }));
});

test('vertical drains', () => {
  // Without smear, against the exact equal-strain factor of Barron.
  const o = run('vertical-drains', { sr: '1', kr: '1' }), n = o.get('n');
  near(o.get('μ'), n * n / (n * n - 1) * Math.log(n) - (3 * n * n - 1) / (4 * n * n), 0.01);
  const d = run('vertical-drains'), de = 1.5 * Math.sqrt(2 * Math.sqrt(3) / Math.PI), dw = 2 * 0.104 / Math.PI;
  const mu = Math.log(de / dw / 2.5) + 2 * Math.log(2.5) - 0.75;
  near(d.get('Ur'), 100 * (1 - Math.exp(-8 * 3 * 0.5 / de ** 2 / mu)), 1e-9);
  near(d.get('Uv'), 100 * Math.sqrt(4 * (1.5 * 0.5 / 25) / Math.PI), 0.01); // early part of Terzaghi's curve
  near(1 - d.get('U') / 100, (1 - d.get('Ur') / 100) * (1 - d.get('Uv') / 100), 1e-10);
  const full = calculate(byId.get('vertical-drains'), Object.fromEntries(byId.get('vertical-drains').fields.map((f) => [f.id, f.def])), { decimals: 30 }).results.find((r) => r.symbol === 't₉₀').value;
  near(run('vertical-drains', { t: full }, { decimals: 28 }).get('U'), 90, 1e-12);
  near(run('vertical-drains', { s: '500' }).get('U'), run('vertical-drains', { s: '500' }).get('Uv'), 0.01);
  assert.ok(run('vertical-drains', { pattern: 'square' }).get('U') < d.get('U'));
  failsOn('s', () => run('vertical-drains', { s: '0.15' }));
});
