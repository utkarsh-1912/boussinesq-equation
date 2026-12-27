'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Big } = require('../lib/num');
const { groups, byId } = require('../lib/calculators');
const { calculate, describe, InputError } = require('../lib/engine');
const { broms } = require('../lib/calculators/design');

const near = (a, b, tol, msg = '') => assert.ok(Math.abs(Number(a) - Number(b)) <= tol, `${msg} ${a} vs ${b}`);
const run = (id, inputs = {}) => {
  const c = byId.get(id);
  const out = calculate(c, { ...Object.fromEntries(c.fields.map((f) => [f.id, f.def])), ...inputs }, { decimals: 12 });
  out.get = (s) => [...out.results, ...out.working].find((r) => r.symbol === s)?.value;
  return out;
};

test('SPT by hand', () => {
  const o = run('spt', { N: '20', sv: '100', ER: '75', CR: '1' });
  near(o.get('N60'), 25, 1e-9); near(o.get('N1,60'), 25, 1e-9);
  near(o.get('φ′'), 20 + Math.sqrt(385), 1e-9); near(o.get('E'), 20, 1e-9);
  near(run('spt', { N: '20', sv: '10', CR: '1' }).get('CN'), 1.7, 1e-12);
  near(run('spt', { soil: 'clay', N: '10', CR: '1' }).get('cu'), 45, 1e-9);
});

test('CPT soil index satisfies its own definition, and clay and sand read correctly', () => {
  const o = run('cpt');
  const qt = 8000 + 40 * 0.2, net = qt - 110, F = 50 / net * 100, Ic = Number(o.get('Ic')), n = Number(o.get('n'));
  const Q = net / 100 * (100 / 70) ** n;
  near(Ic, Math.hypot(3.47 - Math.log10(Q), Math.log10(F) + 1.22), 1e-9);
  near(n, Math.max(0, 0.381 * Ic + 0.05 * 0.7 - 0.15), 1e-9);
  assert.ok(Ic < 2.05);
  const clay = run('cpt', { qc: '0.6', fs: '20', u2: '250' });
  assert.ok(Number(clay.get('Ic')) > 2.95);
  near(clay.get('cu'), (600 + 50 - 110) / 14, 1e-9);
});

test('liquefaction against a separate recalculation', () => {
  const o = run('liquefaction', { tests: [{ z: '6', N60: '12', fc: '20' }], amax: '0.25', Mw: '7.5', dw: '2', g: '18', gsat: '20', gw: '10' });
  const total = 36 + 80, eff = 76, rd = 1 - 0.00765 * 6;
  const n1 = 12 * Math.sqrt(100 / eff), cs = Math.exp(1.76 - 190 / 400) + (0.99 + 20 ** 1.5 / 1000) * n1;
  const crr = 1 / (34 - cs) + cs / 135 + 50 / (10 * cs + 45) ** 2 - 1 / 200;
  near(o.get('MSF'), 10 ** 2.24 / 7.5 ** 2.56, 1e-9); near(o.get('MSF'), 1, 0.002);
  near(o.get('FS'), crr / (0.65 * 0.25 * total / eff * rd) * 10 ** 2.24 / 7.5 ** 2.56, 1e-9);
  assert.equal(run('liquefaction', { dw: '20' }).results[0].value, 'No reading can liquefy');
});

test('footing size: put back into the other calculators it just meets the limit', () => {
  const soil = { c: '0', phi: '32', g: '18', gsat: '20', dw: '5', D: '1.5' };
  const o = run('footing-size', { ...soil, Q: '800', smax: '500' });
  const B = o.get('B');
  assert.equal(o.results[1].value, 'Strength');
  const b = run('bearing-capacity', { ...soil, method: 'vesic', shape: 'square', B, FS: '3' });
  near((Number(b.get('qa')) - Number(b.get('q'))) * B ** 2, 800, 1e-7);
  const s = run('footing-size', { ...soil, Q: '800', smax: '5' });
  assert.equal(s.results[1].value, 'Settlement');
  const w = s.get('B');
  near(run('elastic-settlement', { shape: 'rectangle', q0: String(800 / w ** 2), B: w, L: w, E: '25', nu: '0.3', H: '' }).get('sr'), 5, 1e-7);
});

test('layered settlement against a separate calculation with fine slices', () => {
  const o = run('layered-consolidation', { Q: '900', B: '3', L: '3', D: '0', dw: '0', gw: '10', layers: [
    { soil: 'sand', h: '2', g: '18', gsat: '20' }, { soil: 'clay', h: '4', g: '18', gsat: '18', e0: '1', Cc: '0.4', Cr: '0.05', ocr: '1.3' }] });
  const added = (z) => { const m = 1.5, r = Math.sqrt(2 * m * m + z * z); return 4 * 100 / (2 * Math.PI) * (Math.atan(m * m / (z * r)) + m * m * z / r * 2 / (m * m + z * z)); };
  let s = 0;
  for (let i = 0; i < 4000; i++) {
    const z = 2 + (i + 0.5) / 1000, s0 = 20 + 8 * (z - 2), s1 = s0 + added(z), sp = 1.3 * s0;
    s += (0.05 * Math.log10(Math.min(s1, sp) / s0) + (s1 > sp ? 0.4 * Math.log10(s1 / sp) : 0)) / 2;
  }
  near(o.get('S'), s, 0.4, 'mm');
});

test('pile group by hand', () => {
  const o = run('pile-group', { m: '2', n: '2', D: '0.5', s: '1.5', L: '10', cu: '40', cb: '40', alpha: '1', FS: '2' });
  const one = 40 * Math.PI * 0.5 * 10 + 9 * 40 * Math.PI * 0.0625;
  near(o.get('Qu,s'), 4 * one, 1e-8); near(o.get('Qu,b'), 4 * 2 * 10 * 40 + 4 * 40 * 9, 1e-8);
  near(o.get('Qa'), 2 * one, 1e-8);
  assert.throws(() => run('pile-group', { m: '2.5' }), (e) => e instanceof InputError && /whole/.test(e.fields.m));
});

test('Broms: every failure mode balances forces and moments', () => {
  const B = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? new Big(v) : v]));
  const D = 0.6, L = 6, e = 0.5, My = 400, cu = 50, k = 9 * cu * D, top = 1.5 * D;
  const [short, long] = broms(B({ soil: 'clay', head: 'free', D, L, e, My, cu })).map((m) => Number(m[1]));
  // Shear is zero where the resistance above equals H; below it the soil reaction reverses at mid-length g/2.
  const f = short / k, g = L - top - f;
  near(short * (e + top + f / 2), k * g * g / 4, 1e-8);
  near(long * (e + top + long / k / 2), My, 1e-8);
  const [slide, mid, both] = broms(B({ soil: 'clay', head: 'fixed', D, L, e: 0, My, cu })).map((m) => Number(m[1]));
  near(slide, k * (L - top), 1e-8);
  near(mid * (top + mid / k / 2) - k * (L - top - mid / k) ** 2 / 4, My, 1e-8);
  near(both * (top + both / k / 2), 2 * My, 1e-8);
  const w = 10 * D * 3;
  const sand = broms(B({ soil: 'sand', head: 'free', D, L, e, My, g: 10, phi: 30 })).map((m) => Number(m[1]));
  near(sand[0], 0.5 * w * L ** 3 / (e + L), 1e-8);
  near(sand[1] * (e + 2 / 3 * Math.sqrt(sand[1] / (1.5 * w))), My, 1e-8);
});

test('retaining wall by hand', () => {
  const o = run('retaining-wall', { H: '6', B: '4', toe: '1', ts: '0.5', tb: '0.5', g: '18', phi: '30', db: '20', q0: '0', gc: '24', qa: '200' });
  const V = 0.5 * 5.5 * 24 + 4 * 0.5 * 24 + 2.5 * 5.5 * 18, P = 108;
  const Mr = 66 * 1.25 + 48 * 2 + 247.5 * 2.75, Mo = 216, e = 2 - (Mr - Mo) / V;
  near(o.get('FSs'), V * Math.tan(Math.PI / 9) / P, 1e-9); near(o.get('FSo'), Mr / Mo, 1e-9);
  near(o.get('qmax'), V / 4 * (1 + 6 * e / 4), 1e-9);
});

test('slip circle: standard test slopes', () => {
  // ACADS (1989) example 1a: reference answer 1.00.
  near(run('slip-circle', { H: '10', beta: '26.565051', c: '3', phi: '19.6', g: '20', ru: '0', hard: '' }).get('FS'), 0.99, 0.02);
  // c'/(gamma H) = 0.05, phi' = 20, 2:1 slope: 1.38 from Bishop & Morgenstern's charts.
  near(run('slip-circle', { H: '10', beta: '26.565051', c: '10', phi: '20', g: '20', ru: '0', hard: '' }).get('FS'), 1.38, 0.02);
  // Taylor's stability number for a 60 degree slope in clay with no friction: c/(FS gamma H) = 0.191.
  const F = Number(run('slip-circle', { H: '10', beta: '60', c: '40', phi: '0', g: '20', ru: '0', hard: '' }).get('FS'));
  near(40 / (F * 200), 0.191, 0.003);
  // The same at 75 degrees (0.219), where the critical circle has its centre behind the toe.
  const steep = run('slip-circle', { H: '10', beta: '75', c: '40', phi: '0', g: '20', ru: '0', hard: '0' });
  near(40 / (Number(steep.get('FS')) * 200), 0.219, 0.004);
  assert.equal(Number(steep.get('d')), 0);
  assert.ok(Number(run('slip-circle', { beta: '85', c: '20', phi: '40' }).get('FS')) > 0);
  assert.ok(Number(run('slip-circle', { hard: '0' }).get('FS')) > 0);
  assert.ok(Number(run('slip-circle', { ru: '0.3' }).get('FS')) < Number(run('slip-circle').get('FS')));
});

test('results are only passed to inputs that take the same kind of quantity', () => {
  for (const c of groups.flatMap((g) => g.items)) {
    const d = describe(c);
    assert.ok(d.checked, c.id);
    for (const l of d.links) {
      const field = byId.get(l.to).fields.find((f) => f.id === l.field);
      const variants = c.id === 'spt' ? [{ soil: 'sand' }, { soil: 'clay' }] : c.id === 'cpt' ? [{}, { qc: '0.6', fs: '20', u2: '250' }] : [{}];
      const raw = variants.flatMap((v) => run(c.id, v).results).find((r) => r.symbol === l.from);
      assert.ok(raw && field, `${c.id} ${l.from} to ${l.to}.${l.field}`);
      const unit = require('../lib/units').UNITS[field.q].si[0];
      assert.equal(raw.unit, unit, `${c.id} to ${l.to}`);
    }
  }
});

test('every input appears under exactly one heading', () => {
  for (const c of groups.flatMap((g) => g.items)) {
    const d = describe(c);
    if (!d.sections) continue;
    assert.deepEqual(d.sections.flatMap((s) => s.fields).sort(), d.fields.filter((f) => !f.more).map((f) => f.id).sort(), c.id);
  }
});
