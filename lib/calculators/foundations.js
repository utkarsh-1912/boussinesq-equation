'use strict';
const { Big, rad } = require('../num');
const { reject } = require('../engine');
const { WATER, waterDepth, totalThickness, stressAt } = require('./shared');

const one = new Big(1), zero = new Big(0);
const FS = { id: 'FS', label: 'Factor of safety', symbol: 'FS', q: 'ratio', def: '3', min: 1 };
const PHI = { id: 'phi', label: 'Friction angle', symbol: 'φ', q: 'angle', def: '30', min: 0, max: 50 };

// Terzaghi's N-gamma for each degree from 0 to 50 (Kumbhojkar 1993). Terzaghi himself gave only a chart.
const TERZAGHI_NG = '0 .01 .04 .06 .1 .14 .2 .27 .35 .44 .56 .69 .85 1.04 1.26 1.52 1.82 2.18 2.59 3.07 3.64 4.31 5.09 6 7.08 8.34 9.84 11.6 13.7 16.18 19.13 22.65 26.87 31.94 38.04 45.41 54.36 65.27 78.61 95.03 115.31 140.51 171.99 211.56 261.6 325.34 407.11 512.84 650.67 831.99 1072.8'.split(' ').map((v) => new Big(v));
function terzaghiNg(phiDeg) {
  const i = Math.min(49, phiDeg.floor().toNumber()), t = phiDeg.minus(i), [a, b] = [TERZAGHI_NG[i], TERZAGHI_NG[i + 1]];
  return i === 0 ? b.times(t) : a.times(b.div(a).pow(t)); // it grows by a steady ratio between degrees
}

/** Nq, Nc shared by Meyerhof, Hansen and Vesic, and each author's N-gamma. phi in degrees. */
function factors(phiDeg) {
  const p = rad(phiDeg), t = p.tan();
  if (phiDeg.isZero()) {
    const n = { Nq: one, Nc: Big.PI.plus(2), Ng: zero };
    return { meyerhof: n, hansen: n, vesic: n, terzaghi: { Nq: one, Nc: Big.PI.times('1.5').plus(1), Ng: zero } };
  }
  const Kp = Big.PI.div(4).plus(p.div(2)).tan().pow(2);
  const Nq = Big.PI.times(t).exp().times(Kp);
  const Nc = Nq.minus(1).div(t);
  const Tq = Big.PI.times('1.5').minus(p).times(t).exp().div(Big.PI.div(4).plus(p.div(2)).cos().pow(2).times(2));
  return {
    meyerhof: { Nq, Nc, Ng: Nq.minus(1).times(p.times('1.4').tan()) },
    hansen: { Nq, Nc, Ng: Nq.minus(1).times(t).times('1.5') },
    vesic: { Nq, Nc, Ng: Nq.plus(1).times(t).times(2) },
    terzaghi: { Nq: Tq, Nc: Tq.minus(1).div(t), Ng: terzaghiNg(phiDeg) },
  };
}

/** B and L are the effective sizes, for shape. Depth goes by the full width (Bowles, Table 4-5). */
function coefficients(method, shape, phiDeg, n, B, L, D, full) {
  const p = rad(phiDeg), t = p.tan();
  const ratio = shape === 'strip' ? zero : B.div(L);
  const DB = D.div(full);
  if (method === 'terzaghi') {
    const s = { strip: ['1', '1'], square: ['1.3', '0.8'], rectangle: [ratio.times('0.3').plus(1), one.minus(ratio.times('0.2'))], circle: ['1.3', '0.6'] }[shape];
    return { sc: new Big(s[0]), sq: one, sg: new Big(s[1]), dc: one, dq: one, dg: one };
  }
  if (method === 'meyerhof') {
    const Kp = Big.PI.div(4).plus(p.div(2)).tan().pow(2);
    const granular = phiDeg.gte(10);
    const sq = granular ? Kp.times(ratio).times('0.1').plus(1) : one;
    const dq = granular ? Kp.sqrt().times(DB).times('0.1').plus(1) : one;
    return { sc: Kp.times(ratio).times('0.2').plus(1), sq, sg: sq, dc: Kp.sqrt().times(DB).times('0.2').plus(1), dq, dg: dq };
  }
  const kd = DB.lte(1) ? DB : DB.atan();
  const adds = method === 'hansen' && phiDeg.isZero(); // Hansen adds the two effects in undrained clay
  return {
    adds, sc: (adds ? new Big('0.2') : n.Nq.div(n.Nc)).times(ratio).plus(1),
    sq: ratio.times(method === 'hansen' ? p.sin() : t).plus(1),
    sg: one.minus(ratio.times('0.4')),
    dc: kd.times('0.4').plus(1),
    dq: t.times(2).times(one.minus(p.sin()).pow(2)).times(kd).plus(1),
    dg: one,
  };
}

const METHODS = [['vesic', 'Vesic'], ['hansen', 'Hansen'], ['meyerhof', 'Meyerhof'], ['terzaghi', 'Terzaghi']];
const bearing = {
  id: 'bearing-capacity',
  title: 'Bearing capacity',
  summary: 'Ultimate and allowable pressure for a shallow footing, by four methods side by side.',
  sketch: 'footing',
  fields: [
    { id: 'method', label: 'Method for the main result', type: 'select', def: 'vesic', options: METHODS.map(([value, label]) => ({ value, label })) },
    { id: 'shape', label: 'Footing shape', type: 'select', def: 'square', options: [{ value: 'strip', label: 'Strip' }, { value: 'square', label: 'Square' }, { value: 'rectangle', label: 'Rectangle' }, { value: 'circle', label: 'Circle' }] },
    { id: 'B', label: 'Width or diameter', symbol: 'B', q: 'length', def: '2', above: 0 },
    { id: 'L', label: 'Length', symbol: 'L', q: 'length', def: '3', above: 0, showIf: { shape: 'rectangle' } },
    { id: 'ecc', label: 'Load eccentricity across the width', symbol: 'e', q: 'length', def: '0', min: 0, showIf: { shape: ['strip', 'square', 'rectangle'] } },
    { id: 'D', label: 'Founding depth', symbol: 'D', q: 'length', def: '1.5', min: 0 },
    { id: 'c', label: 'Cohesion', symbol: 'c', q: 'stress', def: '5', min: 0, help: 'For undrained clay, enter the undrained strength and a friction angle of 0.' },
    PHI,
    { id: 'g', label: 'Unit weight above water', symbol: 'γ', q: 'unitWeight', def: '18', above: 0 },
    { id: 'gsat', label: 'Unit weight below water', symbol: 'γsat', q: 'unitWeight', def: '20', above: 0 },
    { ...waterDepth, def: '10' },
    FS,
    WATER,
  ],
  formula: 'qu = c Nc sc dc + q Nq sq dq + ½ γ B′ Nγ sγ dγ,  B′ = B − 2e',
  assumptions: [
    'General shear failure in uniform soil, level ground and a vertical load.',
    'Terzaghi’s Nγ comes from Kumbhojkar’s table (1993), as used by Das. Other published tables differ by up to about 30%.',
    'Settlement often governs instead, especially for wide footings. Check it separately.',
  ],
  sources: ['Terzaghi (1943)', 'Meyerhof (1963)', 'Hansen (1970)', 'Vesic (1973)', 'Kumbhojkar (1993)', 'Bowles, Foundation Analysis and Design'],
  compute(v) {
    const { method, shape, B, D, c, phi, g, gsat, dw, gw } = v;
    if (gsat.lte(gw)) reject('gsat', 'Must be greater than the unit weight of water.');
    const L = shape === 'rectangle' ? v.L : B;
    const ecc = v.ecc || zero;
    if (ecc.gte(B.div(2))) reject('ecc', 'The load falls outside the footing.');
    let Be = B.minus(ecc.times(2)), Le = L;
    const area = shape === 'circle' ? Big.PI.times(B.pow(2)).div(4) : Be.times(Le);
    if (shape !== 'strip' && Be.gt(Le)) [Be, Le] = [Le, Be];
    // An eccentric load on a square leaves a rectangular effective area.
    const shapeUsed = shape === 'square' && ecc.gt(0) ? 'rectangle' : shape;
    const sub = gsat.minus(gw);
    const wet = Big.max(zero, D.minus(dw));
    const q = D.minus(wet).times(g).plus(wet.times(sub));
    const reach = Big.min(one, Big.max(zero, dw.minus(D).div(B)));
    const gb = sub.plus(reach.times(g.minus(sub)));
    const N = factors(phi);
    const solve = (m) => {
      const n = N[m], k = coefficients(m, shapeUsed, phi, n, Be, Le, D, B);
      const tc = c.times(n.Nc).times(k.adds ? k.sc.plus(k.dc).minus(1) : k.sc.times(k.dc));
      const tq = q.times(n.Nq).times(k.sq).times(k.dq);
      const tg = gb.times(Be).times(n.Ng).times(k.sg).times(k.dg).div(2);
      return { n, k, tc, tq, tg, qu: tc.plus(tq).plus(tg) };
    };
    const s = solve(method);
    const net = s.qu.minus(q);
    const allowable = net.div(v.FS).plus(q);
    const name = METHODS.find(([m]) => m === method)[1];
    const strip = shape === 'strip';
    const f = (symbol, value, label) => ({ label, symbol, formula: '', q: 'ratio', value });
    return {
      results: [
        { label: `Allowable pressure (${name})`, symbol: 'qa', q: 'stress', value: allowable, primary: true },
        { label: `Allowable load${strip ? ' per unit length' : ''}`, symbol: 'Qa', q: strip ? 'lineLoad' : 'force', value: allowable.times(strip ? Be : area) },
        ...METHODS.map(([m, l]) => ({ label: `Ultimate pressure, ${l}`, symbol: 'qu', q: 'stress', value: m === method ? s.qu : solve(m).qu })),
      ],
      working: [
        { label: 'Effective width', symbol: 'B′', formula: 'B − 2e', q: 'length', value: B.minus(ecc.times(2)) },
        { label: 'Effective overburden at founding level', symbol: 'q', formula: 'Σ γ h', q: 'stress', value: q },
        { label: 'Unit weight used below the footing', symbol: 'γ', note: 'Adjusted for water within B of the base', q: 'unitWeight', value: gb },
        f('Nc', s.n.Nc, 'Cohesion factor'), f('Nq', s.n.Nq, 'Overburden factor'), f('Nγ', s.n.Ng, 'Self-weight factor'),
        f('sc', s.k.sc, 'Shape, cohesion'), f('sq', s.k.sq, 'Shape, overburden'), f('sγ', s.k.sg, 'Shape, self-weight'),
        f('dc', s.k.dc, 'Depth, cohesion'), f('dq', s.k.dq, 'Depth, overburden'), f('dγ', s.k.dg, 'Depth, self-weight'),
        { label: 'Cohesion term', symbol: '', formula: s.k.adds ? 'c Nc (sc + dc − 1)' : 'c Nc sc dc', q: 'stress', value: s.tc },
        { label: 'Overburden term', symbol: '', formula: 'q Nq sq dq', q: 'stress', value: s.tq },
        { label: 'Self-weight term', symbol: '', formula: '½ γ B′ Nγ sγ dγ', q: 'stress', value: s.tg },
        { label: 'Allowable pressure', symbol: 'qa', formula: '(qu − q)/FS + q', q: 'stress', value: allowable },
      ],
      notes: ecc.gt(B.div(6)) ? ['The load is outside the middle third, so part of the base lifts off.'] : [],
    };
  },
};

/** Surface settlement under the corner of a flexible L x B rectangle, divided by q(1 - nu^2)/E. */
function cornerSettlement(B, L, nu, H) {
  if (L.lt(B)) [B, L] = [L, B];
  const M = L.div(B), M2 = M.pow(2);
  const rM = M2.plus(1).sqrt();
  if (!H) {
    return B.div(Big.PI).times(M.times(rM.plus(1).div(M).ln()).plus(rM.plus(M).ln()));
  }
  const N = H.div(B), N2 = N.pow(2);
  const S = M2.plus(N2).plus(1).sqrt();
  const F1 = M.times(rM.plus(1).times(M2.plus(N2).sqrt()).div(M.times(S.plus(1))).ln())
    .plus(M.plus(rM).times(N2.plus(1).sqrt()).div(M.plus(S)).ln()).div(Big.PI);
  const F2 = N.div(Big.PI.times(2)).times(M.div(N.times(S)).atan());
  return B.times(F1.plus(F2.times(one.minus(nu.times(2))).div(one.minus(nu))));
}

const elastic = {
  id: 'elastic-settlement',
  title: 'Immediate settlement',
  summary: 'Elastic settlement of a rectangular or circular footing, on deep or shallow soil.',
  sketch: 'footing',
  fields: [
    { id: 'shape', label: 'Footing shape', type: 'select', def: 'rectangle', options: [{ value: 'rectangle', label: 'Rectangle' }, { value: 'circle', label: 'Circle' }] },
    { id: 'q0', label: 'Net pressure on the soil', symbol: 'q', q: 'stress', def: '150', above: 0 },
    { id: 'B', label: 'Width or diameter', symbol: 'B', q: 'length', def: '2', above: 0 },
    { id: 'L', label: 'Length', symbol: 'L', q: 'length', def: '3', above: 0, showIf: { shape: 'rectangle' } },
    { id: 'E', label: 'Soil modulus', symbol: 'E', q: 'modulus', def: '25', above: 0 },
    { id: 'nu', label: 'Poisson’s ratio', symbol: 'ν', q: 'ratio', def: '0.3', min: 0, max: 0.5 },
    { id: 'H', label: 'Depth to hard layer', symbol: 'H', q: 'length', def: '', optional: true, above: 0, showIf: { shape: 'rectangle' }, help: 'Optional. Leave blank for deep soil.' },
  ],
  formula: 's = q B′ (1 − ν²)/E · m Is,  Is = F₁ + (1 − 2ν)/(1 − ν) F₂\nCentre: B′ = B/2, m = 4.  Corner: B′ = B, m = 1',
  assumptions: ['One constant modulus throughout the soil.', 'The footing sits at the surface; the benefit of embedment is ignored.', 'For a rigid rectangle, settlement is taken as 93% of the flexible centre value.'],
  sources: ['Steinbrenner (1934)', 'Bowles, Foundation Analysis and Design', 'Poulos & Davis (1974)'],
  compute({ shape, q0, B, L, E, nu, H }) {
    const m = q0.times(one.minus(nu.pow(2))).div(E);
    const r = (label, symbol, value, primary) => ({ label, symbol, q: 'settlement', value, primary });
    if (shape === 'circle') {
      const centre = m.times(B);
      return {
        results: [r('Settlement at the centre, flexible', 's', centre, true), r('Settlement at the edge, flexible', 'se', centre.times(2).div(Big.PI)), r('Average settlement, flexible', 'savg', centre.times(8).div(Big.PI.times(3))), r('Settlement of a rigid footing', 'sr', centre.times(Big.PI).div(4))],
        working: [{ label: 'Centre', symbol: 's', formula: 'q B (1 − ν²)/E', q: 'settlement', value: centre }],
      };
    }
    const Ic = cornerSettlement(B.div(2), L.div(2), nu, H).times(4);
    const Ie = cornerSettlement(B, L, nu, H);
    const centre = m.times(Ic);
    return {
      results: [r('Settlement at the centre, flexible', 's', centre, true), r('Settlement at a corner, flexible', 'sc', m.times(Ie)), r('Settlement of a rigid footing', 'sr', centre.times('0.93'))],
      working: [
        { label: 'Shape and depth factor, centre', symbol: 'I', formula: 's E / (q B (1 − ν²))', q: 'ratio', value: Ic.div(B) },
        { label: 'Shape and depth factor, corner', symbol: 'I', formula: 'sc E / (q B (1 − ν²))', q: 'ratio', value: Ie.div(B) },
      ],
    };
  },
};

/** Terzaghi's average degree of consolidation (0 to 1) and its slope at time factor T. */
function consolidation(T) {
  if (T.lte(0)) return { U: zero, dU: zero };
  // Below this the neglected terms are smaller than e^(-1/T) < 1e-86.
  if (T.lt('0.005')) {
    const U = T.times(4).div(Big.PI).sqrt();
    return { U, dU: U.div(T.times(2)) };
  }
  let sum = zero, slope = zero;
  for (let i = 0; i < 200; i++) {
    const M2 = Big.PI.times(2 * i + 1).div(2).pow(2);
    const e = M2.times(T).neg().exp();
    sum = sum.plus(e.times(2).div(M2));
    slope = slope.plus(e.times(2));
    if (e.lt('1e-78')) break;
  }
  return { U: one.minus(sum), dU: slope };
}
/** The same degree of consolidation in ordinary precision, for the chart. */
function chartU(T) {
  if (T < 0.005) return Math.sqrt(4 * T / Math.PI);
  let sum = 0;
  for (let i = 0; i < 40; i++) {
    const M2 = (Math.PI * (2 * i + 1) / 2) ** 2;
    sum += 2 / M2 * Math.exp(-M2 * T);
  }
  return 1 - sum;
}
function timeFactor(U) {
  let T = new Big(U < 0.6 ? Math.PI / 4 * U * U : -0.933 * Math.log10(1 - U) - 0.085);
  for (let i = 0; i < 12; i++) {
    const c = consolidation(T);
    const step = c.U.minus(U).div(c.dU);
    T = T.minus(step);
    if (step.abs().lt('1e-70')) break;
  }
  return T;
}
const T50 = timeFactor(0.5), T90 = timeFactor(0.9);

const primary = {
  id: 'consolidation',
  title: 'Consolidation settlement',
  summary: 'Settlement of one clay layer when you know the added stress, and how it grows with time.',
  sketch: 'clay',
  fields: [
    { id: 'H', label: 'Clay thickness', symbol: 'H', q: 'length', def: '4', above: 0 },
    { id: 'e0', label: 'Initial void ratio', symbol: 'e₀', q: 'ratio', def: '0.9', above: 0 },
    { id: 'Cc', label: 'Compression index', symbol: 'Cc', q: 'ratio', def: '0.3', above: 0 },
    { id: 'Cr', label: 'Recompression index', symbol: 'Cr', q: 'ratio', def: '0.05', above: 0 },
    { id: 's0', label: 'Effective stress now, mid-layer', symbol: 'σ′₀', q: 'stress', def: '80', above: 0 },
    { id: 'sp', label: 'Preconsolidation pressure', symbol: 'σ′p', q: 'stress', def: '100', above: 0, help: 'Equal to the effective stress now for normally consolidated clay.' },
    { id: 'ds', label: 'Added stress, mid-layer', symbol: 'Δσ', q: 'stress', def: '60', above: 0 },
    { id: 'cv', label: 'Coefficient of consolidation', symbol: 'cv', q: 'cv', def: '2', above: 0 },
    { id: 'drain', label: 'Drainage', type: 'select', def: 'double', options: [{ value: 'double', label: 'Top and bottom' }, { value: 'single', label: 'One side only' }] },
    { id: 't', label: 'Time since loading', symbol: 't', q: 'time', def: '1', min: 0 },
  ],
  formula: 'S = H/(1 + e₀) [Cr log(σ′p/σ′₀) + Cc log((σ′₀ + Δσ)/σ′p)]\nU = 1 − Σ (2/M²) e^(−M² Tv),  M = π(2m + 1)/2,  Tv = cv t / Hd²',
  assumptions: ['Strain and drainage are vertical only.', 'The load is applied at once and stays constant.', 'Secondary compression is not included.'],
  sources: ['Terzaghi (1943)', 'Das, Principles of Geotechnical Engineering'],
  compute({ H, e0, Cc, Cr, s0, sp, ds, cv, drain, t }) {
    if (sp.lt(s0)) reject('sp', 'Cannot be less than the effective stress now.');
    if (Cr.gt(Cc)) reject('Cr', 'Cannot be greater than the compression index.');
    const s1 = s0.plus(ds);
    const k = H.div(e0.plus(1));
    const re = k.times(Cr).times(Big.min(s1, sp).div(s0).log(10));
    const virgin = s1.gt(sp) ? k.times(Cc).times(s1.div(sp).log(10)) : zero;
    const S = re.plus(virgin);
    const Hd = drain === 'double' ? H.div(2) : H;
    const toYears = Hd.pow(2).div(cv);
    const Tv = t.div(toYears);
    const { U } = consolidation(Tv);
    const end = Math.max(t.toNumber() * 1.3, toYears.toNumber() * 1.13);
    const curve = Array.from({ length: 61 }, (_, i) => end * (i / 60) ** 2)
      .map((x) => [x, S.toNumber() * chartU(x / toYears.toNumber())]);
    return {
      results: [
        { label: 'Final settlement', symbol: 'S', q: 'settlement', value: S, primary: true },
        { label: 'Settlement at the given time', symbol: 'S(t)', q: 'settlement', value: S.times(U) },
        { label: 'Average consolidation at the given time', symbol: 'U', q: 'percent', value: U.times(100) },
        { label: 'Time to 50%', symbol: 't₅₀', q: 'time', value: T50.times(toYears) },
        { label: 'Time to 90%', symbol: 't₉₀', q: 'time', value: T90.times(toYears) },
      ],
      working: [
        { label: 'Final effective stress', symbol: 'σ′₁', formula: 'σ′₀ + Δσ', q: 'stress', value: s1 },
        { label: 'Recompression part', symbol: 'Sr', formula: 'H/(1 + e₀) Cr log(min(σ′₁, σ′p)/σ′₀)', q: 'settlement', value: re },
        { label: 'Virgin compression part', symbol: 'Sc', formula: 'H/(1 + e₀) Cc log(σ′₁/σ′p)', q: 'settlement', value: virgin },
        { label: 'Drainage path', symbol: 'Hd', formula: drain === 'double' ? 'H/2' : 'H', q: 'length', value: Hd },
        { label: 'Time factor', symbol: 'Tv', formula: 'cv t / Hd²', q: 'ratio', value: Tv },
      ],
      charts: [{
        type: 'xy', title: 'Settlement with time', subtitle: 'Average over the layer',
        x: { label: 'Time', q: 'time' }, y: { label: 'Settlement', q: 'settlement', down: true },
        series: [{ name: 'Settlement', points: curve }],
        marker: { x: t.toNumber(), y: S.times(U).toNumber(), label: 'Given time' },
      }],
    };
  },
};

const pile = {
  id: 'pile-capacity',
  title: 'Single pile capacity',
  summary: 'Shaft and base resistance of one pile through layers of clay and sand.',
  sketch: 'pile',
  fields: [
    { id: 'section', label: 'Pile section', type: 'select', def: 'round', options: [{ value: 'round', label: 'Round' }, { value: 'square', label: 'Square' }] },
    { id: 'D', label: 'Diameter or side', symbol: 'D', q: 'length', def: '0.6', above: 0 },
    { id: 'L', label: 'Embedded length', symbol: 'L', q: 'length', def: '15', above: 0 },
    {
      id: 'layers', label: 'Soil layers, from the surface down', type: 'table', rowName: 'layer',
      columns: [
        { id: 'soil', label: 'Soil', type: 'select', def: 'clay', options: [{ value: 'clay', label: 'Clay' }, { value: 'sand', label: 'Sand' }] },
        { id: 'h', label: 'Thickness', q: 'length', def: '5', above: 0 },
        { id: 'g', label: 'Unit weight above water', q: 'unitWeight', def: '18', above: 0 },
        { id: 'gsat', label: 'Unit weight below water', q: 'unitWeight', def: '20', above: 0 },
        { id: 'cu', label: 'Undrained strength', q: 'stress', def: '50', above: 0, showIf: { soil: 'clay' } },
        { id: 'phi', label: 'Friction angle', q: 'angle', def: '32', above: 0, max: 45, showIf: { soil: 'sand' } },
      ],
      def: [
        { soil: 'clay', h: '8', g: '18', gsat: '18.5', cu: '45', phi: '' },
        { soil: 'sand', h: '12', g: '19', gsat: '20', cu: '', phi: '33' },
      ],
    },
    waterDepth,
    { ...FS, def: '2.5' },
    WATER,
  ],
  formula: 'Qu = Σ fs As + qb Ab\nClay: fs = α cu, qb = 9 cu.  Sand: fs = (1 − sin φ) tan φ σ′v, qb = Nq σ′v',
  assumptions: [
    'α follows API RP 2A: ½ψ^−0.5 for ψ ≤ 1 and ½ψ^−0.25 above, at most 1, with ψ = cu/σ′v.',
    'Shaft friction in sand assumes a normally consolidated, bored pile.',
    'Nq is the shallow-footing value, which is cautious. No limiting base pressure is applied, so check long piles in dense sand.',
    'Pile weight, group effects and downdrag are not included.',
  ],
  sources: ['API RP 2A-WSD', 'Burland (1973)', 'Skempton (1951)', 'Reissner (1924)'],
  compute({ section, D, L, layers, dw, FS: fs, gw }) {
    if (L.gt(totalThickness(layers))) reject('L', 'The pile is longer than the soil described. Add or thicken a layer.');
    layers.forEach((l, i) => { if (l.gsat.lte(gw)) reject(`layers.${i}.gsat`, 'Must be greater than the unit weight of water.'); });
    const round = section === 'round';
    const perimeter = round ? Big.PI.times(D) : D.times(4);
    const base = round ? Big.PI.times(D.pow(2)).div(4) : D.pow(2);
    const at = (z) => stressAt(layers, dw, gw, zero, z).eff;
    let top = zero, shaft = zero, tip;
    const working = [];
    layers.forEach((l, i) => {
      const bottom = Big.min(top.plus(l.h), L);
      if (bottom.lte(top)) return;
      // Split at the water table so the stress is linear within each piece.
      const cuts = dw.gt(top) && dw.lt(bottom) ? [top, dw, bottom] : [top, bottom];
      let sum = zero;
      for (let j = 1; j < cuts.length; j++) {
        const s = at(cuts[j - 1].plus(cuts[j]).div(2));
        let f;
        if (l.soil === 'clay') {
          const psi = l.cu.div(s);
          f = Big.min(one, psi.pow(psi.lte(1) ? '-0.5' : '-0.25').div(2)).times(l.cu);
        } else {
          const p = rad(l.phi);
          f = one.minus(p.sin()).times(p.tan()).times(s);
        }
        sum = sum.plus(f.times(cuts[j].minus(cuts[j - 1])).times(perimeter));
      }
      shaft = shaft.plus(sum);
      working.push({ label: `Shaft, layer ${i + 1} (${l.soil})`, symbol: `Qs,${i + 1}`, formula: `${l.soil === 'clay' ? 'α cu' : '(1 − sin φ) tan φ σ′v'} ${round ? 'π D' : '4 D'} h`, q: 'force', value: sum });
      tip = l;
      top = bottom;
    });
    const qb = tip.soil === 'clay' ? tip.cu.times(9) : factors(tip.phi).vesic.Nq.times(at(L));
    const Qb = qb.times(base), Qu = shaft.plus(Qb);
    working.push(
      { label: 'Effective stress at the tip', symbol: 'σ′v', formula: '', q: 'stress', value: at(L) },
      { label: 'Base pressure', symbol: 'qb', formula: tip.soil === 'clay' ? '9 cu' : 'Nq σ′v', q: 'stress', value: qb },
    );
    return {
      results: [
        { label: 'Allowable load', symbol: 'Qa', q: 'force', value: Qu.div(fs), primary: true },
        { label: 'Ultimate capacity', symbol: 'Qu', q: 'force', value: Qu },
        { label: 'Shaft resistance', symbol: 'Qs', q: 'force', value: shaft },
        { label: 'Base resistance', symbol: 'Qb', q: 'force', value: Qb },
        { label: 'Share carried by the base', symbol: 'Qb/Qu', q: 'percent', value: Qb.div(Qu).times(100) },
      ],
      working,
    };
  },
};

module.exports = { list: [bearing, elastic, primary, pile], factors, consolidation, chartU, timeFactor, cornerSettlement };
