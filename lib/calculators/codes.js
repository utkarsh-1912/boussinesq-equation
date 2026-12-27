'use strict';
const { Big, rad } = require('../num');
const { reject } = require('../engine');
const { WATER, waterDepth } = require('./shared');

const one = new Big(1), zero = new Big(0), big = (v) => new Big(v);

// Eurocode 7, recommended values: [name, permanent load, variable load, on tan phi and c, on undrained strength, on resistance].
const EC7 = {
  'ec7-1': [['Combination 1', '1.35', '1.5', '1', '1', '1'], ['Combination 2', '1', '1.3', '1.25', '1.4', '1']],
  'ec7-2': [['Design', '1.35', '1.5', '1', '1', '1.4']],
  'ec7-3': [['Design', '1.35', '1.5', '1.25', '1.4', '1']],
};
const CODES = [['ec7-1', 'Eurocode 7, Design Approach 1'], ['ec7-2', 'Eurocode 7, Design Approach 2'], ['ec7-3', 'Eurocode 7, Design Approach 3'], ['is', 'Indian Standard IS 6403'], ['aashto', 'AASHTO LRFD']];

const nq = (tan) => { const k = tan.plus(tan.pow(2).plus(1).sqrt()).pow(2); return { Kp: k, Nq: Big.PI.times(tan).exp().times(k) }; };

/** Resistance in kPa on the base for one set of soil values. Each code has its own shape and depth factors. */
function resist(code, { c, tan, ratio, B, D, q, qTotal, uplift, below }) {
  const soft = tan.isZero(), { Kp, Nq } = nq(tan), Nc = soft ? Big.PI.plus(2) : Nq.minus(1).div(tan);
  if (code.startsWith('ec7')) {
    if (soft) { const sc = ratio.times('0.2').plus(1); return { p: Nc.times(c).times(sc).plus(qTotal), Nc, Nq: one, Ng: zero }; }
    const sin = tan.div(tan.pow(2).plus(1).sqrt()), sq = ratio.times(sin).plus(1), sg = one.minus(ratio.times('0.3')), sc = sq.times(Nq).minus(1).div(Nq.minus(1)), Ng = Nq.minus(1).times(tan).times(2);
    return { p: c.times(Nc).times(sc).plus(q.times(Nq).times(sq)).plus(below.times(B).times(Ng).times(sg).div(2)).plus(uplift), Nc, Nq, Ng };
  }
  const Ng = Nq.plus(1).times(tan).times(2);
  if (code === 'aashto') {
    const sc = soft ? ratio.div(5).plus(1) : ratio.times(Nq).div(Nc).plus(1), sq = ratio.times(tan).plus(1), sg = one.minus(ratio.times('0.4'));
    return { p: c.times(Nc).times(sc).plus(q.times(Nq).times(sq)).plus(below.times(B).times(Ng).times(sg).div(2)), Nc, Nq, Ng };
  }
  const square = ratio.eq(1), sc = square ? big('1.3') : ratio.times('0.2').plus(1), sq = square ? big('1.2') : sc, sg = one.minus(ratio.times(square ? '0.2' : '0.4'));
  const lean = D.div(B).times(Kp.sqrt()), dc = lean.times('0.2').plus(1), dq = tan.gt(rad(10).tan()) ? lean.times('0.1').plus(1) : one;
  // The net pressure at failure: what the ground carries beyond the soil that was dug out.
  return { p: c.times(Nc).times(sc).times(dc).plus(q.times(Nq.minus(1)).times(sq).times(dq)).plus(below.times(B).times(Ng).times(sg).times(dq).div(2)), Nc, Nq, Ng };
}

const footing = {
  id: 'footing-code', title: 'Footing check to a design code', sketch: 'footing',
  summary: 'Bearing check of a pad footing with the factors of Eurocode 7, IS 6403 or AASHTO LRFD.',
  fields: [
    { id: 'code', label: 'Design code', type: 'select', def: 'ec7-1', options: CODES.map(([value, label]) => ({ value, label })) },
    { id: 'G', label: 'Permanent load', symbol: 'G', q: 'force', def: '600', above: 0 },
    { id: 'Qv', label: 'Variable load', symbol: 'Q', q: 'force', def: '250', min: 0 },
    { id: 'B', label: 'Width', symbol: 'B', q: 'length', def: '2', above: 0 },
    { id: 'L', label: 'Length', symbol: 'L', q: 'length', def: '2.5', above: 0 },
    { id: 'D', label: 'Founding depth', symbol: 'D', q: 'length', def: '1.2', min: 0 },
    { id: 'c', label: 'Cohesion', symbol: 'c', q: 'stress', def: '5', min: 0 },
    { id: 'phi', label: 'Friction angle', symbol: 'φ', q: 'angle', def: '28', min: 0, max: 45 },
    { id: 'g', label: 'Unit weight above water', symbol: 'γ', q: 'unitWeight', def: '18', above: 0 },
    { id: 'gsat', label: 'Unit weight below water', symbol: 'γsat', q: 'unitWeight', def: '20', above: 0 },
    { ...waterDepth, def: '4' },
    { id: 'FS', label: 'Factor of safety', symbol: 'FS', q: 'ratio', def: '3', min: 1, showIf: { code: 'is' } },
    WATER,
  ],
  formula: 'Share of resistance used = design load / design resistance ≤ 1',
  assumptions: [
    'Vertical load through the middle of the footing. The loads include the weight of the footing and the soil on it.',
    'A friction angle of 0 means quick loading on clay, with the undrained strength entered as cohesion.',
    'Eurocode 7 uses the recommended partial factors and the bearing formula of EN 1997-1:2004, Annex D. Your National Annex may set other values.',
    'IS 6403 uses unfactored loads and one factor of safety on the net failure pressure, for general shear.',
    'AASHTO uses the Strength I load factors of 1.25 and 1.75, and a resistance factor of 0.45. No extra strength is taken for depth.',
    'Settlement, sliding and the concrete are not checked. The codes ask for those too.',
  ],
  sources: ['EN 1997-1:2004, Annexes A and D', 'IS 6403:1981', 'AASHTO LRFD Bridge Design Specifications, Section 10.6'],
  compute({ code, G, Qv, B: b, L: l, D, c, phi, g, gsat, dw, FS, gw }) {
    if (gsat.lte(gw)) reject('gsat', 'Must be greater than the unit weight of water.');
    if (c.isZero() && phi.isZero()) reject('phi', 'Enter a friction angle or a cohesion.');
    const B = Big.min(b, l), L = Big.max(b, l), A = B.times(L), ratio = B.div(L), wet = Big.max(zero, D.minus(dw)), dry = D.minus(wet), sub = gsat.minus(gw);
    const uplift = wet.times(gw), q = dry.times(g).plus(wet.times(sub)), qTotal = q.plus(uplift);
    const reach = Big.min(one, Big.max(zero, dw.minus(D).div(B)));
    const below = sub.plus(reach.times(g.minus(sub)));
    const tan = rad(phi).tan(), soft = phi.isZero(), base = { ratio, B, D, q, qTotal, uplift, below };
    let cases;
    if (code === 'is') {
      const r = resist(code, { ...base, c, tan });
      cases = [{ name: 'Safe load', load: G.plus(Qv), able: r.p.div(FS).plus(qTotal).times(A), r, c, tan }];
    } else if (code === 'aashto') {
      const r = resist(code, { ...base, c, tan });
      cases = [{ name: 'Strength I', load: G.times('1.25').plus(Qv.times('1.75')), able: r.p.times('0.45').times(A), r, c, tan }];
    } else {
      cases = EC7[code].map(([name, fg, fq, fm, fu, fr]) => {
        const cd = c.div(soft ? fu : fm), td = tan.div(fm), r = resist(code, { ...base, c: cd, tan: td });
        return { name, load: G.times(fg).plus(Qv.times(fq)), able: r.p.times(A).div(fr), r, c: cd, tan: td };
      });
    }
    const used = (k) => k.load.div(k.able), worst = cases.reduce((a, k) => (used(k).gt(used(a)) ? k : a)), several = cases.length > 1;
    const tag = (k, text) => (several ? `${k.name}, ${text}` : text[0].toUpperCase() + text.slice(1));
    return {
      results: [
        { label: 'Share of resistance used', symbol: 'Λ', q: 'percent', value: used(worst).times(100), primary: true, check: { max: 100 } },
        ...(several ? [{ label: 'Governed by', symbol: '', value: worst.name }] : []),
        ...cases.flatMap((k) => [{ label: tag(k, 'design load'), symbol: 'Ed', q: 'force', value: k.load }, { label: tag(k, code === 'is' ? 'safe load' : 'design resistance'), symbol: 'Rd', q: 'force', value: k.able }]),
      ],
      working: [
        { label: 'Effective overburden at founding level', symbol: 'q', q: 'stress', value: q },
        { label: 'Unit weight used below the footing', symbol: 'γ', q: 'unitWeight', value: below },
        ...cases.flatMap((k) => [
          { label: tag(k, 'cohesion used'), symbol: 'cd', q: 'stress', value: k.c },
          { label: tag(k, 'tan φ used'), symbol: '', q: 'ratio', value: k.tan },
          { label: tag(k, 'cohesion factor'), symbol: 'Nc', q: 'ratio', value: k.r.Nc },
          { label: tag(k, 'overburden factor'), symbol: 'Nq', q: 'ratio', value: k.r.Nq },
          { label: tag(k, 'self-weight factor'), symbol: 'Nγ', q: 'ratio', value: k.r.Ng },
          { label: tag(k, code === 'is' ? 'net failure pressure' : 'resistance before its factor'), symbol: 'R/A', q: 'stress', value: k.r.p },
        ]),
      ],
      notes: used(worst).gt(1) ? ['The footing is too small for this load by the chosen code.'] : [],
    };
  },
};

module.exports = { footing };
