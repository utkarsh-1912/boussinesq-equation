'use strict';
const { Big, rad, deg } = require('../num');
const { reject } = require('../engine');
const { WATER } = require('./shared');

const zero = new Big(0), one = new Big(1);
const HEIGHT = { id: 'H', label: 'Wall height', symbol: 'H', q: 'length', def: '5', above: 0 };
const GAMMA = { id: 'g', label: 'Soil unit weight', symbol: 'γ', q: 'unitWeight', def: '18', above: 0 };
const PHI = { id: 'phi', label: 'Friction angle', symbol: 'φ', q: 'angle', def: '30', above: 0, max: 50 };

/** Area and first moment about the base of max(p, 0), where p is linear between the given points. */
function thrust(points, H) {
  let P = zero, M = zero;
  for (let i = 1; i < points.length; i++) {
    let [z1, p1] = points[i - 1], [z2, p2] = points[i];
    if (p1.lte(0) && p2.lte(0)) continue;
    if (p1.lt(0) || p2.lt(0)) {
      const z0 = z1.plus(z2.minus(z1).times(p1).div(p1.minus(p2)));
      if (p1.lt(0)) { z1 = z0; p1 = zero; } else { z2 = z0; p2 = zero; }
    }
    const h = z2.minus(z1);
    P = P.plus(p1.plus(p2).times(h).div(2));
    // Exact moment of a trapezium: lever arms y = H - z at each end.
    const y1 = H.minus(z1), y2 = H.minus(z2);
    M = M.plus(h.div(6).times(p1.times(y1.times(2).plus(y2)).plus(p2.times(y2.times(2).plus(y1)))));
  }
  return { P, arm: P.isZero() ? zero : M.div(P) };
}

const rankine = {
  id: 'rankine-pressure',
  title: 'Rankine earth pressure',
  summary: 'Active, passive and at-rest pressure on a smooth vertical wall, with water and surcharge.',
  sketch: 'wall',
  fields: [
    HEIGHT, GAMMA,
    { id: 'gsat', label: 'Unit weight below water', symbol: 'γsat', q: 'unitWeight', def: '20', above: 0 },
    PHI,
    { id: 'c', label: 'Cohesion', symbol: 'c', q: 'stress', def: '0', min: 0 },
    { id: 'q0', label: 'Surcharge behind the wall', symbol: 'q', q: 'stress', def: '10', min: 0 },
    { id: 'dw', label: 'Depth to water table', symbol: 'dw', q: 'length', def: '3', min: 0, help: 'Use the wall height or more for a drained wall.' },
    WATER,
  ],
  formula: 'Ka = tan²(45° − φ/2),  σa = Ka σ′v − 2c√Ka\nKp = 1/Ka,  σp = Kp σ′v + 2c√Kp,  K₀ = 1 − sin φ',
  assumptions: ['Smooth vertical wall and level backfill.', 'Tension is ignored: only positive active pressure is added up.', 'K₀ is for normally consolidated soil (Jaky).'],
  sources: ['Rankine (1857)', 'Jaky (1944)', 'Das, Principles of Foundation Engineering'],
  compute({ H, g, gsat, phi, c, q0, dw, gw }) {
    if (gsat.lte(gw)) reject('gsat', 'Must be greater than the unit weight of water.');
    const p = rad(phi);
    const Ka = Big.PI.div(4).minus(p.div(2)).tan().pow(2), Kp = one.div(Ka), K0 = one.minus(p.sin());
    const wet = dw.lt(H);
    const zs = wet && dw.gt(0) ? [zero, dw, H] : [zero, H];
    const eff = (z) => { const d = Big.min(z, dw); return q0.plus(d.times(g)).plus(z.minus(d).times(gsat.minus(gw))); };
    const water = (z) => Big.max(zero, z.minus(dw)).times(gw);
    const active = (z) => eff(z).times(Ka).minus(c.times(2).times(Ka.sqrt()));
    const passive = (z) => eff(z).times(Kp).plus(c.times(2).times(Kp.sqrt()));
    const sum = (f) => thrust(zs.map((z) => [z, f(z)]), H);
    const A = sum(active), P = sum(passive), R = sum((z) => eff(z).times(K0)), W = sum(water);
    const total = A.P.plus(W.P);
    const arm = total.isZero() ? zero : A.P.times(A.arm).plus(W.P.times(W.arm)).div(total);
    // Depth where active pressure stops being negative.
    let crack = zero;
    for (let i = 1; i < zs.length; i++) {
      const a = active(zs[i - 1]), b = active(zs[i]);
      if (a.lt(0)) crack = b.lte(0) ? zs[i] : zs[i - 1].plus(zs[i].minus(zs[i - 1]).times(a).div(a.minus(b)));
    }
    const pts = [...zs, crack].sort((a, b) => a.cmp(b));
    const line = (name, f) => ({ name, points: pts.map((z) => [Math.max(0, f(z).toNumber()), z.toNumber()]) });
    const series = [line('Active, soil', active), line('At rest, soil', (z) => eff(z).times(K0))];
    if (wet) series.push(line('Water', water));
    return {
      results: [
        { label: 'Active thrust, soil and water', symbol: 'Pa', q: 'lineLoad', value: total, primary: true },
        { label: 'Height of that thrust above the base', symbol: 'ȳ', q: 'length', value: arm },
        { label: 'Overturning moment about the base', symbol: 'M', q: 'moment', value: total.times(arm) },
        { label: 'Active thrust, soil only', symbol: 'Pa′', q: 'lineLoad', value: A.P },
        { label: 'Water thrust', symbol: 'Pw', q: 'lineLoad', value: W.P },
        { label: 'At-rest thrust, soil only', symbol: 'P₀′', q: 'lineLoad', value: R.P },
        { label: 'Passive thrust, soil only', symbol: 'Pp′', q: 'lineLoad', value: P.P },
      ],
      working: [
        { label: 'Active coefficient', symbol: 'Ka', formula: 'tan²(45° − φ/2)', q: 'ratio', value: Ka },
        { label: 'Passive coefficient', symbol: 'Kp', formula: 'tan²(45° + φ/2)', q: 'ratio', value: Kp },
        { label: 'At-rest coefficient', symbol: 'K₀', formula: '1 − sin φ', q: 'ratio', value: K0 },
        { label: 'Active pressure at the base, soil', symbol: 'σa', formula: 'Ka σ′v − 2c√Ka', q: 'stress', value: Big.max(zero, active(H)) },
        { label: 'Water pressure at the base', symbol: 'u', formula: 'γw (H − dw)', q: 'stress', value: water(H) },
        { label: 'Depth of tension zone', symbol: 'zc', note: 'Where σa = 0', q: 'length', value: crack },
      ],
      notes: crack.gt(0) ? ['The top of the wall is in tension, so a crack may open and fill with water. That water load is not included.'] : [],
      charts: [{
        type: 'xy', title: 'Pressure on the wall', subtitle: 'Passive pressure is left out because it is much larger',
        x: { label: 'Pressure', q: 'stress' }, y: { label: 'Depth', q: 'length', down: true }, series,
      }],
    };
  },
};

const coulomb = {
  id: 'coulomb-seismic-pressure',
  title: 'Coulomb and earthquake pressure',
  summary: 'Pressure on a rough or sloping wall with sloping backfill, with earthquake loading.',
  sketch: 'wallSloped',
  fields: [
    HEIGHT, GAMMA, PHI,
    { id: 'delta', label: 'Wall friction angle', symbol: 'δ', q: 'angle', def: '20', min: 0, max: 50 },
    { id: 'theta', label: 'Wall back slope from vertical', symbol: 'θ', q: 'angle', def: '0', min: -30, max: 45, help: 'Positive when the wall leans so that soil rests on it.' },
    { id: 'beta', label: 'Backfill slope', symbol: 'β', q: 'angle', def: '0', min: 0, max: 45 },
    { id: 'kh', label: 'Horizontal seismic coefficient', symbol: 'kh', q: 'ratio', def: '0', min: 0, below: 1, help: 'Use 0 for no earthquake.' },
    { id: 'kv', label: 'Vertical seismic coefficient', symbol: 'kv', q: 'ratio', def: '0', above: -1, below: 1 },
  ],
  formula: 'KAE = cos²(φ − θ − ψ) / {cos ψ cos²θ cos(δ + θ + ψ) [1 + √(sin(φ + δ) sin(φ − β − ψ) / (cos(δ + θ + ψ) cos(β − θ)))]²}\nψ = atan(kh / (1 − kv)),  PAE = ½ γ H² (1 − kv) KAE',
  assumptions: ['Dry soil without cohesion.', 'The soil fails along a plane. For passive pressure with δ above about φ/3 this is unsafe: it overestimates resistance.', 'The earthquake increment acts at 0.6H above the base (Seed & Whitman).'],
  sources: ['Coulomb (1776)', 'Okabe (1926), Mononobe & Matsuo (1929)', 'Seed & Whitman (1970)', 'Kramer (1996), Geotechnical Earthquake Engineering'],
  compute({ H, g, phi, delta, theta, beta, kh, kv }) {
    const [p, d, t, b] = [phi, delta, theta, beta].map(rad);
    if (delta.gt(phi)) reject('delta', 'Cannot be greater than the soil friction angle.');
    if (beta.gt(phi)) reject('beta', 'Cannot be steeper than the soil friction angle.');
    const psi = kh.div(one.minus(kv)).atan();
    if (deg(psi).gt(phi.minus(beta))) reject('kh', 'The backfill slope would fail at this shaking, so no wall pressure can be found.');
    const Ka = (y) => {
      const cd = d.plus(t).plus(y).cos();
      const root = Big.max(zero, p.plus(d).sin().times(p.minus(b).minus(y).sin()).div(cd.times(b.minus(t).cos()))).sqrt();
      return p.minus(t).minus(y).cos().pow(2).div(y.cos().times(t.cos().pow(2)).times(cd).times(root.plus(1).pow(2)));
    };
    const Kp = (y) => {
      const cd = d.minus(t).plus(y).cos();
      const root = Big.max(zero, p.plus(d).sin().times(p.plus(b).minus(y).sin()).div(cd.times(b.minus(t).cos()))).sqrt();
      if (root.gte(1)) return null;
      return p.plus(t).minus(y).cos().pow(2).div(y.cos().times(t.cos().pow(2)).times(cd).times(one.minus(root).pow(2)));
    };
    const half = g.times(H.pow(2)).div(2);
    const ka = Ka(zero), kae = Ka(psi), kp = Kp(psi);
    const Pa = half.times(ka), Pae = half.times(kae).times(one.minus(kv));
    const extra = Pae.minus(Pa);
    const quake = kh.gt(0) || !kv.isZero();
    const results = [
      { label: quake ? 'Active thrust with earthquake' : 'Active thrust', symbol: quake ? 'PAE' : 'Pa', q: 'lineLoad', value: Pae, primary: true },
    ];
    if (quake) {
      results.push(
        { label: 'Active thrust without earthquake', symbol: 'Pa', q: 'lineLoad', value: Pa },
        { label: 'Earthquake increment', symbol: 'ΔPAE', q: 'lineLoad', value: extra },
      );
    }
    results.push(
      { label: 'Height of the thrust above the base', symbol: 'ȳ', q: 'length', value: Pa.times(H).div(3).plus(extra.times(H).times('0.6')).div(Pae) },
      { label: 'Horizontal part of the thrust', symbol: 'Ph', q: 'lineLoad', value: Pae.times(d.plus(t).cos()) },
    );
    if (kp) results.push({ label: `Passive thrust${quake ? ' with earthquake' : ''}`, symbol: quake ? 'PPE' : 'Pp', q: 'lineLoad', value: half.times(kp).times(one.minus(kv)) });
    const working = [{ label: 'Active coefficient', symbol: 'Ka', note: 'No earthquake, ψ = 0', q: 'ratio', value: ka }];
    if (quake) {
      working.push(
        { label: 'Seismic angle', symbol: 'ψ', formula: 'atan(kh / (1 − kv))', q: 'angle', value: deg(psi) },
        { label: 'Active coefficient with earthquake', symbol: 'KAE', formula: '', q: 'ratio', value: kae },
      );
    }
    if (kp) working.push({ label: 'Passive coefficient', symbol: quake ? 'KPE' : 'Kp', formula: '', q: 'ratio', value: kp });
    return { results, working, notes: kp ? [] : ['Passive resistance has no finite value for these angles in this theory, so it is left out.'] };
  },
};

const slope = {
  id: 'infinite-slope',
  title: 'Long slope stability',
  summary: 'Safety of a long, even slope against shallow sliding, with seepage.',
  sketch: 'slope',
  fields: [
    { id: 'beta', label: 'Slope angle', symbol: 'β', q: 'angle', def: '20', above: 0, below: 90 },
    { id: 'z', label: 'Vertical depth to the slip surface', symbol: 'z', q: 'length', def: '3', above: 0 },
    { id: 'hw', label: 'Water height above the slip surface', symbol: 'hw', q: 'length', def: '1', min: 0, help: 'Measured vertically. Use 0 for a dry slope.' },
    { id: 'c', label: 'Effective cohesion', symbol: 'c′', q: 'stress', def: '5', min: 0 },
    { ...PHI, label: 'Effective friction angle', symbol: 'φ′', min: 0, above: undefined },
    GAMMA,
    { id: 'gsat', label: 'Unit weight below water', symbol: 'γsat', q: 'unitWeight', def: '20', above: 0 },
    WATER,
  ],
  formula: 'FS = [c′ + (W − γw hw) cos²β tan φ′] / (W sin β cos β)\nW = γ (z − hw) + γsat hw',
  assumptions: ['The slope is long compared with the depth of sliding.', 'Water flows parallel to the slope.'],
  sources: ['Skempton & DeLory (1957)', 'Das, Principles of Geotechnical Engineering'],
  compute({ beta, z, hw, c, phi, g, gsat, gw }) {
    if (hw.gt(z)) reject('hw', 'Cannot be more than the depth to the slip surface.');
    const b = rad(beta), tan = rad(phi).tan(), cos2 = b.cos().pow(2), sc = b.sin().times(b.cos());
    const at = (h) => {
      const W = g.times(z.minus(h)).plus(gsat.times(h));
      const u = gw.times(h).times(cos2), sigma = W.times(cos2), tau = W.times(sc);
      const s = c.plus(sigma.minus(u).times(tan));
      return { u, sigma, tau, s, FS: s.div(tau) };
    };
    const r = at(hw);
    const points = Array.from({ length: 41 }, (_, i) => z.times(i).div(40)).map((h) => [h.toNumber(), at(h).FS.toNumber()]);
    return {
      results: [
        { label: 'Factor of safety', symbol: 'FS', q: 'ratio', value: r.FS, primary: true, check: { min: '1.3' } },
        { label: 'If the slope were dry', symbol: 'FSdry', q: 'ratio', value: at(zero).FS, check: { min: '1.3' } },
        { label: 'If water reached the surface', symbol: 'FSwet', q: 'ratio', value: at(z).FS, check: { min: '1.3' } },
      ],
      working: [
        { label: 'Normal stress on the slip surface', symbol: 'σ', formula: 'W cos²β', q: 'stress', value: r.sigma },
        { label: 'Pore pressure', symbol: 'u', formula: 'γw hw cos²β', q: 'stress', value: r.u },
        { label: 'Shear stress', symbol: 'τ', formula: 'W sin β cos β', q: 'stress', value: r.tau },
        { label: 'Shear strength', symbol: 's', formula: 'c′ + (σ − u) tan φ′', q: 'stress', value: r.s },
      ],
      notes: r.FS.lt(1) ? ['The factor of safety is below 1: the slope would slide.'] : [],
      charts: [{
        type: 'xy', title: 'Safety as water rises', subtitle: 'Factor of safety for each water height',
        x: { label: 'Water height above the slip surface', q: 'length' }, y: { label: 'Factor of safety', q: 'ratio' },
        series: [{ name: 'Factor of safety', points }],
        marker: { x: hw.toNumber(), y: r.FS.toNumber(), label: 'Your slope' },
        reference: { y: 1, label: 'Failure, FS = 1' },
      }],
    };
  },
};

module.exports = { list: [rankine, coulomb], slope, thrust };
