'use strict';
const { Big, Flt } = require('../num');
const k = require('../kernels');

const DEPTH = { id: 'z', label: 'Depth below the load', symbol: 'z', q: 'length', def: '2', above: 0 };
const PRESSURE = { id: 'q0', label: 'Applied pressure', symbol: 'q', q: 'stress', def: '100', above: 0 };
const ELASTIC = 'The soil is treated as a uniform, isotropic, linear-elastic half-space with a level surface.';
const FLEXIBLE = 'The load is flexible: it presses evenly on the soil at ground level.';
const zero = new Big(0);

/**
 * Charts shared by every surface load. sigma(N, x, z) is the stress in the section being drawn;
 * `loads` are the footprints in that section; `reference` is the applied pressure, if there is one.
 */
function charts({ sigma, x, z, loads, reference, section }) {
  const X = x.toNumber(), Z = z.toNumber();
  const left = Math.min(X, ...loads.map((l) => l.x1));
  const right = Math.max(X, ...loads.map((l) => l.x2));
  const depth = Math.max(1.6 * Z, 2.2 * Math.max(...loads.map((l) => l.x2 - l.x1)), 0.6 * (right - left));
  const pad = Math.max(0.9 * depth - (right - left) / 2, 0.2 * depth);
  const xs = Array.from({ length: 73 }, (_, i) => left - pad + (right - left + 2 * pad) * i / 72);
  const ys = Array.from({ length: 49 }, (_, i) => depth * (0.004 + 0.996 * i / 48));
  const at = (a, b) => sigma(Flt, new Flt(a), new Flt(b)).v;
  const grid = ys.map((b) => xs.map((a) => at(a, b)));
  // Concentrated loads are infinite at the surface, so scale those by the peak a little way down.
  const ref = reference ? reference.toNumber() : Math.max(...grid[Math.round(48 * 0.2)]);
  const points = Array.from({ length: 81 }, (_, i) => depth * (0.004 + 0.996 * i / 80)).map((b) => [at(X, b), b]);
  const cap = 8 * at(X, Z);
  return [
    {
      type: 'contour', title: 'Pressure bulb', subtitle: section,
      x: { label: 'Horizontal position', q: 'length' }, y: { label: 'Depth', q: 'length' },
      value: { label: 'Vertical stress increase', q: 'stress' },
      xs, ys, grid, reference: ref, loads, marker: { x: X, y: Z },
    },
    {
      type: 'xy', title: 'Stress with depth', subtitle: 'Directly below your point',
      x: { label: 'Vertical stress increase', q: 'stress' }, y: { label: 'Depth', q: 'length', down: true },
      series: [{ name: 'Δσz', points: reference ? points : points.filter((p) => p[0] <= cap) }],
      marker: { x: at(X, Z), y: Z, label: 'Your point' },
    },
  ];
}

const span = (centre, width, kind = 'area') => {
  const c = Number(centre), w = Number(width) / 2;
  return { kind, x1: c - w, x2: c + w };
};
const main = (value, label = 'Vertical stress increase') => ({ label, symbol: 'Δσz', q: 'stress', value, primary: true });
const share = (value, q0) => ({ label: 'Share of applied pressure', symbol: 'Δσz/q', q: 'percent', value: value.div(q0).times(100) });

const point = {
  id: 'point-load',
  title: 'Point load',
  summary: 'Stress at any point below a single concentrated load, by Boussinesq and Westergaard.',
  sketch: 'point',
  fields: [
    { id: 'Q', label: 'Load', symbol: 'Q', q: 'force', def: '1000', above: 0 },
    { id: 'x', label: 'Horizontal offset along x', q: 'length', def: '1' },
    { id: 'y', label: 'Horizontal offset along y', q: 'length', def: '0' },
    DEPTH,
    { id: 'nu', label: 'Poisson’s ratio', symbol: 'ν', q: 'ratio', def: '0.3', min: 0, below: 0.5, help: 'Affects every result except Boussinesq vertical and shear stress.' },
  ],
  formula: 'Δσz = 3Q z³ / (2π R⁵),  R² = x² + y² + z²',
  assumptions: [ELASTIC, 'Westergaard’s solution suits soil with thin, stiff horizontal layers.', 'Stresses are positive in compression.'],
  sources: ['Boussinesq (1885)', 'Westergaard (1938)', 'Poulos & Davis (1974), Elastic Solutions for Soil and Rock Mechanics'],
  compute({ Q, x, y, z, nu }) {
    const r2 = x.pow(2).plus(y.pow(2));
    const r = r2.sqrt();
    const R = r2.plus(z.pow(2)).sqrt();
    const sz = k.point(Big, Q, r, z);
    const c = Q.div(Big.PI.times(2));
    const m = new Big(1).minus(nu.times(2));
    const RRz = R.times(R.plus(z));
    const sr = c.times(r2.times(z).times(3).div(R.pow(5)).minus(m.div(RRz)));
    const st = c.times(m).times(new Big(1).div(RRz).minus(z.div(R.pow(3))));
    const tau = c.times(3).times(r).times(z.pow(2)).div(R.pow(5));
    return {
      results: [
        main(sz, 'Vertical stress increase (Boussinesq)'),
        { label: 'Vertical stress increase (Westergaard)', symbol: 'Δσz,W', q: 'stress', value: k.westergaardPoint(Big, Q, r, z, nu) },
        { label: 'Radial stress', symbol: 'Δσr', q: 'stress', value: sr },
        { label: 'Tangential stress', symbol: 'Δσθ', q: 'stress', value: st },
        { label: 'Shear stress', symbol: 'τrz', q: 'stress', value: tau },
      ],
      working: [
        { label: 'Horizontal distance', symbol: 'r', formula: '√(x² + y²)', q: 'length', value: r },
        { label: 'Straight-line distance', symbol: 'R', formula: '√(r² + z²)', q: 'length', value: R },
        { label: 'Influence factor', symbol: 'IB', formula: '3 / (2π (1 + (r/z)²)^2.5)', q: 'ratio', value: sz.times(z.pow(2)).div(Q) },
        { label: 'Stress', symbol: 'Δσz', formula: 'IB Q / z²', q: 'stress', value: sz },
      ],
      charts: charts({
        x, z, loads: [span(0, 0, 'point')], section: 'Vertical section through your point, along x',
        sigma: (N, a, b) => k.point(N, new N(Q), a.times(a).plus(new N(y).times(y)).sqrt(), b),
      }),
    };
  },
};

const line = {
  id: 'line-load',
  title: 'Line load',
  summary: 'Stress below a load spread along a line, either very long or of a set length.',
  sketch: 'line',
  fields: [
    { id: 'extent', label: 'Length of the line', type: 'select', def: 'infinite', options: [{ value: 'infinite', label: 'Very long' }, { value: 'finite', label: 'Set length' }] },
    { id: 'q', label: 'Load per unit length', symbol: 'q', q: 'lineLoad', def: '100', above: 0 },
    { id: 'L', label: 'Length', symbol: 'L', q: 'length', def: '5', above: 0, showIf: { extent: 'finite' } },
    { id: 'x', label: 'Distance across from the line', symbol: 'x', q: 'length', def: '1' },
    { id: 'y', label: 'Distance along from mid-length', symbol: 'y', q: 'length', def: '0', showIf: { extent: 'finite' } },
    DEPTH,
  ],
  formula: 'Very long: Δσz = 2q z³ / (π (x² + z²)²)\nSet length: Boussinesq’s point load integrated from end to end',
  assumptions: [ELASTIC, 'The line acts at ground level.'],
  sources: ['Poulos & Davis (1974)', 'Das, Principles of Geotechnical Engineering'],
  compute({ extent, q, L, x, y, z }) {
    const long = k.line(Big, q, x, z);
    const finite = extent === 'finite';
    const y1 = finite && L.div(-2).minus(y), y2 = finite && L.div(2).minus(y);
    const s = finite ? k.finiteLine(Big, q, x, y1, y2, z) : long;
    const working = [{ label: 'Very long line', symbol: 'Δσz,∞', formula: '2q z³ / (π (x² + z²)²)', q: 'stress', value: long }];
    if (finite) {
      working.unshift(
        { label: 'Near end', symbol: 'y₁', formula: '−L/2 − y', q: 'length', value: y1 },
        { label: 'Far end', symbol: 'y₂', formula: 'L/2 − y', q: 'length', value: y2 },
      );
      working.push({ label: 'Reduction for length', symbol: 'Δσz/Δσz,∞', formula: '', q: 'ratio', value: s.div(long) });
    }
    return {
      results: [main(s)],
      working,
      charts: charts({
        x, z, loads: [span(0, 0, 'point')], section: 'Vertical section across the line',
        sigma: (N, a, b) => (finite ? k.finiteLine(N, new N(q), a, new N(y1), new N(y2), b) : k.line(N, new N(q), a, b)),
      }),
    };
  },
};

const strip = {
  id: 'strip-load',
  title: 'Strip load',
  summary: 'Stress below a long wall footing or embankment, with uniform or triangular pressure.',
  sketch: 'strip',
  fields: [
    { id: 'shape', label: 'Pressure shape', type: 'select', def: 'uniform', options: [{ value: 'uniform', label: 'Even' }, { value: 'triangle', label: 'Rising from zero' }] },
    { ...PRESSURE, help: 'For rising pressure, the value at the high edge.' },
    { id: 'B', label: 'Width', symbol: 'B', q: 'length', def: '2', above: 0 },
    { id: 'x', label: 'Distance from the centreline', symbol: 'x', q: 'length', def: '0', help: 'Rising pressure increases towards positive x.' },
    DEPTH,
  ],
  formula: 'Even: Δσz = q/π [α + sin α cos(α + 2δ)]\nRising: Δσz = q/π [(x′/B) α − ½ sin 2δ]',
  assumptions: [ELASTIC, FLEXIBLE, 'The strip is much longer than it is wide.'],
  sources: ['Poulos & Davis (1974)', 'Das, Principles of Geotechnical Engineering'],
  compute({ shape, q0, B, x, z }) {
    const tri = shape === 'triangle';
    const f = (N, a, b) => (tri
      ? k.triangularStrip(N, new N(q0), new N(B), a.plus(new N(B).div(2)), b)
      : k.strip(N, new N(q0), new N(B), a, b));
    const s = f(Big, x, z);
    const right = x.plus(B.div(2)).div(z).atan(), left = x.minus(B.div(2)).div(z).atan();
    const d = (v) => v.times(180).div(Big.PI);
    return {
      results: [main(s), share(s, q0)],
      working: [
        { label: 'Angle to the near edge from vertical', symbol: 'δ', formula: 'atan((x − B/2) / z)', q: 'angle', value: d(left) },
        { label: 'Angle across the strip', symbol: 'α', formula: 'atan((x + B/2) / z) − δ', q: 'angle', value: d(right.minus(left)) },
      ],
      charts: charts({ x, z, loads: [span(0, B, tri ? 'triangle' : 'area')], reference: q0, section: 'Vertical section across the strip', sigma: f }),
    };
  },
};

const rectangle = {
  id: 'rectangular-load',
  title: 'Rectangular load',
  summary: 'Stress at any point below a rectangular footing or raft, inside or outside it.',
  sketch: 'rectangle',
  fields: [
    PRESSURE,
    { id: 'B', label: 'Width, along x', symbol: 'B', q: 'length', def: '2', above: 0 },
    { id: 'L', label: 'Length, along y', symbol: 'L', q: 'length', def: '3', above: 0 },
    { id: 'x', label: 'Distance from centre along x', q: 'length', def: '0' },
    { id: 'y', label: 'Distance from centre along y', q: 'length', def: '0' },
    DEPTH,
    { id: 'nu', label: 'Poisson’s ratio', symbol: 'ν', q: 'ratio', def: '0', min: 0, below: 0.5, help: 'Used for Westergaard only.' },
  ],
  formula: 'I(a, b) = 1/2π [atan(ab / zR) + (abz / R)(1/(a² + z²) + 1/(b² + z²))]\nR² = a² + b² + z²,  Δσz = q Σ ± I over the four corners',
  assumptions: [ELASTIC, FLEXIBLE, 'The 2:1 estimate is an average over a spreading area, not the stress at your point.'],
  sources: ['Newmark (1935)', 'Holl (1940)', 'Westergaard (1938)'],
  compute({ q0, B, L, x, y, z, nu }) {
    const s = k.rectangle(Big, q0, B, L, x, y, z);
    const corner = (a, b) => k.rectCorner(Big, new Big(1), a, b, z);
    const x1 = x.minus(B.div(2)), x2 = x.plus(B.div(2)), y1 = y.minus(L.div(2)), y2 = y.plus(L.div(2));
    return {
      results: [
        main(s, 'Vertical stress increase (Boussinesq)'),
        share(s, q0),
        { label: 'Vertical stress increase (Westergaard)', symbol: 'Δσz,W', q: 'stress', value: k.westergaardRectangle(Big, q0, B, L, x, y, z, nu) },
        { label: '2:1 estimate, average at this depth', symbol: 'Δσavg', q: 'stress', value: q0.times(B).times(L).div(B.plus(z).times(L.plus(z))) },
      ],
      working: [
        { label: 'Corner 1', symbol: 'I₁', formula: 'I(x + B/2, y + L/2)', q: 'ratio', value: corner(x2, y2) },
        { label: 'Corner 2', symbol: 'I₂', formula: 'I(x − B/2, y + L/2)', q: 'ratio', value: corner(x1, y2) },
        { label: 'Corner 3', symbol: 'I₃', formula: 'I(x + B/2, y − L/2)', q: 'ratio', value: corner(x2, y1) },
        { label: 'Corner 4', symbol: 'I₄', formula: 'I(x − B/2, y − L/2)', q: 'ratio', value: corner(x1, y1) },
        { label: 'Total influence factor', symbol: 'I', formula: 'I₁ − I₂ − I₃ + I₄', q: 'ratio', value: s.div(q0) },
      ],
      charts: charts({
        x, z, loads: y.abs().lte(L.div(2)) ? [span(0, B)] : [span(0, B, 'beyond')], reference: q0,
        section: 'Vertical section through your point, along x',
        sigma: (N, a, b) => k.rectangle(N, new N(q0), new N(B), new N(L), a, new N(y), b),
      }),
    };
  },
};

const circle = {
  id: 'circular-load',
  title: 'Circular load',
  summary: 'Stress below a tank or circular footing, at the centre, the edge or beyond.',
  sketch: 'circle',
  fields: [
    PRESSURE,
    { id: 'a', label: 'Radius', symbol: 'a', q: 'length', def: '2', above: 0 },
    { id: 'r', label: 'Distance from centre', symbol: 'r', q: 'length', def: '0', min: 0 },
    DEPTH,
  ],
  formula: 'At the centre: Δσz = q [1 − (1 + (a/z)²)^−1.5]\nElsewhere: exact solution in complete elliptic integrals K, E and Π',
  assumptions: [ELASTIC, FLEXIBLE],
  sources: ['Ahlvin & Ulery (1962)', 'Poulos & Davis (1974)', 'NIST Digital Library of Mathematical Functions §19.8'],
  compute({ q0, a, r, z }) {
    const s = k.circle(Big, q0, a, r, z);
    const centre = k.circle(Big, q0, a, zero, z);
    return {
      results: [
        main(s), share(s, q0),
        { label: 'At the centre, same depth', symbol: 'Δσz,c', q: 'stress', value: centre },
        { label: 'Under the edge, same depth', symbol: 'Δσz,e', q: 'stress', value: k.circle(Big, q0, a, a, z) },
      ],
      working: [
        { label: 'Depth ratio', symbol: 'z/a', formula: '', q: 'ratio', value: z.div(a) },
        { label: 'Offset ratio', symbol: 'r/a', formula: '', q: 'ratio', value: r.div(a) },
        { label: 'Total load', symbol: 'Q', formula: 'q π a²', q: 'force', value: q0.times(Big.PI).times(a.pow(2)) },
      ],
      charts: charts({
        x: r, z, loads: [span(0, a.times(2))], reference: q0, section: 'Vertical section through the centre',
        sigma: (N, b, c) => k.circle(N, new N(q0), new N(a), b.abs(), c),
      }),
    };
  },
};

const isArea = { kind: ['rectangle', 'circle'] };
const multi = {
  id: 'multiple-loads',
  title: 'Several loads together',
  summary: 'Combined stress at one point from up to 20 footings placed on a plan.',
  sketch: 'multi',
  fields: [
    {
      id: 'loads', label: 'Loads', type: 'table', rowName: 'load',
      columns: [
        { id: 'kind', label: 'Shape', type: 'select', def: 'rectangle', options: [{ value: 'rectangle', label: 'Rectangle' }, { value: 'circle', label: 'Circle' }, { value: 'point', label: 'Point' }] },
        { id: 'Q', label: 'Total load', q: 'force', def: '500', above: 0 },
        { id: 'x', label: 'Centre x', q: 'length', def: '0' },
        { id: 'y', label: 'Centre y', q: 'length', def: '0' },
        { id: 'B', label: 'Width or diameter', q: 'length', def: '2', above: 0, showIf: isArea },
        { id: 'L', label: 'Length', q: 'length', def: '2', above: 0, showIf: { kind: 'rectangle' } },
      ],
      def: [
        { kind: 'rectangle', Q: '600', x: '0', y: '0', B: '2', L: '2' },
        { kind: 'rectangle', Q: '900', x: '5', y: '0', B: '2.5', L: '2.5' },
        { kind: 'point', Q: '200', x: '2.5', y: '2', B: '', L: '' },
      ],
    },
    { id: 'x', label: 'Your point, x', q: 'length', def: '2.5' },
    { id: 'y', label: 'Your point, y', q: 'length', def: '0' },
    DEPTH,
  ],
  formula: 'Δσz = Σ Δσz,i',
  assumptions: [ELASTIC, 'Stresses from separate loads add up, as elasticity allows.', 'Rectangle sides run along x and y.', 'All loads act at the same level.'],
  sources: ['Boussinesq (1885)', 'Newmark (1935)'],
  compute({ loads, x, y, z }) {
    const one = (N, l, a, b, c) => {
      const dx = a.minus(new N(l.x)), dy = b.minus(new N(l.y));
      const Q = new N(l.Q);
      if (l.kind === 'rectangle') {
        const B = new N(l.B), L = new N(l.L);
        return k.rectangle(N, Q.div(B.times(L)), B, L, dx, dy, c);
      }
      const r = dx.times(dx).plus(dy.times(dy)).sqrt();
      if (l.kind === 'point') return k.point(N, Q, r, c);
      const rad = new N(l.B).div(2);
      return k.circle(N, Q.div(N.PI.times(rad).times(rad)), rad, r, c);
    };
    const total = (N, a, b, c) => loads.reduce((s, l) => s.plus(one(N, l, a, b, c)), new N(0));
    const s = total(Big, x, y, z);
    const names = { rectangle: 'Rectangle', circle: 'Circle', point: 'Point' };
    return {
      results: [main(s, 'Combined vertical stress increase')],
      working: loads.map((l, i) => ({
        label: `Load ${i + 1} (${names[l.kind].toLowerCase()})`, symbol: `Δσz,${i + 1}`, q: 'stress', value: one(Big, l, x, y, z),
      })),
      charts: charts({
        x, z, section: 'Vertical section through your point, along x. Paler blocks lie in front of or behind it.',
        loads: loads.map((l) => {
          const half = l.kind === 'rectangle' ? l.L.div(2) : l.kind === 'circle' ? l.B.div(2) : zero;
          const cut = l.y.minus(y).abs().lte(half);
          return l.kind === 'point' ? span(l.x, 0, cut ? 'point' : 'pointBeyond') : span(l.x, l.B, cut ? 'area' : 'beyond');
        }),
        sigma: (N, a, b) => total(N, a, new N(y), b),
      }),
    };
  },
};

module.exports = [point, line, strip, rectangle, circle, multi];
