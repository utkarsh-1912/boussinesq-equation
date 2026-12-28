'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Big } = require('../lib/num');
const { groups, byId } = require('../lib/calculators');
const { calculate, describe, InputError } = require('../lib/engine');
const { factors, consolidation, timeFactor, cornerSettlement } = require('../lib/calculators/foundations');
const { thrust } = require('../lib/calculators/walls');

const B = (x) => new Big(x);
const near = (a, b, tol, msg = '') => assert.ok(new Big(a).minus(b).abs().lte(tol), `${msg} ${a} vs ${b}`);
const defaults = (c) => Object.fromEntries(c.fields.map((f) => [f.id, f.def]));
const run = (id, inputs = {}, options = {}) => {
  const c = byId.get(id);
  return calculate(c, { ...defaults(c), ...inputs }, { decimals: 12, ...options });
};
const get = (out, symbol) => (out.results.find((r) => r.symbol === symbol) || out.working.find((r) => r.symbol === symbol)).value;
const failsOn = (field, fn) => assert.throws(fn, (e) => e instanceof InputError && field in e.fields);

test('every calculator runs on its defaults, in both unit systems, with finite results', () => {
  for (const c of groups.flatMap((g) => g.items)) {
    for (const units of ['si', 'us']) {
      const { UNITS } = require('../lib/units');
      const scale = (f, v) => (units === 'us' && f.type !== 'select' && v !== '' && v !== undefined ? new Big(v).times(UNITS[f.q || 'ratio'].si[1]).div(UNITS[f.q || 'ratio'].us[1]).toSignificantDigits(20).toString() : v);
      const inputs = Object.fromEntries(c.fields.map((f) => [f.id, f.type === 'table' ? f.def.map((r) => Object.fromEntries(f.columns.map((k) => [k.id, scale(k, r[k.id])]))) : scale(f, f.def)]));
      const out = calculate(c, inputs, { units, decimals: 30 });
      assert.equal(out.results.filter((r) => r.primary).length, 1, c.id);
      for (const r of [...out.results, ...out.working]) if (r.unit !== '' || r.approx) assert.match(r.value, /^-?\d+\.\d{30}$/, `${c.id} ${r.label}`);
      assert.doesNotMatch(JSON.stringify(out), /NaN|Infinity/, c.id);
      for (const ch of out.charts) {
        for (const s of ch.series || []) for (const p of s.points) assert.ok(p.every(Number.isFinite), `${c.id} ${ch.title}`);
        for (const row of ch.grid || []) assert.ok(row.every(Number.isFinite), c.id);
      }
    }
  }
});

test('the example works with every choice', () => {
  for (const c of groups.flatMap((g) => g.items)) {
    let sets = [{}];
    for (const f of c.fields.filter((x) => x.type === 'select')) sets = sets.flatMap((s) => f.options.map((o) => ({ ...s, [f.id]: o.value })));
    for (const s of sets) assert.doesNotThrow(() => calculate(c, { ...defaults(c), ...s }), `${c.id} ${JSON.stringify(s)}`);
  }
});

test('the two cases the first version got wrong', () => {
  near(get(run('point-load', { Q: '1000', x: '1', y: '0', z: '1' }), 'Δσz'), '84.40465463972', '1e-10');
  near(get(run('line-load', { q: '100', x: '1', z: '3' }), 'Δσz'), '17.188733853924', '1e-10');
});

test('decimal places: 5 by default, any whole number from 0 to 30, never a false zero', () => {
  const c = byId.get('point-load');
  assert.match(calculate(c, defaults(c)).results[0].value, /^\d+\.\d{5}$/);
  assert.match(calculate(c, defaults(c), { decimals: 0 }).results[0].value, /^\d+$/);
  const inputs = { q0: '1', a: '1', r: '0', z: '1' };
  // 1 - 1/(2 sqrt 2)
  assert.equal(calculate(byId.get('circular-load'), inputs, { decimals: 30 }).results[0].value, '0.646446609406726237799577818948');
  for (const decimals of [-1, 31, 2.5, 'x']) assert.throws(() => calculate(c, defaults(c), { decimals }), InputError);
  const tiny = calculate(c, { ...defaults(c), Q: '0.001', z: '50' }, { decimals: 5 }).results[0];
  assert.equal(tiny.value, '0.00000');
  assert.match(tiny.approx, /e-7$/);
});

test('inputs are read as exact decimals', () => {
  const a = calculate(byId.get('strip-load'), { shape: 'uniform', q0: '0.1000000000000000000000000001', B: '2', x: '0', z: '1' }, { decimals: 30 });
  const b = calculate(byId.get('strip-load'), { shape: 'uniform', q0: '0.1', B: '2', x: '0', z: '1' }, { decimals: 30 });
  assert.notEqual(a.results[0].value, b.results[0].value);
});

test('bad input is refused with a message on the right field', () => {
  failsOn('z', () => run('point-load', { z: '0' }));
  failsOn('z', () => run('point-load', { z: '-1' }));
  failsOn('Q', () => run('point-load', { Q: 'abc' }));
  failsOn('Q', () => run('point-load', { Q: '' }));
  failsOn('Q', () => run('point-load', { Q: '0x10' }));
  failsOn('Q', () => run('point-load', { Q: 'Infinity' }));
  failsOn('Q', () => run('point-load', { Q: '1e99' }));
  failsOn('extent', () => run('line-load', { extent: 'other' }));
  failsOn('loads', () => run('multiple-loads', { loads: [] }));
  failsOn('loads.0.B', () => run('multiple-loads', { loads: [{ kind: 'circle', Q: '1', x: '0', y: '0', B: '' }] }));
  failsOn('units', () => run('point-load', {}, { units: 'xx' }));
});

test('metric and imperial agree', () => {
  const si = run('rectangular-load', { q0: '100', B: '3.048', L: '6.096', z: '1.524' });
  const us = run('rectangular-load', { q0: B(100).div('47.88025898033584').toFixed(30), B: '10', L: '20', z: '5' }, { units: 'us' });
  near(B(get(us, 'Δσz')).times('47.88025898033584'), get(si, 'Δσz'), '1e-9');
});

test('combined loads equal the sum of separate calculators', () => {
  const out = run('multiple-loads', { x: '1', y: '0.5', z: '2', loads: [
    { kind: 'rectangle', Q: '600', x: '0', y: '0', B: '2', L: '3' }, { kind: 'point', Q: '200', x: '2', y: '0' }] });
  const r = get(run('rectangular-load', { q0: '100', B: '2', L: '3', x: '1', y: '0.5', z: '2' }), 'Δσz');
  const p = get(run('point-load', { Q: '200', x: '-1', y: '0.5', z: '2' }), 'Δσz');
  near(get(out, 'Δσz'), B(r).plus(p), '1e-11');
});

test('point-load stresses satisfy the elastic trace: sum = (1 + nu) Q z / (pi R^3)', () => {
  const o = run('point-load', { Q: '1000', x: '1', y: '1', z: '2', nu: '0.3' });
  const sum = B(get(o, 'Δσz')).plus(get(o, 'Δσr')).plus(get(o, 'Δσθ'));
  near(sum, B('1.3').times(2000).div(Big.PI.times(B(6).pow('1.5'))), '1e-10');
});

test('effective stress by hand', () => {
  const o = run('effective-stress', { dw: '2', z: '6', surcharge: '10', layers: [{ h: '3', g: '17', gsat: '19' }, { h: '5', g: '18', gsat: '20' }] });
  near(get(o, 'σv'), 10 + 2 * 17 + 19 + 3 * 20, '1e-12');
  near(get(o, 'u'), '39.24', '1e-12');
  near(o.results[0].value, '83.76', '1e-12');
});

test('phase relations are consistent at full saturation', () => {
  // e = 0.6, Gs = 2.7: w = 0.6/2.7, bulk weight = (2.7 + 0.6) 9.81/1.6
  const o = run('phase-relations', { g: B('3.3').times('9.81').div('1.6').toFixed(30), w: B(60).div('2.7').toFixed(30), Gs: '2.7', emax: '0.8', emin: '0.4' });
  near(get(o, 'e'), '0.6', '1e-12');
  near(get(o, 'S'), 100, '1e-10');
  near(get(o, 'Dr'), 50, '1e-10');
});

test('permeability and quick condition by hand', () => {
  near(get(run('permeability', { L: '10', A: '50', t: '100', V: '200', h: '40' }), 'k'), '0.01', '1e-12');
  near(get(run('permeability', { test: 'falling', L: '10', A: '50', t: '100', a: '1', h1: '100', h2: '50' }), 'k'), Math.LN2 * 0.002, '1e-12');
  near(get(run('quick-condition', { Gs: '2.65', e: '0.65', h: '1', L: '2' }), 'FS'), 2, '1e-12');
});

test('bearing factors match published tables at 30 degrees and 0 degrees', () => {
  const f = factors(B(30));
  near(f.vesic.Nc, '30.14', '0.005'); near(f.vesic.Nq, '18.40', '0.005'); near(f.vesic.Ng, '22.40', '0.005');
  near(f.hansen.Ng, '15.07', '0.005'); near(f.meyerhof.Ng, '15.67', '0.005');
  near(f.terzaghi.Nc, '37.16', '0.01'); near(f.terzaghi.Nq, '22.46', '0.005'); near(f.terzaghi.Ng, '19.13', '1e-12');
  const z = factors(B(0));
  near(z.vesic.Nc, '5.14', '0.005'); near(z.terzaghi.Nc, '5.71', '0.005');
  // No jump as phi approaches zero.
  near(factors(B('1e-9')).vesic.Nc, z.vesic.Nc, '1e-6'); near(factors(B('1e-9')).terzaghi.Nc, z.terzaghi.Nc, '1e-6');
});

test('bearing capacity: Terzaghi square footing by hand, and water lowers it', () => {
  const o = run('bearing-capacity', { method: 'terzaghi', shape: 'square', B: '2', D: '1', c: '10', phi: '30', g: '18', dw: '20' });
  const f = factors(B(30)).terzaghi;
  near(o.results.find((r) => r.label.includes('Terzaghi') && r.symbol === 'qu').value,
    f.Nc.times(13).plus(f.Nq.times(18)).plus(f.Ng.times('14.4')), '1e-9');
  const wet = run('bearing-capacity', { dw: '0' }), dry = run('bearing-capacity', { dw: '50' });
  assert.ok(Number(wet.results[0].value) < Number(dry.results[0].value));
});

test('Steinbrenner factors equal integration of the displacement below a point load', () => {
  // w(z) = Q (1 + nu)/(2 pi E) [z^2/R^3 + 2(1 - nu)/R]; settlement = w(0) - w(H).
  const nu = 0.3, H = 3, n = 1200, b = 2, l = 3;
  const w = (z) => {
    let s = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = (i + 0.5) * b / n, y = (j + 0.5) * l / n, R = Math.hypot(x, y, z);
      s += z * z / R ** 3 + 2 * (1 - nu) / R;
    }
    return s * (b / n) * (l / n) * (1 + nu) / (2 * Math.PI) / (1 - nu * nu);
  };
  const top = w(0);
  near(cornerSettlement(B(b), B(l), B(nu), null), top, '1e-3');
  near(cornerSettlement(B(b), B(l), B(nu), B(H)), top - w(H), '1e-3');
  near(cornerSettlement(B(l), B(b), B(nu), B(H)), cornerSettlement(B(b), B(l), B(nu), B(H)), '1e-60');
  near(cornerSettlement(B(b), B(l), B(nu), B('1e20')), cornerSettlement(B(b), B(l), B(nu), null), '1e-15');
});

test('consolidation: published time factors, and the two series agree where they meet', () => {
  near(timeFactor(0.5), '0.197', '5e-4'); near(timeFactor(0.9), '0.848', '5e-4');
  near(consolidation(B('0.005')).U, B('0.02').div(Big.PI).sqrt(), '1e-70');
  const o = run('consolidation', { H: '4', e0: '1', Cc: '0.3', Cr: '0.05', s0: '50', sp: '50', ds: '50' });
  near(get(o, 'S'), B(600).times(B(2).log(10)), '1e-8');
});

test('pile in uniform clay by hand', () => {
  // cu = 50, submerged weight 10: psi = 50/(5 L) at mid-depth of a 10 m layer = 1, alpha = 0.5
  const o = run('pile-capacity', { section: 'square', D: '0.5', L: '10', dw: '0', gw: '10', layers: [{ soil: 'clay', h: '10', g: '18', gsat: '20', cu: '50' }] });
  near(get(o, 'Qs'), 500, '1e-9'); near(get(o, 'Qb'), '112.5', '1e-9');
});

test('thrust and its moment integrate a trapezium and drop tension', () => {
  const t = thrust([[B(0), B(10)], [B(3), B(40)]], B(3));
  near(t.P, 75, '1e-60'); near(t.arm, B(90).div(75), '1e-60');
  const u = thrust([[B(0), B(-10)], [B(3), B(20)]], B(3));
  near(u.P, 20, '1e-60'); near(u.arm, B(2).div(3), '1e-60');
});

test('Rankine: dry sand by hand, and with water', () => {
  const o = run('rankine-pressure', { H: '6', g: '18', phi: '30', c: '0', q0: '0', dw: '6' });
  near(get(o, 'Pa'), 108, '1e-9'); near(get(o, 'ȳ'), 2, '1e-9'); near(get(o, 'Pp′'), 972, '1e-8');
  const w = run('rankine-pressure', { H: '4', g: '18', gsat: '19.81', phi: '30', c: '0', q0: '0', dw: '0' });
  near(get(w, 'Pa'), B(80).div(3).plus('78.48'), '1e-9');
  near(get(run('rankine-pressure', { H: '6', c: '9', phi: '30', q0: '0', dw: '6' }), 'zc'), B(18).times(B(3).sqrt()).div(18), '1e-9');
});

test('Coulomb and Mononobe-Okabe: known values, and Rankine as a special case', () => {
  near(get(run('coulomb-seismic-pressure'), 'Ka'), '0.2973', '1e-4');
  near(get(run('coulomb-seismic-pressure', { delta: '0' }), 'Ka'), B(1).div(3), '1e-12');
  near(get(run('coulomb-seismic-pressure', { delta: '0' }), 'Kp'), 3, '1e-11');
  near(get(run('coulomb-seismic-pressure', { kh: '0.2' }), 'KAE'), '0.454', '1e-3');
  failsOn('kh', () => run('coulomb-seismic-pressure', { kh: '0.9' }));
});

test('Coulomb agrees with a direct search for the worst wedge, with every angle in play', () => {
  const D = Math.PI / 180, [phi, del, th, be, kh, kv] = [35 * D, 15 * D, 8 * D, 10 * D, 0.15, 0.05];
  const psi = Math.atan(kh / (1 - kv));
  let best = 0;
  for (let a = be + 0.001; a < Math.PI / 2 + th; a += 1e-4) {
    // Unit wall height; wedge between the wall back, the backfill and a plane at angle a.
    const area = Math.cos(th - be) * Math.cos(a - th) / (2 * Math.cos(th) ** 2 * Math.sin(a - be));
    const W = area * (1 - kv) / Math.cos(psi);
    const P = W * Math.sin(a - phi + psi) / Math.cos(a - phi - del - th);
    if (P > best && P < 10) best = P;
  }
  const K = get(run('coulomb-seismic-pressure', { phi: '35', delta: '15', theta: '8', beta: '10', kh: '0.15', kv: '0.05' }), 'KAE');
  near(K, 2 * best / (1 - kv), '2e-3');
});

test('infinite slope: dry sand gives tan(phi)/tan(beta)', () => {
  const o = run('infinite-slope', { c: '0', hw: '0', phi: '30', beta: '20' });
  near(get(o, 'FS'), Math.tan(Math.PI / 6) / Math.tan(Math.PI / 9), '1e-11');
});

test('every input explains itself, and typical values are ones the calculator accepts', () => {
  for (const c of groups.flatMap((g) => g.items)) {
    for (const f of describe(c).fields.flatMap((x) => x.columns || [x])) {
      assert.ok(f.info?.text, `${c.id} ${f.id}`);
      for (const [name, lo, hi] of f.info.typical || []) {
        assert.ok(lo <= hi && (f.above === undefined || lo > f.above) && (f.max === undefined || hi <= f.max), `${c.id} ${f.id} ${name}`);
      }
    }
  }
});
