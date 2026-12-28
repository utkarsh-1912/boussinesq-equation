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

// FHWA NHI-06-088 and NHI-06-089, Soils and Foundations (2006), in feet and pounds.
const ft = 0.3048, psf = 0.04788026, pcf = 0.15708746, plf = 0.0145939, si = (v, unit) => (v * unit).toFixed(9);

test('FHWA Examples 7-3 and 8-3: consolidation settlement and time', () => {
  const fill = run('consolidation', { H: si(10, ft), e0: '1', Cc: '0.5', Cr: '0.05', s0: si(600, psf), sp: si(600, psf), ds: si(2400, psf), cv: si(0.2 * ft * 365.25, ft), drain: 'single', t: '1' });
  within(fill('S') / 1000 / ft, 1.75, 0.003, 'feet'); within(fill('t₉₀') * 365.25, 424, 0.001, 'days');
  const pad = run('consolidation', { H: si(10, ft), e0: '0.75', Cc: '0.4', Cr: '0.05', s0: si(2145, psf), sp: si(2145, psf), ds: si(208, psf) });
  within(pad('S') / 25.4, 1.1, 0.01, 'inches');
});

test('FHWA Example 6-1: slope of 30 ft at 30 degrees', () => {
  within(run('slip-circle', { H: si(30, ft), beta: '30', c: si(500, psf), phi: '20', g: si(120, pcf), hard: '' })('FS'), 1.96, 0.005);
});

test('FHWA Example 8-1: strip footing, dry and with water at the base', () => {
  for (const [dw, weight] of [['100', 2025], [si(5, ft), 1014]]) {
    const o = bearing({ method: 'vesic', shape: 'strip', B: si(6, ft), D: si(5, ft), c: si(500, psf), phi: '20', g: si(125, pcf), gsat: si(125, pcf), gw: si(62.4, pcf), dw });
    // They leave out the depth factors, and round Ng to 5.4.
    within(o('Cohesion term') / o('dc') / psf, 7400, 0.003); within(o('Overburden term') / o('dq') / psf, 4000, 0.001); within(o('Self-weight term') / psf, weight, 0.003, dw);
  }
});

test('FHWA Examples 10-1 and 10-3: sloping fill, and a cantilever wall that holds it', () => {
  within(run('coulomb-seismic-pressure', { H: '5', g: '18', phi: '30', delta: '0', theta: '0', beta: '10', kh: '0', kv: '0' })('Ka'), 0.374, 0.002);
  // Their stem tapers. Ours is upright, so its wedge of 945 lb/ft at 2.77 ft is taken out of their totals.
  const V = 28112.6 + 1660.8 - 945, M = 211881.1 - 2617.7 + 1660.8 * 13.1, push = 9418.9, e = 13.1 / 2 - (M - push * 7.27) / V;
  const o = run('retaining-wall', { H: si(20.3, ft), B: si(13.1, ft), toe: si(3, ft), ts: si(1.6, ft), tb: si(2.3, ft), g: si(115, pcf), phi: '30', db: '28.5', qa: '500', beta: '10', q0: '0', gc: si(150, pcf) });
  within(o('Ph'), push * plf, 0.002); within(o('V'), V * plf, 0.001);
  within(o('FSs'), V * Math.tan(28.5 * Math.PI / 180) / push, 0.002); within(o('FSo'), M / (push * 7.27), 0.003);
  within(o('qmax') / psf, V / 13.1 * (1 + 6 * e / 13.1), 0.003); within(o('qmin') / psf, V / 13.1 * (1 - 6 * e / 13.1), 0.005);
});

test('JRC report EUR 26227 (2013): wall with sloping fill by Eurocode 7, Design Approach 1', () => {
  // They do not weaken the friction under the base, so the angle given here is one that comes down to their 30 degrees.
  const db = String(Math.atan(1.25 * Math.tan(Math.PI / 6)) * 180 / Math.PI);
  const o = run('wall-code', { code: 'ec7-1', H: '6.8', B: '3.9', toe: '0.95', ts: '0.7', tb: '0.8', g: '19', phi: '32.5', gf: '19', cf: '0', phif: '32.5', db, D: '0.8', beta: '20', q0: '5', gc: '25' });
  within(o('Combination 1, design push'), 274.6, 0.001); within(o('Combination 2, design push'), 274.7, 0.001);
  within(o('Combination 2, design sliding resistance'), 321.6, 0.001); within(o('Combination 2, vertical load in the bearing check'), 557, 0.001);
  within(o('Combination 2, design bearing pressure'), 92, 0.01); within(o('Bearing, share of resistance used'), 230, 0.03);
  assert.equal(Math.round(o('Sliding, share of resistance used')), 85);
});

test('IS 6403:1981, Table 1 and clause 5.1.2: footing by the standard’s own numbers', () => {
  // [friction, Nc, Nq, Ng] as printed in Table 1.
  for (const [phi, Nc, Nq, Ng] of [[20, 14.83, 6.4, 5.39], [30, 30.14, 18.4, 22.4], [40, 75.31, 64.2, 109.41]]) {
    const [B, L, D, c, g, FS] = [2, 3, 1.2, 10, 18, 3], root = Math.tan((45 + phi / 2) * Math.PI / 180), q = g * D;
    const net = c * Nc * (1 + 0.2 * B / L) * (1 + 0.2 * D / B * root) + (q * (Nq - 1) * (1 + 0.2 * B / L) + 0.5 * g * B * Ng * (1 - 0.4 * B / L)) * (1 + 0.1 * D / B * root);
    const o = run('footing-code', { ...dry, code: 'is', G: '1000', Qv: '500', B: '2', L: '3', D: '1.2', c: '10', phi: String(phi), g: '18', gsat: '20', FS: '3' });
    within(o('Λ') / 100, 1500 / ((net / FS + q) * B * L), 0.003, `friction ${phi}`);
  }
});

test('Wisconsin DOT Bridge Manual, Example E14-1: AASHTO wall by their steps and factors', () => {
  // Their stem tapers and has pavement and wall friction. Ours is upright, so their factored sums are repeated on our shape.
  const [H, B, toe, ts, tb, g, gc, q0, D] = [6.1, 3.05, 1.07, 0.5, 0.61, 18.85, 23.56, 11.5, 1.22], heel = B - toe - ts, t = (a) => Math.tan(a * Math.PI / 180), K = 1 / 3;
  const DC = [ts * (H - tb) * gc, B * tb * gc], EV = heel * (H - tb) * g, LS = q0 * heel, back = B - heel / 2;
  const Hu = 1.5 * K * g * H * H / 2 + 1.75 * K * q0 * H, Mo = 1.5 * K * g * H ** 3 / 6 + 1.75 * K * q0 * H * H / 2;
  const sum = (c, s, l) => { const V = c * (DC[0] + DC[1]) + s * EV + l * LS, M = c * (DC[0] * (toe + ts / 2) + DC[1] * B / 2) + (s * EV + l * LS) * back; return { V, e: B / 2 - (M - Mo) / V }; };
  const o = run('wall-code', { code: 'aashto', H: '6.1', B: '3.05', toe: '1.07', ts: '0.5', tb: '0.61', g: '18.85', phi: '30', gf: '18.85', cf: '0', phif: '34', db: '34', D: '1.22', beta: '0', q0: '11.5', gc: '23.56' });
  const Ia = sum(0.9, 1, 0), Ib = sum(1.25, 1.35, 1.75);
  within(o('Sliding, share of resistance used') / 100, Hu / (Ia.V * t(34)), 0.001);
  within(o('Overturning, share of resistance used') / 100, Ia.e / (B / 3), 0.001);
  const bears = (V, wide, Hf, unit, cover, L) => { const n = (2 + wide / L) / (1 + wide / L), lean = 1 - Hf / V; return unit * cover * 29.4 * (1 + wide / L * t(34)) * lean ** n + 0.5 * unit * wide * 41.1 * (1 - 0.4 * wide / L) * lean ** (n + 1); };
  within(bears(29.3, 8.5, 11.7, 0.12, 4, 90), 10.25, 0.01); // their own numbers, in kips and feet
  // They count the surcharge as weight on the heel. We also try it only behind the wall, and keep the worse answer.
  const used = [Ib, sum(1.25, 1.35, 0)].map(({ V, e }) => V / (B - 2 * e) / (0.55 * bears(V, B - 2 * e, Hu, g, D, 1e9)));
  within(o('Bearing, share of resistance used') / 100, Math.max(...used), 0.003);
});

test('AASHTO pile factors as in the Caltrans amendments, Tables 10.5.5.2.3-1 and 10.5.5.2.4-1', () => {
  for (const [made, soil, shaft, base] of [['driven', 'clay', 0.35, 0.35], ['driven', 'sand', 0.45, 0.45], ['bored', 'clay', 0.45, 0.4], ['bored', 'sand', 0.55, 0.5]]) {
    const layers = [{ soil, h: '12', g: '18', gsat: '20', cu: soil === 'clay' ? '60' : '', phi: soil === 'sand' ? '32' : '' }];
    const o = run('pile-code', { section: 'round', D: '0.5', L: '10', layers, dw: '50', code: 'aashto', made, G: '400', Qv: '150' });
    assert.ok(o('Rs') > 0 && o('Rb') > 0);
    within(o('Λ') / 100, (1.25 * 400 + 1.75 * 150) / (shaft * o('Rs') + base * o('Rb')), 0.001, `${made} ${soil}`);
  }
});
