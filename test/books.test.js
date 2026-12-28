'use strict';
// Worked examples and field records published by others. The expected numbers are theirs, not ours.
const test = require('node:test');
const assert = require('node:assert/strict');
const { byId } = require('../lib/calculators');
const { calculate } = require('../lib/engine');
const cases = require('./data/liquefaction-cases.json');

const within = (a, b, share, msg = '') => assert.ok(Math.abs(a / b - 1) <= share, `${msg} ${a} vs ${b}`);
const run = (id, inputs) => {
  const c = byId.get(id), out = calculate(c, { ...Object.fromEntries(c.fields.map((f) => [f.id, f.def])), ...inputs }, { decimals: 10 });
  return (name) => Number([...out.results, ...out.working].find((r) => r.symbol === name || r.label === name)?.value);
};
const dry = { dw: '100' };
const bearing = (inputs) => run('bearing-capacity', { ...dry, ...inputs });

test('Bond & Harris, Decoding Eurocode 7, Example 10.1: pad footing on dry sand', () => {
  // The footing itself weighs 46.9 kN.
  const pad = { ...dry, G: '846.875', Qv: '450', B: '1.5', L: '2.5', D: '0.5', c: '0', phi: '35', g: '18' };
  for (const [code, used] of [['ec7-1', 97], ['ec7-2', 75], ['ec7-3', 123]]) assert.equal(Math.round(run('footing-code', { ...pad, code })('Λ')), used, code);
  const one = run('footing-code', { ...pad, code: 'ec7-1' }), area = 3.75;
  within(one('Combination 1, design load'), 1818.3, 1e-4); within(one('Combination 2, design load'), 1431.9, 1e-4);
  within(one('Combination 1, design resistance') / area, 903.5, 1e-3); within(one('Combination 2, design resistance') / area, 394.4, 1e-3);
});

test('Terzaghi examples from notes after Bowles and Das', () => {
  const a = bearing({ method: 'terzaghi', shape: 'square', B: '2', D: '1.5', c: '20', phi: '25', g: '16.5' });
  within(a('Cohesion term'), 653.38, 1e-3); within(a('Overburden term'), 314.82, 1e-3); within(a('Self-weight term'), 110.09, 1e-3);
  within(a('Ultimate pressure, Terzaghi'), 1078.29, 1e-3);
  const b = bearing({ method: 'terzaghi', shape: 'square', B: '2.5', D: '1.1', c: '0', phi: '35', g: '18.1', gsat: '20.12', gw: '10', dw: '1.95' });
  within(b('Ultimate pressure, Terzaghi'), 1407.7, 1e-3, 'water below the base');
});

test('Hansen and Meyerhof examples 4-2, 4-3 and 4-5 from notes after Bowles', () => {
  const slab = { shape: 'rectangle', B: '0.5', L: '2', D: '0.5', c: '0', phi: '47', g: '9.31', gsat: '19.12' };
  within(bearing({ ...slab, method: 'hansen' })('Ultimate pressure, Hansen'), 1812, 0.005);
  within(bearing({ ...slab, method: 'meyerhof' })('Ultimate pressure, Meyerhof'), 2659, 0.01);
  // Undrained clay, where Hansen adds the shape and depth effects.
  within(bearing({ method: 'hansen', shape: 'square', B: '1.05', D: '1.5', c: '19.2', phi: '0', g: '17.5' })('Ultimate pressure, Hansen'), 182.2, 0.003);
  // An off-centre load narrows the footing for shape, but depth still goes by the full width of 1.8 m.
  const off = bearing({ method: 'hansen', shape: 'square', B: '1.8', ecc: '0.25', D: '1.8', c: '20', phi: '36', g: '18' });
  within(off('B′'), 1.3, 1e-9); within(off('dc'), 1.4, 1e-9); within(off('dq'), 1.25, 0.005);
});

test('JRC report EUR 26227 (2013): earth pressure under sloping fill, and a driven pile in clay', () => {
  const push = (phi) => run('coulomb-seismic-pressure', { H: '7.62', g: '19', phi, delta: '20', theta: '0', beta: '20', kh: '0', kv: '0' })('Pa');
  within(push('32.5'), 201, 0.002); within(push('27'), 268.2, 0.002);
  // They leave out the top 3 m, take 0.4 cu on the shaft at any depth (ours grows slowly with depth), and find the length that is just enough.
  const layers = [{ soil: 'clay', h: '3', g: '20', gsat: '20', cu: '0.0001', phi: '' }, { soil: 'clay', h: '40', g: '20', gsat: '20', cu: '270', phi: '' }];
  for (const [code, name, length, share] of [['ec7-1', 'Combination 2', 12.2, 0.03], ['ec7-1', 'Combination 1', 11.9, 0.03], ['ec7-2', null, 13.3, 0.03], ['ec7-3', null, 17.7, 0.06]]) {
    const o = run('pile-code', { code, G: '600', Qv: '300', made: 'driven', section: 'round', D: '0.45', L: String(3 + length), layers, model: '1.75' });
    const say = (text) => (name ? `${name}, ${text}` : text[0].toUpperCase() + text.slice(1));
    within(o(say('design load')), o(say('design resistance')), share, `${code} ${name}`);
  }
});

test('field records of liquefaction', () => {
  const apart = [], tally = { yes: 0, missed: 0, no: 0, clear: 0 };
  for (const [site, Mw, amax, liquefied, z, total, effective, N60, fc, theirs] of cases.rows) {
    // The water level that gives their stresses. A few of the printed water depths do not.
    const dw = z - (total - effective) / 9.81, g = String(total / z), o = run('liquefaction', { tests: [{ z: String(z), N60: String(N60), fc: String(fc) }], amax: String(amax), Mw: String(Mw), dw: String(Math.max(0, dw)), g, gsat: g });
    apart.push(Math.abs(o('CSR') / theirs - 1));
    const FS = o('FS');
    if (liquefied) { tally.yes++; if (!(FS < 1)) { tally.missed++; assert.ok(FS < 1.4, `${site} ${FS}`); } } else { tally.no++; if (!(FS < 1)) tally.clear++; }
  }
  // Their depth factor differs from the one used here, and a few of the printed rows do not add up.
  assert.ok(apart.filter((a) => a < 0.1).length > 0.95 * apart.length, `${apart.filter((a) => a < 0.1).length} of ${apart.length}`);
  assert.deepEqual(tally, { yes: 114, missed: 9, no: 112, clear: 89 });
});
