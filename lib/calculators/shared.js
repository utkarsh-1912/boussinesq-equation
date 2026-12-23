'use strict';
const { Big } = require('../num');

const WATER = { id: 'gw', label: 'Unit weight of water', symbol: 'γw', q: 'unitWeight', def: '9.81', above: 0 };
const waterDepth = { id: 'dw', label: 'Depth to water table', symbol: 'dw', q: 'length', def: '2', min: 0, help: 'Use a large depth if there is no water.' };

const layerColumns = [
  { id: 'h', label: 'Thickness', q: 'length', def: '3', above: 0 },
  { id: 'g', label: 'Unit weight above water', q: 'unitWeight', def: '18', above: 0 },
  { id: 'gsat', label: 'Unit weight below water', q: 'unitWeight', def: '20', above: 0 },
];
const layerDefaults = [{ h: '3', g: '17.5', gsat: '19.5' }, { h: '5', g: '18', gsat: '20' }];

const zero = new Big(0);
const totalThickness = (layers) => layers.reduce((s, l) => s.plus(l.h), zero);

/** Total, pore and effective vertical stress at depth z. */
function stressAt(layers, dw, gw, surcharge, z) {
  let top = zero, total = surcharge;
  for (const l of layers) {
    const bottom = Big.min(top.plus(l.h), z);
    if (bottom.lte(top)) break;
    const dry = Big.max(zero, Big.min(bottom, dw).minus(top));
    total = total.plus(dry.times(l.g)).plus(bottom.minus(top).minus(dry).times(l.gsat));
    top = bottom;
  }
  const u = Big.max(zero, z.minus(dw)).times(gw);
  return { total, u, eff: total.minus(u) };
}

/** Stresses at every depth where the slope of the profile can change. */
function profile(layers, dw, gw, surcharge, depth) {
  const marks = [{ z: zero, name: 'the surface' }];
  let z = zero;
  layers.forEach((l, i) => { z = z.plus(l.h); marks.push({ z, name: `the base of layer ${i + 1}` }); });
  if (dw.gt(0) && dw.lt(depth) && !marks.some((m) => m.z.eq(dw))) marks.push({ z: dw, name: 'the water table' });
  return marks.sort((a, b) => a.z.cmp(b.z)).map((m) => ({ ...m, ...stressAt(layers, dw, gw, surcharge, m.z) }));
}

module.exports = { WATER, waterDepth, layerColumns, layerDefaults, totalThickness, stressAt, profile };
