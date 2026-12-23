'use strict';
// Every closed form is compared with direct integration of the point-load formula, not with itself.
const test = require('node:test');
const assert = require('node:assert/strict');
const { Big, Flt } = require('../lib/num');
const k = require('../lib/kernels');

const B = (x) => new Big(x);
const near = (a, b, tol, msg) => assert.ok(new Big(a).minus(b).abs().lte(tol), `${msg || ''} ${a} vs ${b}`);

// Gauss-Legendre nodes, computed to full working precision.
function gauss(n) {
  const out = [];
  for (let i = 1; i <= n; i++) {
    let x = B(Math.cos(Math.PI * (i - 0.25) / (n + 0.5))), d;
    for (let j = 0; j < 9; j++) {
      let p0 = B(1), p1 = x;
      for (let m = 2; m <= n; m++) [p0, p1] = [p1, x.times(p1).times(2 * m - 1).minus(p0.times(m - 1)).div(m)];
      d = x.times(p1).minus(p0).times(n).div(x.times(x).minus(1));
      const step = p1.div(d);
      x = x.minus(step);
      if (step.abs().lt('1e-70')) break;
    }
    out.push([x, B(2).div(B(1).minus(x.times(x)).times(d).times(d))]);
  }
  return out;
}
const G = gauss(48);
const integrate = (f, a, b) => {
  const h = B(b).minus(a).div(2), m = B(a).plus(b).div(2);
  return G.reduce((s, [x, w]) => s.plus(w.times(f(m.plus(h.times(x))))), B(0)).times(h);
};

const z = B(2);

test('point load: published value 0.4775 Q/z^2 on the axis', () => {
  near(k.point(Big, B(1), B(0), B(1)), B(3).div(Big.PI.times(2)), '1e-70');
  near(k.point(Big, B(1000), B(1), B(1)), '84.40465', '1e-5');
});

test('finite line equals the integrated point load to 30 decimals', () => {
  const x = B('0.7');
  const direct = integrate((y) => k.point(Big, B(1), x.times(x).plus(y.times(y)).sqrt(), z), -1, 2);
  near(k.finiteLine(Big, B(1), x, B(-1), B(2), z), direct, '1e-30');
});

test('a very long finite line tends to the infinite line', () => {
  near(k.finiteLine(Big, B(100), B(1), B('-1e10'), B('1e10'), z), k.line(Big, B(100), B(1), z), '1e-30');
});

test('strip and triangular strip equal the integrated line load to 30 decimals', () => {
  for (const x of ['0', '0.4', '1.5', '-2']) {
    near(k.strip(Big, B(1), B(2), B(x), z),
      integrate((s) => k.line(Big, B(1), B(x).minus(s), z), -1, 1), '1e-30', `strip ${x}`);
    near(k.triangularStrip(Big, B(1), B(2), B(x), z),
      integrate((s) => k.line(Big, s.div(2), B(x).minus(s), z), 0, 2), '1e-30', `triangle ${x}`);
  }
});

test('rectangle equals the integrated finite line to 30 decimals, inside and outside', () => {
  for (const [x, y] of [['0', '0'], ['1', '1.5'], ['0.3', '-0.8'], ['2.5', '3']]) {
    const direct = integrate((s) => k.finiteLine(Big, B(1), B(x).minus(s), B('-1.5').minus(y), B('1.5').minus(y), z), -1, 1);
    near(k.rectangle(Big, B(1), B(2), B(3), B(x), B(y), z), direct, '1e-30', `${x},${y}`);
  }
});

test('Westergaard rectangle equals the integrated Westergaard point load', () => {
  const nu = B('0.2');
  const direct = integrate((s) => integrate((t) => k.westergaardPoint(Big, B(1), s.times(s).plus(t.times(t)).sqrt(), z, nu), -1, 1), -1, 1);
  near(k.westergaardRectangle(Big, B(1), B(2), B(2), B(0), B(0), z, nu), direct, '1e-20');
});

test('Newmark corner factor for m = n = 1 is 0.1752', () => {
  near(k.rectCorner(Big, B(1), B(1), B(1), B(1)), '0.1752', '5e-5');
});

test('circle on its axis matches the closed form', () => {
  const s = B(1).plus(B('2.25').div(4));
  near(k.circle(Big, B(1), B('1.5'), B(0), z), B(1).minus(B(1).div(s.times(s.sqrt()))), '1e-60');
});

test('circle off its axis, at the edge and outside equals direct integration to 25 decimals', () => {
  for (const r of ['0.5', '1', '1.0001', '2.5']) {
    // Integrate chords: each chord of the disc is a finite line load. s = sin t removes the edge singularity.
    const direct = integrate((t) => {
      const s = t.sin(), c = t.cos();
      return k.finiteLine(Big, B(1), B(r).minus(s), c.neg(), c, z).times(c);
    }, Big.PI.div(-2), Big.PI.div(2));
    near(k.circle(Big, B(1), B(1), B(r), z), direct, '1e-25', `r=${r}`);
  }
});

test('stress just below the surface equals the applied pressure inside a load, zero outside', () => {
  const s = B('1e-12');
  near(k.circle(Big, B(1), B(1), B('0.5'), s), 1, '1e-30');
  near(k.circle(Big, B(1), B(1), B('1.5'), s), 0, '1e-30');
  near(k.rectangle(Big, B(1), B(2), B(2), B(0), B(0), s), 1, '1e-30');
});

test('chart precision agrees with full precision', () => {
  const F = (x) => new Flt(x);
  near(k.circle(Flt, F(1), F(1), F(1.3), F(0.7)).v, k.circle(Big, B(1), B(1), B('1.3'), B('0.7')), '1e-13');
  near(k.rectangle(Flt, F(1), F(2), F(3), F(0.3), F(1), F(2)).v, k.rectangle(Big, B(1), B(2), B(3), B('0.3'), B(1), B(2)), '1e-13');
});

test('chart precision survives points almost on the edge of a very wide circle', () => {
  const F = (x) => new Flt(x);
  for (const r of [500000 + 1e-9, 500000 - 1e-9, 500000 + 1e-3]) {
    near(k.circle(Flt, F(1), F(500000), F(r), F(0.01)).v, k.circle(Big, B(1), B(500000), B(r), B('0.01')), '1e-6', `r=${r}`);
  }
});
