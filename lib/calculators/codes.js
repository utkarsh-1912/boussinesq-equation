'use strict';
const { Big, rad } = require('../num');
const { reject } = require('../engine');
const { WATER, waterDepth } = require('./shared');
const { list: shallow } = require('./foundations');
const design = require('./design');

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
    'Water counts down to 1.5 widths below the footing by AASHTO, and down to one width by the other codes.',
    'Settlement, sliding and the concrete are not checked. The codes ask for those too.',
  ],
  sources: ['EN 1997-1:2004, Annexes A and D', 'IS 6403:1981', 'AASHTO LRFD Bridge Design Specifications, Section 10.6'],
  compute({ code, G, Qv, B: b, L: l, D, c, phi, g, gsat, dw, FS, gw }) {
    if (gsat.lte(gw)) reject('gsat', 'Must be greater than the unit weight of water.');
    if (c.isZero() && phi.isZero()) reject('phi', 'Enter a friction angle or a cohesion.');
    const B = Big.min(b, l), L = Big.max(b, l), A = B.times(L), ratio = B.div(L), wet = Big.max(zero, D.minus(dw)), dry = D.minus(wet), sub = gsat.minus(gw);
    const uplift = wet.times(gw), q = dry.times(g).plus(wet.times(sub)), qTotal = q.plus(uplift);
    // Water weakens the ground down to one width below the footing, or 1.5 widths in AASHTO Table 10.6.3.1.2a-2.
    const reach = Big.min(one, Big.max(zero, dw.minus(D).div(code === 'aashto' ? B.times('1.5') : B)));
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

const field = (from, id, more) => ({ ...from.fields.find((f) => f.id === id), ...more });
const codeField = { id: 'code', label: 'Design code', type: 'select', def: 'ec7-1', options: CODES.map(([value, label]) => ({ value, label: value === 'is' ? 'Indian Standards' : label })) };
const less = (phi, f) => rad(phi).tan().div(f).atan().times(180).div(Big.PI);
const share = (label, value, more) => ({ label, symbol: 'Λ', q: 'percent', value: value.times(100), check: { max: 100 }, ...more });

// ---- Retaining wall ---------------------------------------------------------------
const plain = design.walls[0];
/** Load and strength factors: c weight of concrete, s of soil, p push of the soil, q of the surcharge, m on soil strength. */
const WALL = {
  'ec7-1': [
    { name: 'Combination 1', turn: { c: '0.9', s: '0.9', p: '1.1', q: '1.5', m: '1.25' }, slide: { c: 1, s: 1, p: '1.35', q: '1.5', m: 1, r: 1 }, bear: [{ c: 1, s: 1, p: '1.35', q: '1.5', m: 1, r: 1 }, { c: '1.35', s: '1.35', p: '1.35', q: '1.5', m: 1, r: 1 }] },
    { name: 'Combination 2', turn: { c: '0.9', s: '0.9', p: '1.1', q: '1.5', m: '1.25' }, slide: { c: 1, s: 1, p: 1, q: '1.3', m: '1.25', r: 1 }, bear: [{ c: 1, s: 1, p: 1, q: '1.3', m: '1.25', r: 1 }] },
  ],
  'ec7-2': [{ name: 'Design', turn: { c: '0.9', s: '0.9', p: '1.1', q: '1.5', m: '1.25' }, slide: { c: 1, s: 1, p: '1.35', q: '1.5', m: 1, r: '1.1' }, bear: [{ c: 1, s: 1, p: '1.35', q: '1.5', m: 1, r: '1.4' }, { c: '1.35', s: '1.35', p: '1.35', q: '1.5', m: 1, r: '1.4' }] }],
  'ec7-3': [{ name: 'Design', turn: { c: '0.9', s: '0.9', p: '1.1', q: '1.5', m: '1.25' }, slide: { c: 1, s: 1, p: 1, q: '1.3', m: '1.25', r: 1 }, bear: [{ c: 1, s: 1, p: 1, q: '1.3', m: '1.25', r: 1 }, { c: '1.35', s: 1, p: 1, q: '1.3', m: '1.25', r: 1 }] }],
  is: [{ name: 'Design', turn: { c: '0.9', s: '0.9', p: '1.2', q: '1.4', m: 1 }, slide: { c: '0.9', s: '0.9', p: 1, q: 1, m: 1, r: '1.4' }, bear: [{ c: 1, s: 1, p: 1, q: 1, m: 1, r: 1 }] }],
  aashto: [{ name: 'Strength I', turn: { c: '0.9', s: 1, p: '1.5', q: '1.75', m: 1 }, slide: { c: '0.9', s: 1, p: '1.5', q: '1.75', m: 1, r: 1 }, bear: [{ c: '1.25', s: '1.35', p: '1.5', q: '1.75', m: 1, r: big(1).div('0.55') }] }],
};
/** Strength of the ground under a long base with a leaning load, in kPa on the width that is pressed. */
function under(code, { c, phi, g, q, wide, V, P, FS }) {
  const tan = rad(phi).tan(), { Kp, Nq } = nq(tan), Nc = Nq.minus(1).div(tan), hold = V.plus(wide.times(c).div(tan)), lean = Big.max(zero, one.minus(P.div(hold)));
  if (code === 'is') {
    const a = P.div(V).atan().times(180).div(Big.PI), i1 = one.minus(a.div(90)).pow(2), i2 = Big.max(zero, one.minus(a.div(phi))).pow(2), Ng = Nq.plus(1).times(tan).times(2);
    return c.times(Nc).times(i1).plus(q.times(Nq.minus(1)).times(i1)).plus(g.times(wide).times(Ng).times(i2).div(2)).div(FS).plus(q);
  }
  const Ng = (code === 'aashto' ? Nq.plus(1) : Nq.minus(1)).times(tan).times(2), iq = lean.pow(2), ig = lean.pow(3), ic = iq.minus(one.minus(iq).div(Nc.times(tan)));
  return Big.max(zero, c.times(Nc).times(ic).plus(q.times(Nq).times(iq)).plus(g.times(wide).times(Ng).times(ig).div(2)));
}
const wall = {
  id: 'wall-code', title: 'Retaining wall check to a design code', sketch: 'wall',
  summary: 'Sliding, overturning and bearing of a cantilever wall with the factors of Eurocode 7, Indian Standards or AASHTO LRFD.',
  fields: [
    codeField, ...['H', 'B', 'toe', 'ts', 'tb', 'g', 'phi'].map((id) => field(plain, id, id === 'B' ? { def: '3.9' } : {})),
    { id: 'gf', label: 'Unit weight of the ground', symbol: 'γf', q: 'unitWeight', def: '19', above: 0 },
    { id: 'cf', label: 'Cohesion of the ground', symbol: 'cf', q: 'stress', def: '0', min: 0 },
    { id: 'phif', label: 'Friction angle of the ground', symbol: 'φf', q: 'angle', def: '34', above: 0, max: 45 },
    field(plain, 'db', { def: '26' }),
    { id: 'D', label: 'Soil cover over the underside, in front', symbol: 'D', q: 'length', def: '0.8', min: 0 },
    field(plain, 'beta'), field(plain, 'q0'),
    { id: 'FS', label: 'Factor of safety on bearing', symbol: 'FS', q: 'ratio', def: '2.5', min: 1, showIf: { code: 'is' } }, field(plain, 'gc'),
  ],
  formula: 'Share used = design effect / design resistance ≤ 1, for sliding, overturning and bearing',
  assumptions: [
    'Drained backfill and ground, and no water pressure.',
    'The downward part of the push from sloping fill is counted as holding the wall, with the same factor as the rest of the push.',
    'Active pressure acts on a vertical plane above the heel (Rankine), parallel to the surface of the fill. Resistance of the soil in front is ignored.',
    'Eurocode 7 uses the recommended partial factors: EQU for overturning, and GEO for sliding and bearing, with the bearing formula of Annex D. Your National Annex may set other values.',
    'Indian Standards means IS 456:2000, clause 20, for sliding and overturning, and IS 6403:1981 for bearing.',
    'AASHTO uses Strength I, a resistance factor of 0.55 for bearing and 1.0 for sliding, and keeps the load within the middle two thirds of the base instead of comparing moments.',
    'Overall slope failure, settlement, earthquakes and the strength of the concrete are not checked.',
  ],
  sources: ['EN 1997-1:2004, Annexes A and D', 'IS 456:2000, clause 20', 'IS 6403:1981', 'AASHTO LRFD Bridge Design Specifications, Sections 3.4, 10.6 and 11.6'],
  compute({ code, H, B, toe, ts, tb, g, phi, gf, cf, phif, db, D, beta, q0, FS, gc }) {
    const heel = B.minus(toe).minus(ts), hs = H.minus(tb);
    if (hs.lte(0)) reject('tb', 'Must be less than the total height.');
    if (heel.lt(0)) reject('B', 'Must be at least the toe length plus the stem thickness.');
    const stem = ts.times(hs).times(gc), slab = B.times(tb).times(gc), soil = design.onHeel({ heel, hs, B, beta, g }), back = B.minus(heel.div(2)), Hp = H.plus(soil.rise), cos = rad(beta).cos(), sin = rad(beta).sin();
    if (beta.gt(phi)) reject('beta', 'Cannot be steeper than the soil friction angle.');
    const side = (k) => {
      const phid = less(phi, k.m);
      if (beta.gt(phid)) reject('beta', 'The fill is too steep for this friction angle once the code has reduced it.');
      const Ka = design.activeOn(beta, phid), Ps = Ka.times(g).times(Hp.pow(2)).div(2).times(k.p), Pq = Ka.times(q0).times(Hp).times(k.q), down = Ps.plus(Pq).times(sin);
      return { P: Ps.plus(Pq).times(cos), Mo: Ps.times(Hp).div(3).plus(Pq.times(Hp).div(2)).times(cos), V: stem.plus(slab).times(k.c).plus(soil.W.times(k.s)).plus(down), Mr: stem.times(toe.plus(ts.div(2))).plus(slab.times(B).div(2)).times(k.c).plus(soil.M.times(k.s)).plus(down.times(B)) };
    };
    const base = (k, load) => { // the surcharge counts as weight only where that makes things worse
      const s = side(k), extra = load ? q0.times(heel).times(k.q) : zero, V = s.V.plus(extra), x = s.Mr.plus(extra.times(back)).minus(s.Mo).div(V), e = B.div(2).minus(x), wide = B.minus(e.abs().times(2));
      if (wide.lte(0)) return { used: null, V, e, wide };
      const p = under(code, { c: cf.div(k.m), phi: less(phif, k.m), g: gf, q: D.times(gf), wide, V, P: s.P, FS: FS ?? one });
      return { used: p.lte(0) ? null : V.div(wide).times(k.r).div(p), V, e, wide, p: p.div(k.r) };
    };
    const cases = WALL[code].map((w) => {
      const a = side(w.slide), t = side(w.turn), e = B.div(2).minus(t.Mr.minus(t.Mo).div(t.V));
      const R = a.V.times(rad(less(db, w.slide.m)).tan()).div(w.slide.r);
      const bears = w.bear.flatMap((k) => [base(k, false), base(k, true)]), none = bears.find((b) => b.used === null);
      return { name: w.name, slide: a.P.div(R), turn: code === 'aashto' ? Big.max(zero, e.div(B.div(3))) : t.Mo.div(t.Mr), bear: none ?? bears.reduce((x, y) => (y.used.gt(x.used) ? y : x)), P: a.P, R };
    });
    const slide = cases.reduce((a, k) => (k.slide.gt(a.slide) ? k : a)), turn = cases.reduce((a, k) => (k.turn.gt(a.turn) ? k : a)), bear = cases.find((k) => k.bear.used === null) ?? cases.reduce((a, k) => (k.bear.used.gt(a.bear.used) ? k : a));
    const several = cases.length > 1, notes = [], results = [
      share('Sliding, share of resistance used', slide.slide, { primary: true }), share('Overturning, share of resistance used', turn.turn),
    ];
    if (bear.bear.used) results.push(share('Bearing, share of resistance used', bear.bear.used));
    else { results.push({ label: 'Bearing', symbol: '', value: 'Fails' }); notes.push('The ground under the base cannot carry this leaning, off-centre load at all. Widen the base.'); }
    if ([slide.slide, turn.turn, bear.bear.used ?? big(2)].some((v) => v.gt(1))) notes.push('The wall does not pass every check by the chosen code.');
    const tag = (k, text) => (several ? `${k.name}, ${text}` : text[0].toUpperCase() + text.slice(1));
    return {
      results, notes,
      working: cases.flatMap((k) => [
        { label: tag(k, 'design push'), symbol: 'Pd', q: 'lineLoad', value: k.P }, { label: tag(k, 'design sliding resistance'), symbol: 'Rd', q: 'lineLoad', value: k.R },
        { label: tag(k, 'vertical load in the bearing check'), symbol: 'Vd', q: 'lineLoad', value: k.bear.V }, { label: tag(k, 'eccentricity'), symbol: 'e', q: 'length', value: k.bear.e },
        ...(k.bear.p ? [{ label: tag(k, 'width pressed'), symbol: 'B′', q: 'length', value: k.bear.wide }, { label: tag(k, 'design bearing pressure'), symbol: 'qRd', q: 'stress', value: k.bear.p }] : []),
      ]),
    };
  },
};

// ---- Slope -------------------------------------------------------------------------
const circle = design.walls[1];
/** Factors on soil strength and surcharge, and the factor of safety that is then still needed. */
const SLOPE = {
  'ec7-1': [['Combination 1', 1, big('1.5').div('1.35'), '1.35'], ['Combination 2', '1.25', '1.3', 1]],
  'ec7-2': [['Design', 1, big('1.5').div('1.35'), '1.485']], 'ec7-3': [['Design', '1.25', '1.3', 1]],
  aashto: [['Service I', 1, 1, big(1).div('0.75')]],
};
const slope = {
  id: 'slope-code', title: 'Slope check to a design code', sketch: 'slipCircle',
  summary: 'Critical slip circle of a slope with the factors of Eurocode 7, Indian practice or AASHTO LRFD.',
  fields: [codeField, ...circle.fields, { id: 'FS', label: 'Required factor of safety', symbol: 'FS', q: 'ratio', def: '1.5', min: 1, showIf: { code: 'is' } }],
  formula: 'Share used = factor of safety needed / factor of safety with factored soil ≤ 1',
  assumptions: [
    'The slip circle is searched again for every set of factors, by Bishop’s method. See “Slip circle stability” for its limits.',
    'Eurocode 7 divides cohesion and tan φ by 1.25 in Combination 2 and Design Approach 3. Design Approach 2 needs 1.35 × 1.1 on unfactored soil.',
    'For quick loading on clay, with a friction angle of 0, Eurocode 7 divides the strength by 1.4 instead.',
    'AASHTO is checked at Service I, with a resistance factor of 0.75, for well-known ground and no structure on the slope. Use 0.65 for others, which needs a factor of safety of 1.54. Newer rules use Strength I, with a larger factor on traffic and other live loads, which this does not add.',
    'Indian practice uses one factor of safety. 1.5 is common for lasting slopes, but check the standard for your type of work.',
    'The slope and its water are taken as they will be in service. No earthquake is included.',
  ],
  sources: ['EN 1997-1:2004, Annex A', 'Bishop (1955)', 'AASHTO LRFD Bridge Design Specifications, Section 11.6'],
  compute({ code, FS, ...own }) {
    const soft = own.phi.isZero();
    const cases = (code === 'is' ? [['Design', 1, 1, FS]] : SLOPE[code]).map(([name, m, q, need]) => {
      const cut = soft && !big(m).eq(1) ? '1.4' : m, out = circle.compute({ ...own, c: own.c.div(cut), phi: soft ? own.phi : less(own.phi, m), q0: own.q0 && own.q0.times(q) });
      return { name, need: big(need), F: out.results[0].value, out };
    });
    const worst = cases.reduce((a, k) => (k.need.div(k.F).gt(a.need.div(a.F)) ? k : a)), several = cases.length > 1, used = worst.need.div(worst.F);
    return {
      results: [share('Share of resistance used', used, { primary: true }), ...(several ? [{ label: 'Governed by', symbol: '', value: worst.name }] : []),
        ...cases.flatMap((k) => [{ label: several ? `${k.name}, factor of safety found` : 'Factor of safety found', symbol: 'F', q: 'ratio', value: k.F }, { label: several ? `${k.name}, factor of safety needed` : 'Factor of safety needed', symbol: 'Freq', q: 'ratio', value: k.need }])],
      working: worst.out.results.slice(1), charts: worst.out.charts, notes: used.gt(1) ? ['The slope does not pass by the chosen code.'] : [],
    };
  },
};

// ---- Pile --------------------------------------------------------------------------
const single = shallow.find((c) => c.id === 'pile-capacity');
/** [name, permanent, variable, base, shaft, on soil strength]. Base and shaft divide the resistance. */
const PILE = {
  driven: { 'ec7-1': [['Combination 1', '1.35', '1.5', 1, 1], ['Combination 2', 1, '1.3', '1.3', '1.3']], 'ec7-2': [['Design', '1.35', '1.5', '1.1', '1.1']], 'ec7-3': [['Design', '1.35', '1.5', 1, 1, true]] },
  bored: { 'ec7-1': [['Combination 1', '1.35', '1.5', '1.25', 1], ['Combination 2', 1, '1.3', '1.6', '1.3']], 'ec7-2': [['Design', '1.35', '1.5', '1.1', '1.1']], 'ec7-3': [['Design', '1.35', '1.5', 1, 1, true]] },
};
const LRFD = { driven: { clay: ['0.35', '0.35'], sand: ['0.45', '0.45'] }, bored: { clay: ['0.45', '0.40'], sand: ['0.55', '0.50'] } };
const pile = {
  id: 'pile-code', title: 'Pile check to a design code', sketch: 'pile',
  summary: 'Downward load on one pile with the factors of Eurocode 7, IS 2911 or AASHTO LRFD.',
  fields: [
    codeField, field({ fields: [{ id: 'G', label: 'Permanent load', symbol: 'G', q: 'force', def: '400', above: 0 }] }, 'G'), { id: 'Qv', label: 'Variable load', symbol: 'Q', q: 'force', def: '150', min: 0 },
    { id: 'made', label: 'How the pile is made', type: 'select', def: 'bored', options: [{ value: 'bored', label: 'Bored' }, { value: 'driven', label: 'Driven' }] },
    ...single.fields.filter((f) => f.id !== 'FS' && f.id !== 'gw'),
    { id: 'model', label: 'Model factor', symbol: 'γRd', q: 'ratio', def: '1.4', min: 1, showIf: { code: ['ec7-1', 'ec7-2', 'ec7-3'] } },
    { id: 'FS', label: 'Factor of safety', symbol: 'FS', q: 'ratio', def: '2.5', min: 1, showIf: { code: 'is' } }, WATER,
  ],
  formula: 'Share used = design load / design resistance ≤ 1\nDesign resistance = shaft / γs + base / γb, over the model factor',
  assumptions: [
    'Shaft and base resistance come from “Single pile capacity”, with its assumptions. The loads include the weight of the pile.',
    'Eurocode 7 uses the recommended factors for piles in compression designed by calculation. The model factor covers doubt about the method, and your National Annex may set it.',
    'IS 2911 uses unfactored loads and one factor of safety, 2.5 for static formulas.',
    'AASHTO uses 1.25 and 1.75 on the loads and separate resistance factors for shaft and base, clay and sand.',
    'Group effects, downdrag, sideways load, settlement and the strength of the pile itself are not checked.',
  ],
  sources: ['EN 1997-1:2004, Annex A', 'IS 2911 (Part 1)', 'AASHTO LRFD Bridge Design Specifications, Section 10.5'],
  compute({ code, G, Qv, made, model, FS, ...own }) {
    const area = own.section === 'round' ? Big.PI.times(own.D.pow(2)).div(4) : own.D.pow(2);
    const strength = (weak) => {
      // Clay resistance is divided as a whole, so weaker clay does not earn a better adhesion factor (as in JRC report EUR 26227).
      const layers = weak ? own.layers.map((l) => ({ ...l, phi: l.phi && less(l.phi, '1.25') })) : own.layers, cut = (k, Q) => (weak && k === 'clay' ? Q.div('1.4') : Q);
      const { working } = single.compute({ ...own, layers, FS: one }), shafts = working.filter((w) => w.symbol.startsWith('Qs')).map((w, i) => ({ soil: layers[i].soil, Q: cut(layers[i].soil, w.value) }));
      const tip = layers[shafts.length - 1].soil;
      return { shafts, shaft: shafts.reduce((t, s) => t.plus(s.Q), zero), base: cut(tip, working.find((w) => w.symbol === 'qb').value.times(area)), tip };
    };
    let cases;
    const r = strength(false);
    if (code === 'is') cases = [{ name: 'Safe load', load: G.plus(Qv), able: r.shaft.plus(r.base).div(FS), r }];
    else if (code === 'aashto') {
      const f = LRFD[made];
      cases = [{ name: 'Strength I', load: G.times('1.25').plus(Qv.times('1.75')), able: r.shafts.reduce((t, s) => t.plus(s.Q.times(f[s.soil][0])), zero).plus(r.base.times(f[r.tip][1])), r }];
    } else cases = PILE[made][code].map(([name, fg, fq, fb, fs, weak]) => { const k = weak ? strength(true) : r; return { name, load: G.times(fg).plus(Qv.times(fq)), able: k.shaft.div(fs).plus(k.base.div(fb)).div(model), r: k }; });
    const used = (k) => k.load.div(k.able), worst = cases.reduce((a, k) => (used(k).gt(used(a)) ? k : a)), several = cases.length > 1;
    const tag = (k, text) => (several ? `${k.name}, ${text}` : text[0].toUpperCase() + text.slice(1));
    return {
      results: [share('Share of resistance used', used(worst), { primary: true }), ...(several ? [{ label: 'Governed by', symbol: '', value: worst.name }] : []),
        ...cases.flatMap((k) => [{ label: tag(k, 'design load'), symbol: 'Fd', q: 'force', value: k.load }, { label: tag(k, code === 'is' ? 'safe load' : 'design resistance'), symbol: 'Rd', q: 'force', value: k.able }])],
      working: cases.flatMap((k) => [{ label: tag(k, 'shaft before factors'), symbol: 'Rs', q: 'force', value: k.r.shaft }, { label: tag(k, 'base before factors'), symbol: 'Rb', q: 'force', value: k.r.base }]),
      notes: used(worst).gt(1) ? ['The pile is too short or too thin for this load by the chosen code.'] : [],
    };
  },
};

module.exports = { footing, wall, slope, pile };
