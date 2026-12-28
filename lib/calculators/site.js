'use strict';
const { Big, deg } = require('../num');
const { reject } = require('../engine');
const { WATER, waterDepth, stressAt } = require('./shared');

const one = new Big(1), zero = new Big(0), PA = new Big(100); // reference pressure, kPa
const log10 = (x) => x.log(10);
/** Overburden correction, Liao & Whitman (1986), capped at 1.7 as Youd et al. (2001) recommend. */
const overburden = (s) => Big.min('1.7', PA.div(s).sqrt());

const spt = {
  id: 'spt', title: 'SPT correction', sketch: 'borehole',
  summary: 'Corrected blow counts, and estimates of friction angle, density, strength and stiffness.',
  fields: [
    { id: 'soil', label: 'Soil', type: 'select', def: 'sand', options: [{ value: 'sand', label: 'Sand' }, { value: 'clay', label: 'Clay' }] },
    { id: 'N', label: 'Field blow count', symbol: 'N', q: 'ratio', def: '18', above: 0, max: 100 },
    { id: 'sv', label: 'Effective vertical stress at the test', symbol: 'σ′v', q: 'stress', def: '80', above: 0 },
    { id: 'ER', label: 'Hammer energy', symbol: 'ER', q: 'percent', def: '60', min: 20, max: 100 },
    { id: 'CB', label: 'Borehole factor', symbol: 'CB', q: 'ratio', def: '1', min: 1, max: 1.2 },
    { id: 'CR', label: 'Rod length factor', symbol: 'CR', q: 'ratio', def: '0.95', min: 0.7, max: 1 },
    { id: 'CS', label: 'Sampler factor', symbol: 'CS', q: 'ratio', def: '1', min: 1, max: 1.3 },
  ],
  formula: 'N₆₀ = N (ER/60) CB CR CS,  (N₁)₆₀ = CN N₆₀,  CN = √(100 kPa/σ′v) ≤ 1.7',
  assumptions: ['Friction angle, density, strength and stiffness are estimates from correlations with wide scatter. Laboratory or in-situ tests are better.', 'The clay strength uses 4.5 kPa per blow, which suits plastic clay. Low-plasticity clay can be higher.'],
  sources: ['Skempton (1986)', 'Liao & Whitman (1986)', 'Youd et al. (2001)', 'Hatanaka & Uchida (1996)', 'Stroud (1974)', 'Bowles, Foundation Analysis and Design'],
  compute({ soil, N, sv, ER, CB, CR, CS }) {
    const N60 = N.times(ER).div(60).times(CB).times(CR).times(CS);
    const CN = overburden(sv), N1 = CN.times(N60);
    const sand = soil === 'sand';
    const results = [
      { label: 'Corrected blow count', symbol: sand ? 'N1,60' : 'N60', q: 'ratio', value: sand ? N1 : N60, primary: true },
      sand ? { label: 'Before stress correction', symbol: 'N60', q: 'ratio', value: N60 }
        : { label: 'Undrained strength, estimate', symbol: 'cu', q: 'stress', value: N60.times('4.5') },
    ];
    if (sand) {
      results.push(
        { label: 'Friction angle, estimate', symbol: 'φ′', q: 'angle', value: N1.times('15.4').sqrt().plus(20) },
        { label: 'Relative density, estimate', symbol: 'Dr', q: 'percent', value: Big.min(100, N1.div(60).sqrt().times(100)) },
        { label: 'Soil modulus, estimate', symbol: 'E', q: 'modulus', value: N60.plus(15).times(500) },
      );
    }
    return { results, working: [{ label: 'Stress correction', symbol: 'CN', formula: '√(100 kPa / σ′v) ≤ 1.7', q: 'ratio', value: CN }] };
  },
};

const ZONES = [['1.31', 'Gravelly sand to dense sand'], ['2.05', 'Clean sand to silty sand'], ['2.6', 'Silty sand to sandy silt'], ['2.95', 'Clayey silt to silty clay'], ['3.6', 'Silty clay to clay'], ['99', 'Organic soil or peat']];
const cpt = {
  id: 'cpt', title: 'CPT interpretation', sketch: 'borehole',
  summary: 'Soil type, friction angle or undrained strength from one cone penetration reading.',
  fields: [
    { id: 'qc', label: 'Cone resistance', symbol: 'qc', q: 'modulus', def: '8', above: 0 },
    { id: 'fs', label: 'Sleeve friction', symbol: 'fs', q: 'stress', def: '50', above: 0 },
    { id: 'sv0', label: 'Total vertical stress', symbol: 'σv', q: 'stress', def: '110', above: 0 },
    { id: 'sv', label: 'Effective vertical stress', symbol: 'σ′v', q: 'stress', def: '70', above: 0 },
    { id: 'u2', label: 'Pore pressure behind the cone', symbol: 'u₂', q: 'stress', def: '40' },
    { id: 'an', label: 'Cone area ratio', symbol: 'an', q: 'ratio', def: '0.8', above: 0, max: 1 },
    { id: 'Nkt', label: 'Cone factor for clay', symbol: 'Nkt', q: 'ratio', def: '14', min: 8, max: 25 },
  ],
  formula: 'qt = qc + u₂(1 − an),  Fr = fs/(qt − σv),  Q = [(qt − σv)/pa](pa/σ′v)^n\nIc = √[(3.47 − log Q)² + (log Fr + 1.22)²]',
  assumptions: ['Soil type is how the soil behaves, which may differ from its grain size.', 'Friction angle applies to clean, uncemented quartz sand.', 'The undrained strength depends directly on the cone factor, which should be matched to local tests.'],
  sources: ['Robertson (2009)', 'Robertson & Campanella (1983)', 'Lunne, Robertson & Powell (1997)'],
  compute({ qc, fs, sv0, sv, u2, an, Nkt }) {
    if (sv.gt(sv0) && u2.gte(0)) reject('sv', 'Cannot be more than the total stress.');
    const qt = qc.plus(u2.times(one.minus(an))), net = qt.minus(sv0);
    if (net.lte(0)) reject('qc', 'Must be greater than the total vertical stress.');
    const Fr = fs.div(net).times(100), F2 = log10(Fr).plus('1.22').pow(2);
    let n = one, Q, Ic;
    for (let i = 0; i < 300; i++) {
      Q = net.div(PA).times(PA.div(sv).pow(n));
      Ic = new Big('3.47').minus(log10(Q)).pow(2).plus(F2).sqrt();
      const next = Big.max(0, Big.min(1, Ic.times('0.381').plus(sv.div(PA).times('0.05')).minus('0.15')));
      const change = next.minus(n).abs();
      n = next;
      if (change.lt('1e-45')) break;
    }
    const sandy = Ic.lt('2.6');
    const results = [
      { label: 'Soil behaviour index', symbol: 'Ic', q: 'ratio', value: Ic, primary: true },
      { label: 'Soil behaviour', symbol: '', value: ZONES.find(([limit]) => Ic.lt(limit))[1] },
    ];
    const ratio = qc.div(sv);
    if (sandy) results.push({ label: 'Friction angle, estimate', symbol: 'φ′', q: 'angle', value: deg(log10(ratio).plus('0.29').div('2.68').atan()) });
    else results.push({ label: 'Undrained strength, estimate', symbol: 'cu', q: 'stress', value: net.div(Nkt) });
    return {
      results,
      working: [
        { label: 'Corrected cone resistance', symbol: 'qt', formula: 'qc + u₂(1 − an)', q: 'modulus', value: qt },
        { label: 'Friction ratio', symbol: 'Fr', formula: 'fs/(qt − σv)', q: 'percent', value: Fr },
        { label: 'Normalised cone resistance', symbol: 'Q', q: 'ratio', value: Q },
        { label: 'Stress exponent', symbol: 'n', note: 'Found by repeated calculation', q: 'ratio', value: n },
      ],
    };
  },
};

/** Cyclic resistance for magnitude 7.5; n is the clean-sand (N1)60, below 30. */
const crr = (n) => one.div(new Big(34).minus(n)).plus(n.div(135)).plus(new Big(50).div(n.times(10).plus(45).pow(2))).minus(one.div(200));
function cleanSand(n, fines) {
  if (fines.lte(5)) return n;
  if (fines.gte(35)) return n.times('1.2').plus(5);
  return new Big('1.76').minus(new Big(190).div(fines.pow(2))).exp().plus(n.times(fines.pow('1.5').div(1000).plus('0.99')));
}

const liquefaction = {
  id: 'liquefaction', title: 'Liquefaction', sketch: 'quake',
  summary: 'Safety of saturated sand against liquefaction in an earthquake, at each SPT depth.',
  fields: [
    { id: 'tests', label: 'SPT readings, from the top down', type: 'table', rowName: 'reading',
      columns: [
        { id: 'z', label: 'Depth', q: 'length', def: '3', above: 0, max: 23 },
        { id: 'N60', label: 'Blow count N₆₀', q: 'ratio', def: '10', above: 0, max: 100 },
        { id: 'fc', label: 'Fines', q: 'percent', def: '5', min: 0, max: 100 },
      ],
      def: [{ z: '3', N60: '8', fc: '5' }, { z: '6', N60: '12', fc: '10' }, { z: '9', N60: '16', fc: '15' }, { z: '12', N60: '30', fc: '5' }] },
    { id: 'amax', label: 'Peak ground acceleration', symbol: 'amax/g', q: 'ratio', def: '0.2', above: 0, max: 2 },
    { id: 'Mw', label: 'Earthquake magnitude', symbol: 'Mw', q: 'ratio', def: '7', min: 5, max: 9 },
    { ...waterDepth, def: '1.5' },
    { id: 'g', label: 'Unit weight above water', symbol: 'γ', q: 'unitWeight', def: '18', above: 0 },
    { id: 'gsat', label: 'Unit weight below water', symbol: 'γsat', q: 'unitWeight', def: '19.5', above: 0 },
    WATER,
  ],
  formula: 'FS = (CRR/CSR) MSF,  CSR = 0.65 (amax/g)(σv/σ′v) rd\nMSF = 10^2.24 / Mw^2.56',
  assumptions: ['Level ground and sand-like soil. Clay is not covered.', 'Treat a factor just above 1 as doubtful. Nine of 114 sites that liquefied in past earthquakes come out between 1.0 and 1.4.', 'Blow counts are already corrected for energy. The app applies the stress correction.', 'No correction for high overburden, so results below about 15 m need specialist review.', 'Clean-sand blow counts of 30 or more are taken as too dense to liquefy.'],
  sources: ['Youd et al. (2001), NCEER/NSF workshops', 'Seed & Idriss (1971)', 'Liao & Whitman (1986)'],
  compute({ tests, amax, Mw, dw, g, gsat, gw }) {
    if (gsat.lte(gw)) reject('gsat', 'Must be greater than the unit weight of water.');
    const layer = [{ h: new Big(100), g, gsat }];
    const MSF = new Big(10).pow('2.24').div(Mw.pow('2.56'));
    const rows = tests.map((t, i) => {
      const s = stressAt(layer, dw, gw, zero, t.z);
      const rd = t.z.lte('9.15') ? one.minus(t.z.times('0.00765')) : new Big('1.174').minus(t.z.times('0.0267'));
      const CSR = amax.times('0.65').times(s.total).div(s.eff).times(rd);
      const n = cleanSand(overburden(s.eff).times(t.N60), t.fc);
      const safe = t.z.lte(dw) ? 'Above water, will not liquefy' : n.gte(30) ? 'Too dense to liquefy' : null;
      return { i, z: t.z, CSR, n, safe, FS: safe ? null : crr(n).div(CSR).times(MSF) };
    });
    const live = rows.filter((r) => r.FS);
    const worst = live.reduce((a, r) => (!a || r.FS.lt(a.FS) ? r : a), null);
    const list = rows.map((r) => ({ label: `Reading ${r.i + 1}`, symbol: r.safe ? '' : `FS${r.i + 1}`, ...(r.safe ? { value: r.safe } : { q: 'ratio', value: r.FS, check: { min: 1 } }) }));
    return {
      results: worst
        ? [{ label: 'Lowest factor of safety', symbol: 'FS', q: 'ratio', value: worst.FS, primary: true, check: { min: 1 } }, { label: 'At depth', symbol: 'z', q: 'length', value: worst.z }, ...list]
        : [{ label: 'Result', symbol: '', value: 'No reading can liquefy', primary: true }, ...list],
      working: [
        { label: 'Magnitude scaling factor', symbol: 'MSF', formula: '10^2.24 / Mw^2.56', q: 'ratio', value: MSF },
        ...rows.flatMap((r) => [
          { label: `Reading ${r.i + 1}, earthquake stress ratio`, symbol: 'CSR', q: 'ratio', value: r.CSR },
          { label: `Reading ${r.i + 1}, clean-sand blow count`, symbol: 'N1,60cs', q: 'ratio', value: r.n },
        ]),
      ],
      notes: worst && worst.FS.lt(1) ? [`${live.filter((r) => r.FS.lt(1)).length} of ${rows.length} readings would liquefy in this earthquake.`] : [],
      charts: live.length > 1 ? [{
        type: 'xy', title: 'Safety with depth', subtitle: 'Readings that could liquefy. Below 1 means liquefaction.',
        x: { label: 'Factor of safety', q: 'ratio' }, y: { label: 'Depth', q: 'length', down: true }, dots: true,
        series: [{ name: 'Factor of safety', points: [...live].sort((a, b) => a.z.cmp(b.z)).map((r) => [r.FS.toNumber(), r.z.toNumber()]) }],
        reference: { x: 1, label: 'FS = 1' },
      }] : [],
    };
  },
};

module.exports = { list: [spt, cpt, liquefaction], crr, cleanSand };
