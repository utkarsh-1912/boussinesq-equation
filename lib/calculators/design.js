'use strict';
// Calculators that build on the basic ones: sizing, layered settlement, pile groups, walls and slip circles.
const { Big, Flt, rad, deg } = require('../num');
const { reject } = require('../engine');
const { rectangle: rectStress } = require('../kernels');
const { WATER, waterDepth, stressAt, totalThickness } = require('./shared');
const { list, cornerSettlement } = require('./foundations');

const one = new Big(1), zero = new Big(0);
const G = { id: 'g', label: 'Unit weight above water', symbol: 'γ', q: 'unitWeight', def: '18', above: 0 };
const GSAT = { id: 'gsat', label: 'Unit weight below water', symbol: 'γsat', q: 'unitWeight', def: '20', above: 0 };
const bearing = list.find((c) => c.id === 'bearing-capacity');

const sizing = {
  id: 'footing-size', title: 'Footing size', sketch: 'footing',
  summary: 'Smallest square footing that carries a column load within both strength and settlement limits.',
  fields: [
    { id: 'Q', label: 'Column load', symbol: 'Q', q: 'force', def: '800', above: 0 },
    { id: 'D', label: 'Founding depth', symbol: 'D', q: 'length', def: '1.5', min: 0 },
    { id: 'c', label: 'Cohesion', symbol: 'c', q: 'stress', def: '0', min: 0 },
    { id: 'phi', label: 'Friction angle', symbol: 'φ', q: 'angle', def: '32', min: 0, max: 50 },
    G, GSAT, { ...waterDepth, def: '5' },
    { id: 'E', label: 'Soil modulus', symbol: 'E', q: 'modulus', def: '25', above: 0 },
    { id: 'smax', label: 'Settlement limit', symbol: 'smax', q: 'settlement', def: '25', above: 0 },
    { id: 'nu', label: 'Poisson’s ratio', symbol: 'ν', q: 'ratio', def: '0.3', min: 0, max: 0.5 },
    { id: 'FS', label: 'Factor of safety', symbol: 'FS', q: 'ratio', def: '3', min: 1 },
    WATER,
  ],
  formula: 'Strength: Q ≤ B² (qu − q)/FS, with qu by Vesic\nSettlement: Q (1 − ν²) I / (E B) ≤ smax',
  assumptions: ['One square, rigid footing with a central vertical load.', 'The column load excludes the footing’s own weight, which is taken as replacing the soil dug out.', 'Settlement is immediate only. Clay also settles slowly: use the consolidation calculators.'],
  sources: ['Vesic (1973)', 'Steinbrenner (1934)', 'Bowles, Foundation Analysis and Design'],
  compute(v) {
    const { Q, E, smax, nu } = v;
    if (v.c.isZero() && v.phi.isZero()) reject('c', 'Give the soil some cohesion or friction.');
    const spare = (B) => {
      const o = bearing.compute({ ...v, method: 'vesic', shape: 'square', B });
      const q = o.working.find((w) => w.symbol === 'q').value;
      return o.results[0].value.minus(q).times(B.pow(2)).minus(Q);
    };
    let lo = zero, hi = one;
    for (let i = 0; spare(hi).lt(0); i++) {
      lo = hi; hi = hi.times(2);
      if (i > 12) reject('Q', 'No footing under about 8 km wide could carry this load.');
    }
    if (lo.isZero()) lo = new Big('1e-9');
    // Bisect to get close, then let the secant method finish to full precision.
    for (let i = 0; i < 10; i++) { const m = lo.plus(hi).div(2); if (spare(m).lt(0)) lo = m; else hi = m; }
    let a = lo, b = hi, fa = spare(a), fb = spare(b);
    for (let i = 0; i < 12 && !fb.eq(fa); i++) {
      const c = b.minus(fb.times(b.minus(a)).div(fb.minus(fa)));
      a = b; fa = fb; b = c; fb = spare(b);
      if (b.minus(a).abs().lt('1e-50')) break;
    }
    const Bs = b;
    const I = cornerSettlement(new Big('0.5'), new Big('0.5'), nu, null).times(4).times('0.93');
    const settle = (B) => Q.times(one.minus(nu.pow(2))).times(I).div(E.times(B));
    const Bd = settle(one).div(smax);
    const B = Big.max(Bs, Bd);
    const step = new Big('0.05');
    const Bp = B.div(step).toDecimalPlaces(20).ceil().times(step);
    return {
      results: [
        { label: 'Smallest width', symbol: 'B', q: 'length', value: B, primary: true },
        { label: 'Decided by', symbol: '', value: Bs.gte(Bd) ? 'Strength' : 'Settlement' },
        { label: 'Width rounded up to 50 mm', symbol: 'B', q: 'length', value: Bp },
        { label: 'Pressure at the rounded width', symbol: 'q', q: 'stress', value: Q.div(Bp.pow(2)) },
        { label: 'Settlement at the rounded width', symbol: 's', q: 'settlement', value: settle(Bp) },
      ],
      working: [
        { label: 'Width needed for strength', symbol: 'Bs', q: 'length', value: Bs },
        { label: 'Width needed for settlement', symbol: 'Bd', formula: 'Q (1 − ν²) I / (E smax)', q: 'length', value: Bd },
      ],
    };
  },
};

const isClay = { soil: 'clay' };
const PARTS = 10;
const layered = {
  id: 'layered-consolidation', title: 'Settlement through layers', sketch: 'clay',
  summary: 'Settlement of several clay layers under a footing. The added stress in each is worked out for you.',
  fields: [
    { id: 'Q', label: 'Added load on the footing', symbol: 'Q', q: 'force', def: '1200', above: 0 },
    { id: 'B', label: 'Footing width', symbol: 'B', q: 'length', def: '3', above: 0 },
    { id: 'L', label: 'Footing length', symbol: 'L', q: 'length', def: '3', above: 0 },
    { id: 'D', label: 'Founding depth', symbol: 'D', q: 'length', def: '1.5', min: 0 },
    { id: 'layers', label: 'Soil layers, from the surface down', type: 'table', rowName: 'layer',
      columns: [
        { id: 'soil', label: 'Soil', type: 'select', def: 'clay', options: [{ value: 'clay', label: 'Clay' }, { value: 'sand', label: 'Sand' }] },
        { id: 'h', label: 'Thickness', q: 'length', def: '3', above: 0 },
        { id: 'g', label: 'Unit weight above water', q: 'unitWeight', def: '18', above: 0 },
        { id: 'gsat', label: 'Unit weight below water', q: 'unitWeight', def: '19', above: 0 },
        { id: 'e0', label: 'Void ratio', q: 'ratio', def: '0.9', above: 0, showIf: isClay },
        { id: 'Cc', label: 'Compression index', q: 'ratio', def: '0.3', above: 0, showIf: isClay },
        { id: 'Cr', label: 'Recompression index', q: 'ratio', def: '0.05', above: 0, showIf: isClay },
        { id: 'ocr', label: 'Overconsolidation ratio', q: 'ratio', def: '1', min: 1, showIf: isClay },
      ],
      def: [
        { soil: 'sand', h: '3', g: '18', gsat: '20', e0: '', Cc: '', Cr: '', ocr: '' },
        { soil: 'clay', h: '3', g: '18', gsat: '19', e0: '0.8', Cc: '0.25', Cr: '0.04', ocr: '1.5' },
        { soil: 'clay', h: '4', g: '17', gsat: '18', e0: '1.1', Cc: '0.4', Cr: '0.06', ocr: '1' },
      ] },
    waterDepth, WATER,
  ],
  formula: 'S = Σ Δh/(1 + e₀) [Cr log(σ′p/σ′₀) + Cc log((σ′₀ + Δσ)/σ′p)]\nσ′p = OCR σ′₀,  Δσ by Boussinesq under the centre',
  assumptions: ['Each clay layer is split into 10 slices, and each slice uses the stress at its middle.', 'The load is what the footing adds beyond the soil dug out.', 'Settlement of sand is not included.', 'Settlement is under the centre of a flexible footing. A rigid one settles less there.'],
  sources: ['Terzaghi (1943)', 'Newmark (1935)', 'Das, Principles of Foundation Engineering'],
  compute({ Q, B, L, D, layers, dw, gw }) {
    layers.forEach((l, i) => {
      if (l.gsat.lte(gw)) reject(`layers.${i}.gsat`, 'Must be greater than the unit weight of water.');
      if (l.soil === 'clay' && l.Cr.gt(l.Cc)) reject(`layers.${i}.Cr`, 'Cannot be greater than the compression index.');
    });
    const depth = totalThickness(layers);
    if (D.gte(depth)) reject('D', 'The footing is below the last layer.');
    if (!layers.some((l) => l.soil === 'clay')) reject('layers', 'Add at least one clay layer.');
    const q = Q.div(B.times(L));
    const added = (N, z) => rectStress(N, new N(q), new N(B), new N(L), new N(0), new N(0), z);
    let top = zero, S = zero;
    const working = [{ label: 'Added pressure under the footing', symbol: 'q', formula: 'Q/(B L)', q: 'stress', value: q }];
    layers.forEach((l, i) => {
      const bottom = top.plus(l.h), from = Big.max(top, D);
      if (l.soil === 'clay' && bottom.gt(from)) {
        const dh = bottom.minus(from).div(PARTS);
        let s = zero;
        for (let j = 0; j < PARTS; j++) {
          const z = from.plus(dh.times(2 * j + 1).div(2));
          const s0 = stressAt(layers, dw, gw, zero, z).eff, sp = s0.times(l.ocr), s1 = s0.plus(added(Big, z.minus(D)));
          let strain = l.Cr.times(Big.min(s1, sp).div(s0).log(10));
          if (s1.gt(sp)) strain = strain.plus(l.Cc.times(s1.div(sp).log(10)));
          s = s.plus(strain.times(dh).div(l.e0.plus(1)));
        }
        S = S.plus(s);
        working.push({ label: `Layer ${i + 1}`, symbol: `S${i + 1}`, q: 'settlement', value: s });
      }
      top = bottom;
    });
    const zs = Array.from({ length: 61 }, (_, i) => depth.times(i).div(60));
    const before = zs.map((z) => [stressAt(layers, dw, gw, zero, z).eff.toNumber(), z.toNumber()]);
    const after = zs.map((z, i) => [z, i]).filter(([z]) => z.gt(D)).map(([z, i]) => [before[i][0] + added(Flt, new Flt(z.minus(D))).v, z.toNumber()]);
    return {
      results: [{ label: 'Total settlement under the centre', symbol: 'S', q: 'settlement', value: S, primary: true }],
      working,
      charts: [{
        type: 'xy', title: 'Effective stress with depth', subtitle: 'Before and after loading, under the centre',
        x: { label: 'Effective vertical stress', q: 'stress' }, y: { label: 'Depth', q: 'length', down: true },
        series: [{ name: 'Before', points: before }, { name: 'After', points: after }],
      }],
    };
  },
};

const group = {
  id: 'pile-group', title: 'Pile group', sketch: 'pileGroup',
  summary: 'Capacity of a rectangular pile group in clay or sand, including block failure in clay.',
  fields: [
    { id: 'soil', label: 'Soil', type: 'select', def: 'clay', options: [{ value: 'clay', label: 'Clay' }, { value: 'sand', label: 'Sand' }] },
    { id: 'm', label: 'Rows', symbol: 'm', q: 'ratio', def: '3', min: 1, max: 50, integer: true },
    { id: 'n', label: 'Piles in each row', symbol: 'n', q: 'ratio', def: '4', min: 1, max: 50, integer: true },
    { id: 'D', label: 'Pile diameter', symbol: 'D', q: 'length', def: '0.4', above: 0 },
    { id: 's', label: 'Spacing, centre to centre', symbol: 's', q: 'length', def: '1.2', above: 0 },
    { id: 'L', label: 'Pile length', symbol: 'L', q: 'length', def: '15', above: 0, showIf: { soil: 'clay' } },
    { id: 'cu', label: 'Average strength along the pile', symbol: 'cu', q: 'stress', def: '50', above: 0, showIf: { soil: 'clay' } },
    { id: 'cb', label: 'Strength at the base', symbol: 'cb', q: 'stress', def: '70', above: 0, showIf: { soil: 'clay' } },
    { id: 'alpha', label: 'Adhesion factor', symbol: 'α', q: 'ratio', def: '0.7', above: 0, max: 1, showIf: { soil: 'clay' } },
    { id: 'made', label: 'How the piles are made', type: 'select', def: 'driven', options: [{ value: 'driven', label: 'Driven' }, { value: 'bored', label: 'Bored' }], showIf: { soil: 'sand' } },
    { id: 'Q1', label: 'Ultimate load of one pile', symbol: 'Q1', q: 'force', def: '1200', above: 0, showIf: { soil: 'sand' } },
    { id: 'FS', label: 'Factor of safety', symbol: 'FS', q: 'ratio', def: '3', min: 1 },
  ],
  formula: 'Clay, separate: m n (α cu π D L + 9 cb π D²/4)\nClay, block: 2 (Bg + Lg) L cu + Bg Lg cb Nc\nSand: m n η Q1',
  assumptions: ['Round piles, loaded centrally through a stiff cap.', 'In clay, the lower of the two failure loads governs.', 'Driven piles in sand count in full (η = 1). Driving usually packs the sand, but the gain is not relied on.', 'Bored piles in sand lose strength when close: η rises in a straight line from 0.65 at 2.5 diameters to 1 at 6 diameters.', 'A weak layer below the group is not checked.', 'Resistance under the cap is ignored.'],
  sources: ['Skempton (1951)', 'Terzaghi & Peck (1967)', 'Bolin (1941), Converse-Labarre efficiency', 'AASHTO LRFD, earlier editions, for bored piles in sand'],
  compute({ soil, made, Q1, m, n, D, s, L, cu, cb, alpha, FS }) {
    if (s.lt(D)) reject('s', 'Must be at least the pile diameter.');
    const angle = deg(D.div(s).atan());
    const labarre = { label: 'Converse-Labarre efficiency, for comparison', symbol: 'ηCL', q: 'percent', value: one.minus(angle.times(n.minus(1).times(m).plus(m.minus(1).times(n))).div(m.times(n).times(90))).times(100) };
    const close = s.lt(D.times('2.5')) ? ['Spacing is under 2.5 diameters. Piles this close are hard to install and usually avoided.'] : [];
    if (soil === 'sand') {
      const ratio = s.div(D), alone = m.times(n).eq(1);
      if (made === 'bored' && !alone && ratio.lt('2.5')) reject('s', 'Must be at least 2.5 pile diameters for bored piles in sand.');
      const eta = made === 'bored' && !alone ? Big.min(1, ratio.minus('2.5').times('0.1').plus('0.65')) : one;
      const Qu = Q1.times(m).times(n).times(eta);
      return {
        results: [
          { label: 'Allowable group load', symbol: 'Qa', q: 'force', value: Qu.div(FS), primary: true },
          { label: 'Ultimate group load', symbol: 'Qu', q: 'force', value: Qu },
          { label: 'Group efficiency', symbol: 'η', q: 'percent', value: eta.times(100) },
        ],
        working: [{ label: 'Spacing in diameters', symbol: 's/D', q: 'ratio', value: ratio }, labarre],
        notes: close,
      };
    }
    const single = alpha.times(cu).times(Big.PI).times(D).times(L).plus(cb.times(9).times(Big.PI).times(D.pow(2)).div(4));
    const separate = single.times(m).times(n);
    const x = m.minus(1).times(s).plus(D), y = n.minus(1).times(s).plus(D);
    const Bg = Big.min(x, y), Lg = Big.max(x, y);
    const Nc = Big.min(9, new Big(5).times(Bg.div(Lg).times('0.2').plus(1)).times(Big.min('1.5', L.div(Bg).times('0.2').plus(1))));
    const block = Bg.plus(Lg).times(2).times(L).times(cu).plus(Bg.times(Lg).times(cb).times(Nc));
    const Qu = Big.min(separate, block);
    return {
      results: [
        { label: 'Allowable group load', symbol: 'Qa', q: 'force', value: Qu.div(FS), primary: true },
        { label: 'Governed by', symbol: '', value: separate.lte(block) ? 'Separate piles' : 'Block failure' },
        { label: 'Ultimate, separate piles', symbol: 'Qu,s', q: 'force', value: separate },
        { label: 'Ultimate, one block', symbol: 'Qu,b', q: 'force', value: block },
        { label: 'Group efficiency', symbol: 'η', q: 'percent', value: Qu.div(separate).times(100) },
      ],
      working: [
        { label: 'One pile', symbol: 'Q1', formula: 'α cu π D L + 9 cb π D²/4', q: 'force', value: single },
        { label: 'Block width', symbol: 'Bg', q: 'length', value: Bg },
        { label: 'Block length', symbol: 'Lg', q: 'length', value: Lg },
        { label: 'Base factor for the block', symbol: 'Nc', formula: '5 (1 + 0.2 Bg/Lg)(1 + 0.2 L/Bg) ≤ 9', q: 'ratio', value: Nc },
        labarre,
      ],
      notes: close,
    };
  },
};

/** Positive root of a h^2 + b h = c, with a > 0, b >= 0, c > 0. */
const root = (a, b, c) => c.times(2).div(b.plus(b.pow(2).plus(a.times(c).times(4)).sqrt()));

function broms({ soil, head, D, L, e, My, cu, g, phi }) {
  const modes = [];
  if (soil === 'clay') {
    const k = cu.times(9).times(D), top = D.times('1.5'), len = L.minus(top);
    if (len.lte(0)) reject('L', 'Must be more than 1.5 pile diameters.');
    const h2 = one.div(k.times(2)); // from 0.5 f with f = H / (9 cu D)
    if (head === 'free') {
      // H (e + 1.5D + f/2) = 2.25 cu D g^2, with g = len - f. The f^2 terms leave a quadratic in H.
      const A = k.div(4), arm = e.plus(top);
      modes.push(['Soil fails along the whole pile', root(h2.minus(A.div(k.pow(2))), arm.plus(A.times(2).times(len).div(k)), A.times(len.pow(2)))]);
      modes.push(['Pile bends and yields', root(h2, arm, My)]);
    } else {
      const A = k.div(4);
      modes.push(['Pile slides sideways through the soil', k.times(len)]);
      modes.push(['Pile yields at the cap', root(h2.minus(A.div(k.pow(2))), top.plus(A.times(2).times(len).div(k)), My.plus(A.times(len.pow(2))))]);
      modes.push(['Pile yields at the cap and in the ground', root(h2, top, My.times(2))]);
    }
  } else {
    const Kp = Big.PI.div(4).plus(rad(phi).div(2)).tan().pow(2);
    const w = g.times(D).times(Kp);
    // H (e + 2f/3) = M with f = sqrt(H / 1.5w): solve for u = sqrt(H) by Newton's method.
    const yieldLoad = (arm, M) => {
      const a = new Big(2).div(3).div(w.times('1.5').sqrt());
      let u = M.div(a).pow(one.div(3));
      for (let i = 0; i < 60; i++) {
        const f = a.times(u.pow(3)).plus(arm.times(u.pow(2))).minus(M);
        const d = f.div(a.times(3).times(u.pow(2)).plus(arm.times(2).times(u)));
        u = u.minus(d);
        if (d.abs().lt(u.abs().times('1e-60'))) break;
      }
      return u.pow(2);
    };
    if (head === 'free') {
      modes.push(['Soil fails along the whole pile', w.times(L.pow(3)).div(2).div(e.plus(L))]);
      modes.push(['Pile bends and yields', yieldLoad(e, My)]);
    } else {
      modes.push(['Pile slides sideways through the soil', w.times(L.pow(2)).times('1.5')]);
      modes.push(['Pile yields at the cap', w.times(L.pow(3)).div(2).plus(My).div(L)]);
      modes.push(['Pile yields at the cap and in the ground', yieldLoad(zero, My.times(2))]);
    }
  }
  return modes;
}

const lateral = {
  id: 'lateral-pile', title: 'Lateral load on a pile', sketch: 'pileSide',
  summary: 'Lateral load capacity of one pile pushed sideways, in uniform clay or sand, by Broms’ method.',
  fields: [
    { id: 'soil', label: 'Soil', type: 'select', def: 'clay', options: [{ value: 'clay', label: 'Clay' }, { value: 'sand', label: 'Sand' }] },
    { id: 'head', label: 'Pile head', type: 'select', def: 'free', options: [{ value: 'free', label: 'Free to turn' }, { value: 'fixed', label: 'Fixed in a cap' }] },
    { id: 'D', label: 'Pile diameter', symbol: 'D', q: 'length', def: '0.6', above: 0 },
    { id: 'L', label: 'Embedded length', symbol: 'L', q: 'length', def: '12', above: 0 },
    { id: 'e', label: 'Height of the load above ground', symbol: 'e', q: 'length', def: '0.5', min: 0, showIf: { head: 'free' } },
    { id: 'My', label: 'Yield moment of the pile', symbol: 'My', q: 'pileMoment', def: '400', above: 0 },
    { id: 'cu', label: 'Undrained strength', symbol: 'cu', q: 'stress', def: '50', above: 0, showIf: { soil: 'clay' } },
    { id: 'g', label: 'Effective unit weight', symbol: 'γ′', q: 'unitWeight', def: '10', above: 0, showIf: { soil: 'sand' } },
    { id: 'phi', label: 'Friction angle', symbol: 'φ', q: 'angle', def: '33', above: 0, max: 50, showIf: { soil: 'sand' } },
    { id: 'FS', label: 'Factor of safety', symbol: 'FS', q: 'ratio', def: '2.5', min: 1 },
  ],
  formula: 'Clay: soil resistance 9 cu D below a depth of 1.5 D\nSand: soil resistance 3 γ′ z Kp D\nThe lowest failure load governs',
  assumptions: ['One uniform soil and a single pile.', 'This is strength only. Sideways movement often governs and needs a separate p-y analysis.', 'Use the submerged unit weight below the water table.'],
  sources: ['Broms (1964a), cohesive soils', 'Broms (1964b), cohesionless soils'],
  compute(v) {
    const modes = broms({ ...v, e: v.e || zero });
    const [name, Hu] = modes.reduce((a, b) => (b[1].lt(a[1]) ? b : a));
    return {
      results: [
        { label: 'Allowable horizontal load', symbol: 'Ha', q: 'force', value: Hu.div(v.FS), primary: true },
        { label: 'Ultimate horizontal load', symbol: 'Hu', q: 'force', value: Hu },
        { label: 'How it fails', symbol: '', value: name },
      ],
      working: modes.map(([label, value]) => ({ label, symbol: 'H', q: 'force', value })),
    };
  },
};

/** Rankine's active coefficient on an upright plane, for a push parallel to fill that rises at beta. */
function activeOn(slope, phi) {
  if (slope.isZero()) return Big.PI.div(4).minus(rad(phi).div(2)).tan().pow(2);
  const b = rad(slope).cos(), root = b.pow(2).minus(rad(phi).cos().pow(2)).sqrt();
  return b.times(b.minus(root)).div(b.plus(root));
}
/** Soil standing on the heel, with fill that rises from the top of the stem: its weight and moment about the toe. */
function onHeel({ heel, hs, B, beta, g }) {
  const rise = heel.times(rad(beta).tan()), box = heel.times(hs).times(g), wedge = heel.times(rise).times(g).div(2);
  return { rise, W: box.plus(wedge), M: box.times(B.minus(heel.div(2))).plus(wedge.times(B.minus(heel.div(3)))) };
}
const wall = {
  id: 'retaining-wall', title: 'Retaining wall stability', sketch: 'wall',
  summary: 'Sliding, overturning and ground pressure for a cantilever wall.',
  fields: [
    { id: 'H', label: 'Total height, base to top', symbol: 'H', q: 'length', def: '5', above: 0 },
    { id: 'B', label: 'Base width', symbol: 'B', q: 'length', def: '3.2', above: 0 },
    { id: 'toe', label: 'Toe length', symbol: 'Lt', q: 'length', def: '0.8', min: 0 },
    { id: 'ts', label: 'Stem thickness', symbol: 'ts', q: 'length', def: '0.4', above: 0 },
    { id: 'tb', label: 'Base thickness', symbol: 'tb', q: 'length', def: '0.5', above: 0 },
    { id: 'g', label: 'Backfill unit weight', symbol: 'γ', q: 'unitWeight', def: '18', above: 0 },
    { id: 'phi', label: 'Backfill friction angle', symbol: 'φ', q: 'angle', def: '32', above: 0, max: 50 },
    { id: 'db', label: 'Friction angle under the base', symbol: 'δb', q: 'angle', def: '22', above: 0, max: 45 },
    { id: 'qa', label: 'Allowable ground pressure', symbol: 'qa', q: 'stress', def: '200', above: 0 },
    { id: 'beta', label: 'Backfill slope', symbol: 'β', q: 'angle', def: '0', min: 0, max: 45 },
    { id: 'q0', label: 'Surcharge behind the wall', symbol: 'q', q: 'stress', def: '10', min: 0 },
    { id: 'gc', label: 'Concrete unit weight', symbol: 'γc', q: 'unitWeight', def: '24', above: 0 },
  ],
  formula: 'Sliding: FS = V tan δb / (Pa cos β).  Overturning: FS = Mr / Mo\nPressure: q = V/B (1 ± 6e/B), or 2V/(3x̄) when e > B/6',
  assumptions: ['Drained backfill: no water pressure behind the wall.', 'Active pressure acts on a vertical plane above the heel (Rankine), parallel to the surface of the fill.', 'The downward part of the push from sloping fill is counted as holding the wall.', 'Soil in front of the wall and passive resistance are ignored.', 'The surcharge pushes the wall in every check, but its weight on the heel counts only towards ground pressure.', 'Strength of the concrete and overall slope failure are not checked.', 'Results are compared with common minimums of 1.5 for sliding and 2 for overturning. Your design code may ask for others.'],
  sources: ['Rankine (1857)', 'Das, Principles of Foundation Engineering'],
  compute({ H, B, toe, ts, tb, g, phi, db, qa, beta, q0, gc }) {
    const heel = B.minus(toe).minus(ts), hs = H.minus(tb);
    if (hs.lte(0)) reject('tb', 'Must be less than the total height.');
    if (heel.lt(0)) reject('B', 'Must be at least the toe length plus the stem thickness.');
    if (beta.gt(phi)) reject('beta', 'Cannot be steeper than the soil friction angle.');
    const soil = onHeel({ heel, hs, B, beta, g }), Hp = H.plus(soil.rise), level = beta.isZero();
    const Ka = activeOn(beta, phi), Ps = Ka.times(g).times(Hp.pow(2)).div(2), Pq = Ka.times(q0).times(Hp), Pa = Ps.plus(Pq);
    const P = Pa.times(rad(beta).cos()), down = Pa.times(rad(beta).sin());
    const Mo = Ps.times(Hp).div(3).plus(Pq.times(Hp).div(2)).times(rad(beta).cos());
    const parts = [
      ['Stem', ts.times(hs).times(gc), ts.times(hs).times(gc).times(toe.plus(ts.div(2)))],
      ['Base', B.times(tb).times(gc), B.times(tb).times(gc).times(B).div(2)],
      ['Soil on the heel', soil.W, soil.M],
    ];
    const V = parts.reduce((s, p) => s.plus(p[1]), down), Mr = parts.reduce((s, p) => s.plus(p[2]), down.times(B));
    const slide = V.times(rad(db).tan()).div(P), turn = Mr.div(Mo);
    const extra = q0.times(heel);
    const Vg = V.plus(extra), x = Mr.plus(extra.times(B.minus(heel.div(2)))).minus(Mo).div(Vg);
    const e = B.div(2).minus(x);
    const results = [
      { label: 'Factor of safety against sliding', symbol: 'FSs', q: 'ratio', value: slide, primary: true, check: { min: '1.5' } },
      { label: 'Factor of safety against overturning', symbol: 'FSo', q: 'ratio', value: turn, check: { min: 2 } },
    ];
    const notes = [];
    if (slide.lt('1.5')) notes.push('The wall may slide. A wider base or a key would help.');
    if (x.lte(0)) notes.push('The wall would topple, so ground pressure cannot be worked out.');
    else {
      const inside = e.abs().lte(B.div(6));
      const near = Big.min(x, B.minus(x));
      const max = inside ? Vg.div(B).times(e.abs().times(6).div(B).plus(1)) : Vg.times(2).div(near.times(3));
      const min = inside ? Vg.div(B).times(one.minus(e.abs().times(6).div(B))) : zero;
      results.push(
        { label: 'Highest ground pressure', symbol: 'qmax', q: 'stress', value: max, check: { max: qa } },
        { label: 'Lowest ground pressure', symbol: 'qmin', q: 'stress', value: min },
        { label: 'Eccentricity', symbol: 'e', q: 'length', value: e },
      );
      if (!inside) notes.push('The load is outside the middle third, so part of the base lifts off.');
    }
    return {
      results, notes,
      working: [
        { label: 'Active coefficient', symbol: 'Ka', formula: level ? 'tan²(45° − φ/2)' : 'cos β (cos β − √(cos²β − cos²φ)) / (cos β + √(cos²β − cos²φ))', q: 'ratio', value: Ka },
        ...(level ? [] : [{ label: 'Height of soil that pushes', symbol: 'H′', formula: 'H + heel × tan β', q: 'length', value: Hp }]),
        { label: 'Push from soil and surcharge', symbol: 'Pa', formula: level ? '½ Ka γ H² + Ka q H' : '½ Ka γ H′² + Ka q H′', q: 'lineLoad', value: Pa },
        ...(level ? [] : [{ label: 'Horizontal part of the push', symbol: 'Ph', formula: 'Pa cos β', q: 'lineLoad', value: P }, { label: 'Downward part of the push', symbol: 'Pv', formula: 'Pa sin β', q: 'lineLoad', value: down }]),
        { label: 'Overturning moment', symbol: 'Mo', q: 'moment', value: Mo },
        ...parts.map(([label, value], i) => ({ label: `${label}, weight`, symbol: `W${i + 1}`, q: 'lineLoad', value })),
        { label: level ? 'Total weight' : 'Total weight and downward push', symbol: 'V', q: 'lineLoad', value: V },
        { label: 'Resisting moment', symbol: 'Mr', q: 'moment', value: Mr },
      ],
    };
  },
};

// ---- Slip circles -------------------------------------------------------------
// Toe at (0, 0), crest at (H cot(beta), H). A circle is fixed by where it leaves the ground at toe level (x1 <= 0),
// where it meets the crest (x2) and how far it bulges below the chord between them (sag, as a share of the chord).
function bishop(N, s, [x1, x2, sag], slices) {
  const n = (v) => new N(v);
  const H = n(s.H), X1 = n(x1), X2 = n(x2), cot = n(s.cot);
  const dx = X2.minus(X1), chord = dx.times(dx).plus(H.times(H)).sqrt(), d = chord.times(n(sag));
  const R = chord.times(chord).div(4).plus(d.times(d)).div(d.times(2));
  const up = R.minus(d);
  const cx = X1.plus(X2).div(2).minus(H.div(chord).times(up)), cy = H.div(2).plus(dx.div(chord).times(up));
  if (cy.lt(H)) return null; // the arc would overhang
  // With its centre behind the exit point the arc only climbs, so it never goes below the toe.
  if (cx.gt(X1) && R.minus(cy).gt(n(s.depth))) return null;
  const b = dx.div(slices), tan = n(s.tan), c = n(s.c), g = n(s.g), keep = n(1).minus(n(s.ru)), crest = H.times(cot);
  const rows = [];
  let drive = n(0);
  for (let i = 0; i < slices; i++) {
    const x = X1.plus(b.times(i + 0.5)), off = x.minus(cx);
    const cosR = R.times(R).minus(off.times(off)).sqrt();
    const ground = x.lte(0) ? n(0) : x.gte(crest) ? H : x.div(cot);
    const h = ground.minus(cy).plus(cosR);
    if (h.lt(0)) return null;
    const W = g.times(b).times(h), sin = off.div(R), load = s.q && x.gte(crest) ? n(s.q).times(b) : n(0);
    drive = drive.plus(W.plus(load).times(sin));
    rows.push([c.times(b).plus(W.times(keep).plus(load).times(tan)), cosR.div(R), sin.times(tan)]);
  }
  if (drive.lte(0)) return null;
  let F = n(1.5);
  for (let i = 0; i < 400; i++) {
    let resist = n(0);
    for (const [top, cos, st] of rows) {
      const m = cos.plus(st.div(F));
      if (m.lt(0.2)) return null; // Bishop's method breaks down here
      resist = resist.plus(top.div(m));
    }
    const next = resist.div(drive), change = next.minus(F).abs();
    F = next;
    if (change.lt(N === Big ? '1e-45' : 1e-10)) break;
  }
  return { F, cx, cy, R };
}

function worstCircle(s) {
  const run = s.H * s.cot, H = s.H;
  const at = (p) => (p[0] > 0 || p[1] < run || p[2] < 0.01 || p[2] > 0.5 ? Infinity : bishop(Flt, s, p, 30)?.F.v ?? Infinity);
  const starts = [];
  for (const a of [0, -0.1, -0.3, -0.7, -1.2]) {
    for (const c of [0.02, 0.1, 0.25, 0.45, 0.8, 1.3]) {
      for (const d of [0.04, 0.09, 0.15, 0.22, 0.3, 0.4]) { const p = [a * H, run + c * H, d]; starts.push([at(p), p]); }
    }
  }
  starts.sort((a, b) => a[0] - b[0]);
  let best = starts[0];
  // Improve the few best starts by stepping each parameter, halving the step when nothing helps.
  for (const start of starts.slice(0, 3)) {
    let [f, p] = start;
    if (!Number.isFinite(f)) continue;
    let step = [0.1 * H, 0.1 * H, 0.03];
    for (let k = 0; k < 60 && step[2] > 1e-5; k++) {
      let better = false;
      for (let i = 0; i < 3; i++) {
        for (const sign of [1, -1]) {
          const q = [...p];
          q[i] += sign * step[i];
          if (i === 0) q[0] = Math.min(0, q[0]);
          const v = at(q);
          if (v < f) { f = v; p = q; better = true; }
        }
      }
      if (!better) step = step.map((v) => v / 2);
    }
    if (f < best[0]) best = [f, p];
  }
  return Number.isFinite(best[0]) ? best[1] : null;
}

const slip = {
  id: 'slip-circle', title: 'Slip circle stability', sketch: 'slipCircle',
  summary: 'Safety of a slope of limited height, with a search for the critical slip circle.',
  fields: [
    { id: 'H', label: 'Slope height', symbol: 'H', q: 'length', def: '10', above: 0 },
    { id: 'beta', label: 'Slope angle', symbol: 'β', q: 'angle', def: '30', min: 5, max: 85 },
    { id: 'c', label: 'Cohesion', symbol: 'c′', q: 'stress', def: '10', above: 0 },
    { id: 'phi', label: 'Friction angle', symbol: 'φ′', q: 'angle', def: '22', min: 0, max: 50 },
    { id: 'g', label: 'Soil unit weight', symbol: 'γ', q: 'unitWeight', def: '19', above: 0 },
    { id: 'ru', label: 'Pore pressure ratio', symbol: 'ru', q: 'ratio', def: '0', min: 0, max: 0.8 },
    { id: 'q0', label: 'Load on the ground behind the crest', symbol: 'q0', q: 'stress', def: '', optional: true, min: 0 },
    { id: 'hard', label: 'Depth from the toe to a hard layer', symbol: 'Dh', q: 'length', def: '', optional: true, min: 0 },
  ],
  formula: 'FS = Σ {[c′b + (W(1 − ru) + qb) tan φ′] / mα} / Σ (W + qb) sin α\nmα = cos α + sin α tan φ′ / FS',
  assumptions: ['One uniform soil, level ground above and below, and no tension crack.', 'The load behind the crest covers all of the level ground there and is carried by the soil, not by water.', 'For layers, a water line, part loads or cracks, use the section workspace.', 'Circles pass through the toe or leave the ground in front of it.', 'If no hard layer is given, circles go no deeper than one slope height below the toe.', 'The result is compared with 1.3, a common minimum. Permanent slopes often need more.', 'The final circle uses 60 slices. The search finds a low value, but a check with other software is wise for real slopes.'],
  sources: ['Bishop (1955)', 'Bishop & Morgenstern (1960)'],
  compute({ H, beta, c, phi, g, ru, q0, hard }) {
    const cot = one.div(rad(beta).tan()), tan = rad(phi).tan(), depth = hard || H;
    const s = { H: H.toNumber(), cot: cot.toNumber(), tan: tan.toNumber(), c: c.toNumber(), g: g.toNumber(), ru: ru.toNumber(), q: q0 ? q0.toNumber() : 0, depth: depth.toNumber() };
    const p = worstCircle(s);
    const r = p && bishop(Big, { H, cot, tan, c, g, ru, q: q0 || 0, depth: depth.times('1.000001').plus('1e-9') }, p, 60);
    if (!r) reject('beta', 'No valid slip circle was found for these values.');
    const X = r.cx.toNumber(), Y = r.cy.toNumber(), R = r.R.toNumber(), run = s.H * s.cot;
    const arc = Array.from({ length: 61 }, (_, i) => p[0] + (p[1] - p[0]) * i / 60).map((x) => [x, Y - Math.sqrt(Math.max(0, R * R - (x - X) ** 2))]);
    const pad = 0.35 * (p[1] - p[0]);
    return {
      results: [
        { label: 'Lowest factor of safety', symbol: 'FS', q: 'ratio', value: r.F, primary: true, check: { min: '1.3' } },
        { label: 'Circle radius', symbol: 'R', q: 'length', value: r.R },
        { label: 'Centre, across from the toe', symbol: 'xc', q: 'length', value: r.cx },
        { label: 'Centre, above the toe', symbol: 'yc', q: 'length', value: r.cy },
        { label: 'Deepest point below the toe', symbol: 'd', q: 'length', value: r.cx.gt(p[0]) ? Big.max(0, r.R.minus(r.cy)) : zero },
      ],
      working: [{ label: 'Stability number', symbol: 'c′/γH', q: 'ratio', value: c.div(g.times(H)) }],
      notes: r.F.lt(1) ? ['The factor of safety is below 1: the slope would slide.'] : [],
      charts: [{
        type: 'xy', title: 'Critical slip circle', subtitle: 'Cross-section, drawn to scale', equal: true,
        x: { label: 'Distance from the toe', q: 'length' }, y: { label: 'Height', q: 'length' },
        series: [{ name: 'Ground', points: [[p[0] - pad, 0], [0, 0], [run, s.H], [p[1] + pad, s.H]] }, { name: 'Slip circle', points: arc }],
      }],
    };
  },
};

module.exports = { foundations: [sizing, layered, group, lateral], walls: [wall, slip], broms, bishop, activeOn, onHeel };
