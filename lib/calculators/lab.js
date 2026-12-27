'use strict';
const { Big, deg } = require('../num');
const { reject } = require('../engine');
const { consolidation, timeFactor, chartU } = require('./foundations');

const zero = new Big(0), one = new Big(1);
const sum = (list) => list.reduce((t, x) => t.plus(x), zero);

// ---- Shear strength ---------------------------------------------------------------
/** Best straight line y = a + b x, by least squares, and how well it fits. Never slopes down or starts below zero. */
function fit(xs, ys, field) {
  const n = xs.length;
  if (n < 2) reject(field, 'Add at least two tests, at different stresses.');
  const mx = sum(xs).div(n), my = sum(ys).div(n);
  const sxx = sum(xs.map((x) => x.minus(mx).pow(2)));
  if (sxx.isZero()) reject(field, 'The tests need different stresses to draw a line through them.');
  let b = sum(xs.map((x, i) => x.minus(mx).times(ys[i].minus(my)))).div(sxx), a = my.minus(b.times(mx)), forced = null;
  if (b.lte(0)) { b = zero; a = my; forced = 'flat'; } else if (a.lt(0)) { a = zero; b = sum(xs.map((x, i) => x.times(ys[i]))).div(sum(xs.map((x) => x.pow(2)))); forced = 'origin'; }
  const total = sum(ys.map((y) => y.minus(my).pow(2)));
  const miss = sum(ys.map((y, i) => y.minus(a).minus(b.times(xs[i])).pow(2)));
  return { a, b, forced, r2: total.isZero() ? null : one.minus(miss.div(total)) };
}
const arch = (centre, radius) => Array.from({ length: 41 }, (_, i) => [centre - radius * Math.cos(Math.PI * i / 40), radius * Math.sin(Math.PI * i / 40)]);

const strength = {
  id: 'shear-strength', title: 'Shear strength from lab tests', sketch: 'mohr',
  summary: 'Cohesion and friction angle from direct shear or triaxial tests, by the Mohr-Coulomb line.',
  fields: [
    { id: 'test', label: 'Test', type: 'select', def: 'direct', options: [{ value: 'direct', label: 'Direct shear' }, { value: 'triaxial', label: 'Triaxial' }] },
    { id: 'shear', label: 'Direct shear tests', type: 'table', rowName: 'test', showIf: { test: 'direct' },
      columns: [
        { id: 'sn', label: 'Normal stress', q: 'stress', def: '100', above: 0 },
        { id: 'tau', label: 'Shear stress at failure', q: 'stress', def: '70', above: 0 },
      ],
      def: [{ sn: '50', tau: '41' }, { sn: '100', tau: '69' }, { sn: '200', tau: '128' }] },
    { id: 'cells', label: 'Triaxial tests', type: 'table', rowName: 'test', showIf: { test: 'triaxial' },
      columns: [
        { id: 's3', label: 'Cell pressure', q: 'stress', def: '100', min: 0 },
        { id: 'dev', label: 'Deviator stress at failure', q: 'stress', def: '200', above: 0 },
        { id: 'uf', label: 'Pore pressure at failure', q: 'stress', def: '0', optional: true },
      ],
      def: [{ s3: '100', dev: '215', uf: '0' }, { s3: '200', dev: '390', uf: '0' }, { s3: '300', dev: '570', uf: '0' }] },
  ],
  formula: 'τ = c′ + σ′ tan φ′\nTriaxial: (σ′₁ − σ′₃)/2 = c′ cos φ′ + [(σ′₁ + σ′₃)/2] sin φ′',
  assumptions: ['One straight line fits the whole stress range. Real envelopes curve, so test near the stresses on site.', 'With pore pressure left blank, the results are for total stress. That is right for drained tests, and gives the undrained strength for quick (UU) tests.', 'Direct shear tests are drained, and sheared slowly enough for water to escape.'],
  sources: ['Coulomb (1776)', 'Mohr (1900)', 'Lambe & Whitman (1969), Soil Mechanics', 'ASTM D3080; ASTM D4767; IS 2720 (Parts 11 to 13)'],
  compute({ test, shear, cells }) {
    let c, phi, line, working, series;
    if (test === 'direct') {
      line = fit(shear.map((t) => t.sn), shear.map((t) => t.tau), 'shear');
      c = line.a; phi = line.b.atan();
      working = [{ label: 'Slope of the line', symbol: 'tan φ′', q: 'ratio', value: line.b }];
      series = { name: 'Tests', style: 'points', points: shear.map((t) => [t.sn.toNumber(), t.tau.toNumber()]) };
    } else {
      const rows = cells.map((t, i) => {
        const s3 = t.s3.minus(t.uf ?? 0);
        if (s3.lt(0)) reject(`cells.${i}.uf`, 'Cannot be more than the cell pressure.');
        return { r: t.dev.div(2), p: s3.plus(t.dev.div(2)) };
      });
      line = fit(rows.map((t) => t.p), rows.map((t) => t.r), 'cells');
      if (line.b.gte(1)) reject('cells', 'These tests give no possible friction angle. Check the stresses.');
      phi = line.b.asin(); c = line.a.div(phi.cos());
      working = [{ label: 'Slope of the line through the tops of the circles', symbol: 'sin φ′', q: 'ratio', value: line.b }, { label: 'Where that line starts', symbol: 'a', formula: 'c′ cos φ′', q: 'stress', value: line.a },
        ...rows.map((t, i) => ({ label: `Test ${i + 1}, middle of circle`, symbol: `p${i + 1}`, formula: '(σ′₁ + σ′₃)/2', q: 'stress', value: t.p }))];
      // One path: over each circle, then back along the axis to the start of the next.
      series = { name: 'Mohr circles', style: 'outline', points: rows.flatMap((t) => arch(t.p.toNumber(), t.r.toNumber())) };
    }
    const end = Math.max(...series.points.map((p) => p[0])) * 1.05, notes = [];
    if (line.forced === 'flat') notes.push('Strength does not rise with stress in these tests, so the friction angle is taken as 0 and the cohesion as the average strength.');
    if (line.forced === 'origin') notes.push('The best line would give a negative cohesion, so it was drawn through zero instead.');
    if ((shear ?? cells).length === 2) notes.push('Two tests always fit a line exactly. Add a third to see whether the soil follows it.');
    return {
      results: [
        { label: 'Friction angle', symbol: 'φ′', q: 'angle', value: deg(phi), primary: true },
        { label: 'Cohesion', symbol: 'c′', q: 'stress', value: c },
        ...(line.r2 ? [{ label: 'Fit of the line, where 1 is perfect', symbol: 'R²', q: 'ratio', value: line.r2 }] : []),
      ],
      working, notes,
      charts: [{
        type: 'xy', title: 'Strength line', subtitle: 'Same scale both ways', equal: true,
        x: { label: 'Normal stress', q: 'stress' }, y: { label: 'Shear stress', q: 'stress' },
        series: [{ name: 'Strength line', points: Array.from({ length: 13 }, (_, i) => end * i / 12).map((x) => [x, c.toNumber() + x * phi.tan().toNumber()]) }, series],
      }],
    };
  },
};

// ---- Classification ------------------------------------------------------------------
const NAMES = {
  GW: 'Well-graded gravel', GP: 'Poorly graded gravel', GM: 'Silty gravel', GC: 'Clayey gravel', 'GC-GM': 'Silty, clayey gravel',
  SW: 'Well-graded sand', SP: 'Poorly graded sand', SM: 'Silty sand', SC: 'Clayey sand', 'SC-SM': 'Silty, clayey sand',
  CL: 'Lean clay', ML: 'Silt', 'CL-ML': 'Silty clay', CH: 'Fat clay', MH: 'Elastic silt',
};
/** Behaviour of the fines from the plasticity chart. `clay` is null on the border between silt and clay. */
function fines(LL, PI) {
  if (!LL) return { symbol: 'ML', clay: false };
  const above = PI.gte(LL.minus(20).times('0.73'));
  if (LL.gte(50)) return above ? { symbol: 'CH', clay: true } : { symbol: 'MH', clay: false };
  if (above && PI.gt(7)) return { symbol: 'CL', clay: true };
  if (above && PI.gte(4)) return { symbol: 'CL-ML', clay: null };
  return { symbol: 'ML', clay: false };
}

const classification = {
  id: 'soil-classification', title: 'Soil classification', sketch: 'sieve',
  summary: 'Group symbol from a sieve test and plasticity limits, by the Unified (USCS) and Indian (IS 1498) systems.',
  fields: [
    { id: 'sieves', label: 'Sieve results', type: 'table', rowName: 'sieve',
      columns: [
        { id: 'd', label: 'Opening', q: 'grain', def: '1', above: 0, max: 300 },
        { id: 'p', label: 'Passing', q: 'percent', def: '50', min: 0, max: 100 },
      ],
      def: [{ d: '20', p: '100' }, { d: '4.75', p: '88' }, { d: '2', p: '70' }, { d: '0.425', p: '34' }, { d: '0.15', p: '12' }, { d: '0.075', p: '4' }] },
    { id: 'LL', label: 'Liquid limit', q: 'percent', def: '', above: 0, max: 500, optional: true },
    { id: 'PL', label: 'Plastic limit', q: 'percent', def: '', above: 0, max: 500, optional: true },
  ],
  formula: 'Cu = D₆₀/D₁₀,  Cc = D₃₀²/(D₁₀ D₆₀),  PI = LL − PL\nA-line: PI = 0.73 (LL − 20)',
  assumptions: ['Mineral soil. Peat and organic clay or silt need a different check.', 'Sizes between sieves are read from a straight line on the usual log scale.', 'The Indian symbol uses I for liquid limits from 35 to 50%, where the Unified system has only L.'],
  sources: ['Casagrande (1948)', 'ASTM D2487, Unified Soil Classification System', 'IS 1498:1970, Classification of soils for engineering purposes'],
  compute({ sieves, LL, PL }) {
    const rows = sieves.map((s, i) => ({ ...s, i })).sort((a, b) => b.d.cmp(a.d));
    rows.forEach((r, k) => {
      const above = rows[k - 1];
      if (above?.d.eq(r.d)) reject(`sieves.${r.i}.d`, 'This opening is listed twice.');
      if (above && r.p.gt(above.p)) reject(`sieves.${r.i}.p`, 'Cannot be more than passes a larger opening.');
    });
    if (!rows[0].p.eq(100)) reject(`sieves.${rows[0].i}.p`, 'Start with an opening that everything passes, at 100%.');
    const last = rows.at(-1);
    if (last.d.gt('0.075')) reject('sieves', 'Add the 0.075 mm sieve. It separates sand from fines.');
    if (!LL !== !PL) reject(LL ? 'PL' : 'LL', 'Enter both limits, or leave both blank for soil that is not plastic.');
    if (LL && PL.gt(LL)) reject('PL', 'Cannot be more than the liquid limit.');

    const passing = (d) => {
      if (rows[0].d.lte(d)) return rows[0].p;
      const k = rows.findIndex((r) => r.d.lte(d)), [a, b] = [rows[k - 1], rows[k]];
      return b.p.plus(a.p.minus(b.p).times(new Big(d).div(b.d).ln()).div(a.d.div(b.d).ln()));
    };
    const size = (p) => {
      if (last.p.gt(p)) return null;
      const k = rows.findIndex((r) => r.p.lte(p)), b = rows[k], a = rows[k - 1];
      return b.p.eq(p) ? b.d : b.d.times(a.d.div(b.d).pow(new Big(p).minus(b.p).div(a.p.minus(b.p))));
    };
    const F = passing('0.075'), P4 = passing('4.75'), gravel = new Big(100).minus(P4), sand = P4.minus(F);
    const [D10, D30, D60] = [10, 30, 60].map(size);
    const Cu = D10 && D60 && D60.div(D10), Cc = D10 && D30 && D60 && D30.pow(2).div(D10.times(D60));
    const PI = LL && LL.minus(PL), plastic = fines(LL, PI), notes = [];

    let symbol, name;
    if (F.gte(50)) { symbol = plastic.symbol; name = NAMES[symbol]; } else {
      const first = gravel.gt(new Big(100).minus(F).div(2)) ? 'G' : 'S';
      const withFines = plastic.clay === null ? `${first}C-${first}M` : `${first}${plastic.clay ? 'C' : 'M'}`;
      if (F.gt(12)) { symbol = withFines; name = NAMES[symbol]; } else {
        if (!Cu || !Cc) reject('sieves', 'Add a finer size, down to where 10% or less passes. The grading of this soil depends on it.');
        const good = `${first}${Cu.gte(first === 'G' ? 4 : 6) && Cc.gte(1) && Cc.lte(3) ? 'W' : 'P'}`;
        const clay = plastic.clay !== false;
        symbol = F.lt(5) ? good : `${good}-${first}${clay ? 'C' : 'M'}`;
        name = F.lt(5) ? NAMES[good] : `${NAMES[good]} with ${clay ? 'clay' : 'silt'}`;
      }
    }
    if (!LL && F.gte(5)) notes.push('Both limits are blank, so the fines are taken as silt that is not plastic. Enter the limits if the soil can be rolled into threads.');
    // At exactly 50% the Unified system says high and the Indian system intermediate.
    const indian = F.gte(50) && LL && LL.gte(35) && LL.lte(50) ? symbol.replace(/[LH]/g, 'I') : symbol;
    const pct = (label, value) => ({ label, symbol: '', q: 'percent', value });
    const charts = [{
      type: 'xy', title: 'Grading curve', subtitle: 'Share of the soil finer than each size', dots: true,
      x: { label: 'Grain size', q: 'grain', log: true }, y: { label: 'Finer', q: 'percent' },
      series: [{ name: 'Finer', points: [...rows].reverse().map((r) => [r.d.toNumber(), r.p.toNumber()]) }],
      reference: { x: 0.075, label: '0.075 mm' },
    }];
    if (LL) {
      const end = Math.max(100, LL.toNumber() * 1.1);
      charts.push({
        type: 'xy', title: 'Plasticity chart', subtitle: 'Clay plots above the A-line, silt below it',
        x: { label: 'Liquid limit', q: 'percent' }, y: { label: 'Plasticity index', q: 'percent' },
        series: [{ name: 'A-line', points: [[20, 0], [end, 0.73 * (end - 20)]] }],
        reference: { x: 50, label: 'LL 50' }, marker: { x: LL.toNumber(), y: PI.toNumber(), label: 'This soil' },
      });
    }
    return {
      results: [
        { label: 'Unified group', symbol: '', value: symbol, primary: true }, { label: 'Name', symbol: '', value: name }, { label: 'Indian Standard group', symbol: '', value: indian },
        pct('Gravel', gravel), pct('Sand', sand), pct('Fines, silt and clay', F),
        ...(Cu ? [{ label: 'Uniformity coefficient', symbol: 'Cu', formula: 'D₆₀/D₁₀', q: 'ratio', value: Cu }] : []),
        ...(Cc ? [{ label: 'Curvature coefficient', symbol: 'Cc', formula: 'D₃₀²/(D₁₀ D₆₀)', q: 'ratio', value: Cc }] : []),
        ...(PI ? [{ label: 'Plasticity index', symbol: '', formula: 'LL − PL', q: 'percent', value: PI }] : []),
      ],
      working: [
        ...[['D₁₀', D10, 10], ['D₃₀', D30, 30], ['D₆₀', D60, 60]].filter(([, v]) => v).map(([s, v, p]) => ({ label: `Size that ${p}% is finer than`, symbol: s, q: 'grain', value: v })),
        ...(LL ? [{ label: 'A-line at this liquid limit', symbol: '', formula: '0.73 (LL − 20)', q: 'percent', value: LL.minus(20).times('0.73') }] : []),
      ],
      notes, charts,
    };
  },
};

// ---- Vertical drains ------------------------------------------------------------------------
const drains = {
  id: 'vertical-drains', title: 'Vertical drains', sketch: 'drains',
  summary: 'How much faster clay settles with wick drains, for a given spacing.',
  fields: [
    { id: 'pattern', label: 'Pattern', type: 'select', def: 'triangle', options: [{ value: 'triangle', label: 'Triangles' }, { value: 'square', label: 'Squares' }] },
    { id: 's', label: 'Drain spacing', symbol: 's', q: 'length', def: '1.5', above: 0 },
    { id: 'w', label: 'Drain width', symbol: 'w', q: 'settlement', def: '100', above: 0 },
    { id: 'td', label: 'Drain thickness', symbol: 'td', q: 'settlement', def: '4', above: 0 },
    { id: 'H', label: 'Clay thickness', symbol: 'H', q: 'length', def: '10', above: 0 },
    { id: 'drain', label: 'Drainage at the clay faces', type: 'select', def: 'double', options: [{ value: 'double', label: 'Top and bottom' }, { value: 'single', label: 'One side only' }] },
    { id: 'cv', label: 'Vertical coefficient of consolidation', symbol: 'cv', q: 'cv', def: '1.5', above: 0 },
    { id: 'ch', label: 'Horizontal coefficient of consolidation', symbol: 'ch', q: 'cv', def: '3', above: 0 },
    { id: 'sr', label: 'Smear zone size, in drain diameters', symbol: 'ds/dw', q: 'ratio', def: '2.5', min: 1, max: 10 },
    { id: 'kr', label: 'Permeability of clay over smeared clay', symbol: 'kh/ks', q: 'ratio', def: '2', min: 1, max: 50 },
    { id: 't', label: 'Time since loading', symbol: 't', q: 'time', def: '0.5', above: 0 },
  ],
  formula: 'U = 1 − (1 − Uv)(1 − Ur),  Ur = 1 − e^(−8 Th/μ),  Th = ch t/de²\nμ = ln(n/S) + (kh/ks) ln S − 0.75,  n = de/dw,  S = ds/dw,  dw = 2(w + td)/π',
  assumptions: ['The drains run through the full depth of the clay.', 'Water moves freely up the drain. Very long or kinked drains can be slower.', 'The load is applied at once and stays constant.', 'Settlement after the pore pressure has gone (creep) is not included.'],
  sources: ['Barron (1948)', 'Hansbo (1979, 1981)', 'Carrillo (1942)', 'Terzaghi (1943)'],
  compute({ pattern, s, w, td, H, drain, cv, ch, sr, kr, t }) {
    const dw = w.plus(td).times(2).div(Big.PI);
    const de = s.times((pattern === 'triangle' ? new Big(3).sqrt().times(2) : new Big(4)).div(Big.PI).sqrt());
    const n = de.div(dw);
    const mu = n.div(sr).ln().plus(kr.times(sr.ln())).minus('0.75');
    if (n.lte(sr.times('1.5')) || mu.lte('0.1')) reject('s', 'Too close for this method. Use a wider spacing.');
    const Hd = drain === 'double' ? H.div(2) : H;
    const vertical = cv.div(Hd.pow(2)), radial = ch.times(8).div(de.pow(2).times(mu)); // both per year
    const Uv = consolidation(vertical.times(t)).U, left = radial.times(t).neg().exp();
    const U = one.minus(one.minus(Uv).times(left));
    // Newton's method on the logarithm, which is almost a straight line. Drains alone give a time that is too long.
    const ln10 = new Big(10).ln();
    let t90 = ln10.div(radial);
    for (let k = 0; k < 60; k++) {
      const v = consolidation(vertical.times(t90)), over = radial.times(t90).minus(one.minus(v.U).ln()).minus(ln10);
      const next = Big.max(t90.div(100), t90.minus(over.div(radial.plus(v.dU.times(vertical).div(one.minus(v.U))))));
      const change = next.minus(t90).abs();
      t90 = next;
      if (change.lt(t90.times('1e-50'))) break;
    }
    const alone = timeFactor(0.9).div(vertical);
    const [a, b] = [vertical.toNumber(), radial.toNumber()], end = Math.max(t.toNumber(), t90.toNumber()) * 1.3;
    const times = Array.from({ length: 61 }, (_, i) => end * (i / 60) ** 2);
    return {
      results: [
        { label: 'Consolidation at the given time', symbol: 'U', q: 'percent', value: U.times(100), primary: true },
        { label: 'Without drains, at the same time', symbol: 'Uv', q: 'percent', value: Uv.times(100) },
        { label: 'Time to 90% with drains', symbol: 't₉₀', q: 'time', value: t90 },
        { label: 'Time to 90% without drains', symbol: '', q: 'time', value: alone },
      ],
      working: [
        { label: 'Drain diameter, as a round drain', symbol: 'dw', formula: '2(w + td)/π', q: 'settlement', value: dw },
        { label: 'Clay column served by one drain', symbol: 'de', formula: pattern === 'triangle' ? '1.050 s' : '1.128 s', q: 'length', value: de },
        { label: 'Spacing ratio', symbol: 'n', formula: 'de/dw', q: 'ratio', value: n },
        { label: 'Spacing and smear factor', symbol: 'μ', formula: 'ln(n/S) + (kh/ks) ln S − 0.75', q: 'ratio', value: mu },
        { label: 'Consolidation from flow to the drains', symbol: 'Ur', formula: '1 − e^(−8 Th/μ)', q: 'percent', value: one.minus(left).times(100) },
      ],
      notes: n.lt(10) ? ['The drains are very close together. The simple factor used here is less exact below a spacing ratio of about 10.'] : [],
      charts: [{
        type: 'xy', title: 'Consolidation with time', subtitle: 'Average over the clay',
        x: { label: 'Time', q: 'time' }, y: { label: 'Consolidation', q: 'percent', down: true },
        series: [{ name: 'With drains', points: times.map((x) => [x, 100 * (1 - (1 - chartU(a * x)) * Math.exp(-b * x))]) }, { name: 'Without drains', points: times.map((x) => [x, 100 * chartU(a * x)]) }],
        marker: { x: t.toNumber(), y: U.times(100).toNumber(), label: 'Given time' },
      }],
    };
  },
};

module.exports = { strength, classification, drains, fines };
