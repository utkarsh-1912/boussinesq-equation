'use strict';
const { Big } = require('./num');

const FT = new Big('0.3048');
const LBF = new Big('0.0044482216152605'); // kN, exact by definition
const KIP = LBF.times(1000);
const one = new Big(1);

const same = (unit) => ({ si: [unit, one], us: [unit, one] });
// quantity -> system -> [label, size of one unit in the internal unit].
// Internal units: m, kN, kPa, degrees, years; laboratory quantities stay in cm and s.
const UNITS = {
  length: { si: ['m', one], us: ['ft', FT] },
  settlement: { si: ['mm', new Big('0.001')], us: ['in', FT.div(12)] },
  area: { si: ['m²', one], us: ['ft²', FT.pow(2)] },
  force: { si: ['kN', one], us: ['kip', KIP] },
  lineLoad: { si: ['kN/m', one], us: ['kip/ft', KIP.div(FT)] },
  moment: { si: ['kN·m/m', one], us: ['kip·ft/ft', KIP] },
  pileMoment: { si: ['kN·m', one], us: ['kip·ft', KIP.times(FT)] },
  stress: { si: ['kPa', one], us: ['ksf', KIP.div(FT.pow(2))] },
  modulus: { si: ['MPa', new Big(1000)], us: ['ksi', KIP.div(FT.div(12).pow(2))] },
  unitWeight: { si: ['kN/m³', one], us: ['pcf', LBF.div(FT.pow(3))] },
  cv: { si: ['m²/yr', one], us: ['ft²/yr', FT.pow(2)] },
  time: same('yr'),
  angle: same('°'),
  percent: same('%'),
  ratio: same(''),
  grain: same('mm'),
  labLength: same('cm'),
  labArea: same('cm²'),
  labVolume: same('cm³'),
  labTime: same('s'),
  permeability: same('cm/s'),
};

module.exports = { UNITS };
