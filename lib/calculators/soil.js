'use strict';
const { Big } = require('../num');
const { reject } = require('../engine');
const { layerColumns, layerDefaults, waterDepth, WATER, profile, stressAt, totalThickness } = require('./shared');

const effective = {
  id: 'effective-stress',
  title: 'Effective stress in layers',
  summary: 'Total stress, pore pressure and effective stress down a layered profile.',
  sketch: 'layers',
  fields: [
    { id: 'layers', label: 'Soil layers, from the surface down', type: 'table', rowName: 'layer', columns: layerColumns, def: layerDefaults },
    waterDepth,
    { id: 'surcharge', label: 'Wide surcharge at the surface', symbol: 'q', q: 'stress', def: '0', min: 0 },
    { id: 'z', label: 'Depth to check', symbol: 'z', q: 'length', def: '6', min: 0 },
    WATER,
  ],
  formula: 'σv = q + Σ γi hi,  u = γw (z − dw),  σ′v = σv − u',
  assumptions: ['Water is still: no upward or downward flow.', 'No suction or capillary rise above the water table.'],
  sources: ['Terzaghi (1943), Theoretical Soil Mechanics', 'Das, Principles of Geotechnical Engineering'],
  compute({ layers, dw, surcharge, z, gw }) {
    const depth = totalThickness(layers);
    if (z.gt(depth)) reject('z', 'This is below the last layer. Add a layer or reduce the depth.');
    const p = stressAt(layers, dw, gw, surcharge, z);
    const steps = profile(layers, dw, gw, surcharge, depth);
    const series = (name, key) => ({ name, points: steps.map((s) => [s[key].toNumber(), s.z.toNumber()]) });
    return {
      results: [
        { label: 'Effective vertical stress', symbol: 'σ′v', q: 'stress', value: p.eff, primary: true },
        { label: 'Total vertical stress', symbol: 'σv', q: 'stress', value: p.total },
        { label: 'Pore water pressure', symbol: 'u', q: 'stress', value: p.u },
      ],
      working: steps.map((s) => ({ label: `Effective stress at ${s.name}`, symbol: 'σ′v', formula: 'σv − u', q: 'stress', value: s.eff })),
      charts: [{
        type: 'xy', title: 'Stress with depth', subtitle: 'All layers',
        x: { label: 'Stress', q: 'stress' }, y: { label: 'Depth', q: 'length', down: true },
        series: [series('Total σv', 'total'), series('Pore pressure u', 'u'), series('Effective σ′v', 'eff')],
        marker: { x: p.eff.toNumber(), y: z.toNumber(), label: 'Depth to check' },
      }],
    };
  },
};

const phase = {
  id: 'phase-relations',
  title: 'Weight and volume relations',
  summary: 'Void ratio, porosity, saturation and unit weights from three laboratory values.',
  sketch: 'phase',
  fields: [
    { id: 'g', label: 'Bulk unit weight', symbol: 'γ', q: 'unitWeight', def: '18.5', above: 0 },
    { id: 'w', label: 'Water content', symbol: 'w', q: 'percent', def: '18', min: 0 },
    { id: 'Gs', label: 'Specific gravity of solids', symbol: 'Gs', q: 'ratio', def: '2.68', above: 1, max: 6 },
    { id: 'emax', label: 'Loosest void ratio', symbol: 'emax', q: 'ratio', def: '', optional: true, above: 0, help: 'Optional. Give both limits to get relative density.' },
    { id: 'emin', label: 'Densest void ratio', symbol: 'emin', q: 'ratio', def: '', optional: true, above: 0 },
    WATER,
  ],
  formula: 'γd = γ/(1 + w),  e = Gs γw/γd − 1,  S = w Gs/e',
  assumptions: ['The sample has solids, water and air only.'],
  sources: ['Das, Principles of Geotechnical Engineering'],
  compute({ g, w, Gs, emax, emin, gw }) {
    const W = w.div(100);
    const gd = g.div(W.plus(1));
    const e = Gs.times(gw).div(gd).minus(1);
    if (e.lte(0)) reject('g', 'These values leave no room for voids. Check the unit weight and specific gravity.');
    const S = W.times(Gs).div(e).times(100);
    const sat = Gs.plus(e).times(gw).div(e.plus(1));
    const results = [
      { label: 'Void ratio', symbol: 'e', q: 'ratio', value: e, primary: true },
      { label: 'Porosity', symbol: 'n', q: 'percent', value: e.div(e.plus(1)).times(100) },
      { label: 'Degree of saturation', symbol: 'S', q: 'percent', value: S },
      { label: 'Dry unit weight', symbol: 'γd', q: 'unitWeight', value: gd },
      { label: 'Saturated unit weight', symbol: 'γsat', q: 'unitWeight', value: sat },
      { label: 'Submerged unit weight', symbol: 'γ′', q: 'unitWeight', value: sat.minus(gw) },
    ];
    if ((emax === null) !== (emin === null)) reject(emax === null ? 'emax' : 'emin', 'Give both limits, or neither.');
    const notes = [];
    if (emax) {
      if (emax.lte(emin)) reject('emax', 'Must be greater than the densest void ratio.');
      results.push({ label: 'Relative density', symbol: 'Dr', q: 'percent', value: emax.minus(e).div(emax.minus(emin)).times(100) });
      if (e.gt(emax) || e.lt(emin)) notes.push('The void ratio is outside the limits given, so the relative density is outside 0 to 100%.');
    }
    if (S.gt(100)) notes.push('Saturation is above 100%, which is impossible. At least one of the measured values is wrong.');
    return {
      results, notes,
      working: [
        { label: 'Dry unit weight', symbol: 'γd', formula: 'γ / (1 + w)', q: 'unitWeight', value: gd },
        { label: 'Void ratio', symbol: 'e', formula: 'Gs γw / γd − 1', q: 'ratio', value: e },
        { label: 'Saturation', symbol: 'S', formula: 'w Gs / e', q: 'percent', value: S },
        { label: 'Saturated unit weight', symbol: 'γsat', formula: '(Gs + e) γw / (1 + e)', q: 'unitWeight', value: sat },
      ],
    };
  },
};

const permeability = {
  id: 'permeability',
  title: 'Permeability test',
  summary: 'Hydraulic conductivity from a constant-head or falling-head laboratory test.',
  sketch: 'permeability',
  fields: [
    { id: 'test', label: 'Test', type: 'select', def: 'constant', options: [{ value: 'constant', label: 'Constant head' }, { value: 'falling', label: 'Falling head' }] },
    { id: 'L', label: 'Sample length', symbol: 'L', q: 'labLength', def: '15', above: 0 },
    { id: 'A', label: 'Sample cross-section', symbol: 'A', q: 'labArea', def: '80', above: 0 },
    { id: 't', label: 'Time', symbol: 't', q: 'labTime', def: '300', above: 0 },
    { id: 'V', label: 'Water collected', symbol: 'V', q: 'labVolume', def: '350', above: 0, showIf: { test: 'constant' } },
    { id: 'h', label: 'Head difference', symbol: 'h', q: 'labLength', def: '50', above: 0, showIf: { test: 'constant' } },
    { id: 'a', label: 'Standpipe cross-section', symbol: 'a', q: 'labArea', def: '1', above: 0, showIf: { test: 'falling' } },
    { id: 'h1', label: 'Head at start', symbol: 'h₁', q: 'labLength', def: '100', above: 0, showIf: { test: 'falling' } },
    { id: 'h2', label: 'Head at end', symbol: 'h₂', q: 'labLength', def: '40', above: 0, showIf: { test: 'falling' } },
  ],
  formula: 'Constant head: k = V L / (A h t)\nFalling head: k = (a L / A t) ln(h₁/h₂)',
  assumptions: ['Darcy’s law holds: flow is laminar and the sample is saturated.', 'Measurements are in centimetres and seconds in both unit systems.'],
  sources: ['ASTM D2434', 'ASTM D5084', 'Das, Principles of Geotechnical Engineering'],
  compute({ test, L, A, t, V, h, a, h1, h2 }) {
    let value;
    let working;
    if (test === 'constant') {
      const i = h.div(L), v = V.div(A.times(t));
      value = v.div(i);
      working = [
        { label: 'Hydraulic gradient', symbol: 'i', formula: 'h / L', q: 'ratio', value: i },
        { label: 'Discharge velocity', symbol: 'v', formula: 'V / (A t)', q: 'permeability', value: v },
      ];
    } else {
      if (h2.gte(h1)) reject('h2', 'Must be less than the head at the start.');
      const ln = h1.div(h2).ln();
      value = a.times(L).div(A.times(t)).times(ln);
      working = [{ label: 'Logarithm of the head ratio', symbol: 'ln(h₁/h₂)', formula: '', q: 'ratio', value: ln }];
    }
    return {
      results: [
        { label: 'Hydraulic conductivity', symbol: 'k', q: 'permeability', value, primary: true },
        { label: 'Typical soil at this value', symbol: '', value: soilFor(value) },
      ],
      working,
    };
  },
};
const soilFor = (k) => (k.gt(1) ? 'Clean gravel' : k.gt('1e-3') ? 'Clean sand' : k.gt('1e-5') ? 'Silty or fine sand' : k.gt('1e-7') ? 'Silt' : 'Clay');

const quick = {
  id: 'quick-condition',
  title: 'Upward seepage and boiling',
  summary: 'Safety against a quick condition where water flows up through soil.',
  sketch: 'seepage',
  fields: [
    { id: 'Gs', label: 'Specific gravity of solids', symbol: 'Gs', q: 'ratio', def: '2.65', above: 1, max: 6 },
    { id: 'e', label: 'Void ratio', symbol: 'e', q: 'ratio', def: '0.7', above: 0 },
    { id: 'h', label: 'Head lost over the soil', symbol: 'h', q: 'length', def: '1.5', above: 0 },
    { id: 'L', label: 'Flow length through the soil', symbol: 'L', q: 'length', def: '4', above: 0 },
    WATER,
  ],
  formula: 'icr = (Gs − 1)/(1 + e),  i = h/L,  FS = icr/i',
  assumptions: ['Flow is straight up and uniform.', 'The soil has no cohesion.'],
  sources: ['Terzaghi (1943)', 'Das, Principles of Geotechnical Engineering'],
  compute({ Gs, e, h, L, gw }) {
    const icr = Gs.minus(1).div(e.plus(1)), i = h.div(L);
    const FS = icr.div(i);
    return {
      results: [
        { label: 'Factor of safety', symbol: 'FS', q: 'ratio', value: FS, primary: true, check: { min: 1 } },
        { label: 'Critical gradient', symbol: 'icr', q: 'ratio', value: icr },
        { label: 'Gradient in the soil', symbol: 'i', q: 'ratio', value: i },
        { label: 'Head that would cause boiling', symbol: 'hcr', q: 'length', value: icr.times(L) },
        { label: 'Seepage force per unit volume', symbol: 'j', q: 'unitWeight', value: i.times(gw) },
      ],
      notes: FS.lt(1) ? ['The soil would boil: the upward force exceeds its submerged weight.'] : [],
    };
  },
};

module.exports = [effective, phase, permeability, quick];
