'use strict';
// What the "i" beside each input shows.
//   text    - what to enter and where it comes from
//   typical - [description, low, high] in the units listed in lib/units.js internal terms (m, kN, kPa, degrees)
// Typical ranges are common textbook values for orientation, not design values.

const DRY = [['Loose sand', 14, 17], ['Dense sand', 17, 20], ['Soft clay', 15, 18], ['Stiff clay', 18, 21]];
const SAT = [['Loose sand', 18, 20], ['Dense sand', 20, 22], ['Soft clay', 15, 18], ['Stiff clay', 19, 22]];
const FRICTION = [['Loose sand', 28, 32], ['Medium dense sand', 32, 36], ['Dense sand', 36, 42], ['Clay, drained', 20, 30]];
const UNDRAINED = [['Soft clay', 12, 25], ['Firm clay', 25, 50], ['Stiff clay', 50, 100], ['Very stiff clay', 100, 200]];
const POISSON = [['Sand', 0.2, 0.4], ['Clay, drained', 0.2, 0.35], ['Clay, undrained', 0.45, 0.5]];
const SOLIDS = [['Sand', 2.63, 2.67], ['Silt', 2.65, 2.7], ['Clay', 2.68, 2.8]];
const VOIDS = [['Dense sand', 0.4, 0.55], ['Loose sand', 0.7, 0.9], ['Stiff clay', 0.5, 0.8], ['Soft clay', 0.9, 1.5]];
const SHAKING = [['Low seismic area', 0.02, 0.05], ['Moderate', 0.05, 0.15], ['High', 0.15, 0.3]];

const g = { text: 'Weight of the soil per unit volume above the water table, including its natural moisture. Taken from laboratory density tests.', typical: DRY };
const gsat = { text: 'Weight of the soil per unit volume when all its voids are full of water. Enter the full saturated value; the app subtracts the water.', typical: SAT };
const phi = { text: 'Angle of shearing resistance, from triaxial or shear box tests, or estimated from site tests such as SPT and CPT.', typical: FRICTION };
const gw = { text: 'Weight of water per unit volume. The standard fresh-water value is filled in. Sea water is about 10.05 kN/m³.' };
const dw = { text: 'Vertical distance from the ground surface down to standing water in a borehole or piezometer. Enter 0 if water is at the surface, or a large depth if there is none.' };
const z = { text: 'Vertical distance from the level where the load acts down to the point you are checking. Elastic theory gives no answer at the surface itself, so it must be more than 0.' };
const nu = { text: 'How much the soil widens as it is squeezed.', typical: POISSON };
const pressure = { text: 'Load divided by the area it acts on, at the level where it meets the soil.', typical: [['Light house', 50, 100], ['Multi-storey footing', 150, 300], ['Full 10 m water tank', 98, 100]] };
const FSf = { text: 'How many times stronger the ground must be than the load on it. 3 is common for shallow footings.', typical: [['Temporary works', 2, 2.5], ['Permanent footings', 2.5, 3.5]] };
const cohesion = { text: 'Strength of the soil that does not depend on pressure. Clean sand has none, so enter 0. For quick loading on clay, enter the undrained strength and use a friction angle of 0.', typical: UNDRAINED };

const layer = {
  'layers.h': { text: 'Thickness of this layer, measured vertically. The first layer starts at the ground surface.' },
  'layers.g': g, 'layers.gsat': gsat,
};

const INFO = {
  'point-load': {
    Q: { text: 'The total downward force. A column load acts as a point load once you are deeper than about three footing widths.', typical: [['House column', 100, 300], ['Office column', 500, 3000]] },
    x: { text: 'Horizontal distance from the load to your point, in the x direction. Enter 0 for directly below the load.' },
    y: { text: 'Horizontal distance from the load to your point, in the y direction. Enter 0 if you only need one offset.' },
    z, nu: { ...nu, text: `${nu.text} It changes the Westergaard, radial and tangential results, but not the main Boussinesq stress.` },
  },
  'line-load': {
    extent: { text: 'Choose “Very long” when the line runs well beyond your point in both directions, such as a wall. Choose “Set length” to include the ends.' },
    q: { text: 'Load carried by each unit length of the line.', typical: [['Brick partition', 5, 15], ['Load-bearing wall', 50, 200]] },
    L: { text: 'Total length of the loaded line, end to end.' },
    x: { text: 'Horizontal distance from the line to your point, at right angles to it. Enter 0 for directly below the line.' },
    y: { text: 'Distance along the line from its middle to your point. Enter 0 for mid-length.' },
    z,
  },
  'strip-load': {
    shape: { text: 'Choose “Even” for a wall footing. Choose “Rising from zero” for the sloping side of an embankment.' },
    q0: { ...pressure, text: `${pressure.text} For rising pressure, enter the value at the high edge.` },
    B: { text: 'Width of the loaded strip, measured across it.' },
    x: { text: 'Distance across from the middle of the strip to your point. Enter 0 for the middle. Rising pressure increases towards positive x.' },
    z,
  },
  'rectangular-load': {
    q0: pressure,
    B: { text: 'Side of the loaded area along the x direction.' },
    L: { text: 'Side of the loaded area along the y direction.' },
    x: { text: 'Distance from the middle of the rectangle to your point, along the width. Enter 0 for the centre, or half the width for the edge.' },
    y: { text: 'Distance from the middle of the rectangle to your point, along the length. Enter 0 for the centre, or half the length for the edge.' },
    z, nu: { ...nu, text: `${nu.text} It changes the Westergaard result only.` },
  },
  'circular-load': {
    q0: pressure, a: { text: 'Radius of the loaded circle: half its diameter.' },
    r: { text: 'Horizontal distance from the middle of the circle to your point. Enter 0 for the centre, or the radius for the edge.' }, z,
  },
  'multiple-loads': {
    'loads.kind': { text: 'Shape of this footing seen from above. Use “Point” for small footings that are far away compared with their size.' },
    'loads.Q': { text: 'Total downward force on this footing, not the pressure. The app divides it by the area.' },
    'loads.x': { text: 'Position of the middle of this footing. Use one origin for all loads, such as a building corner.' },
    'loads.y': { text: 'Position of the middle of this footing. Use one origin for all loads, such as a building corner.' },
    'loads.B': { text: 'Side along x for a rectangle, or the diameter of a circle.' },
    'loads.L': { text: 'Side of the rectangle along y.' },
    x: { text: 'Position of the point you are checking, from the same origin as the loads.' },
    y: { text: 'Position of the point you are checking, from the same origin as the loads.' }, z,
  },
  'effective-stress': {
    ...layer, dw, gw,
    surcharge: { text: 'Even load over a wide area of the surface, such as fill or traffic. Enter 0 if there is none.', typical: [['Light traffic', 5, 10], ['Heavy traffic', 10, 20], ['1 m of fill', 17, 20]] },
    z: { text: 'Depth below the ground surface where you want the stress. It cannot be deeper than the layers you describe.' },
  },
  'phase-relations': {
    g: { ...g, text: 'Total weight of the sample divided by its total volume, as it came out of the ground.' },
    w: { text: 'Weight of water divided by the weight of dry solids, from oven drying.', typical: [['Sand', 5, 25], ['Stiff clay', 15, 30], ['Soft clay', 40, 90]] },
    Gs: { text: 'How many times heavier the soil grains are than water.', typical: SOLIDS },
    emax: { text: 'Void ratio in the loosest state, from a laboratory test. Leave both limits blank if you do not need relative density.', typical: [['Clean sand', 0.7, 0.95]] },
    emin: { text: 'Void ratio in the densest state, from a laboratory test. Leave both limits blank if you do not need relative density.', typical: [['Clean sand', 0.35, 0.55]] },
    gw,
  },
  permeability: {
    test: { text: 'Constant head suits sand and gravel. Falling head suits silt and clay, where little water flows.' },
    L: { text: 'Length of the sample in the direction of flow.' },
    A: { text: 'Area of the sample at right angles to the flow.' },
    t: { text: 'Constant head: time spent collecting water. Falling head: time for the level to drop from start to end.' },
    V: { text: 'Volume of water collected during the test.' },
    h: { text: 'Difference between the water levels on either side of the sample. It stays the same during the test.' },
    a: { text: 'Inside area of the thin tube that feeds the sample.' },
    h1: { text: 'Water level in the tube above the outlet at the start.' },
    h2: { text: 'Water level in the tube above the outlet at the end. It must be lower than at the start.' },
  },
  'quick-condition': {
    Gs: { text: 'How many times heavier the soil grains are than water.', typical: SOLIDS },
    e: { text: 'Volume of voids divided by volume of solids.', typical: VOIDS },
    h: { text: 'Drop in water level that drives flow up through the soil, such as the level difference across a sheet pile wall or cofferdam.' },
    L: { text: 'Distance the water travels up through the soil.' }, gw,
  },
  'bearing-capacity': {
    method: { text: 'Sets which method gives the main result. All four are listed for comparison. Vesic is widely used in practice; Terzaghi is the classic, simpler method.' },
    shape: { text: 'Shape of the footing seen from above. Use “Strip” when the length is more than about 10 times the width.' },
    B: { text: 'The shorter side of the footing, or the diameter of a round one.', typical: [['House strip footing', 0.45, 0.9], ['Column footing', 1, 4]] },
    L: { text: 'The longer side of the footing.' },
    ecc: { text: 'How far the load acts from the middle of the footing, across the width. It equals moment divided by vertical load. Enter 0 for a central load.' },
    D: { text: 'Depth from the lowest nearby ground surface to the underside of the footing.', typical: [['Common range', 0.6, 2]] },
    c: cohesion, phi, g, gsat, dw, FS: FSf, gw,
  },
  'elastic-settlement': {
    shape: { text: 'Shape of the footing seen from above.' },
    q0: { ...pressure, text: 'Footing pressure minus the weight of soil dug out to make room for it. This extra pressure is what causes settlement.' },
    B: { text: 'The shorter side of the footing, or the diameter of a round one.' },
    L: { text: 'The longer side of the footing.' },
    E: { text: 'Stiffness of the soil. Settlement depends on it directly, so it is worth measuring or estimating with care.', typical: [['Loose sand', 10000, 25000], ['Dense sand', 50000, 80000], ['Soft clay', 2000, 10000], ['Stiff clay', 15000, 50000]] },
    nu, H: { text: 'Distance from the footing down to rock or very stiff soil. Leave blank if the soil is deep.' },
  },
  consolidation: {
    H: { text: 'Full thickness of the clay layer that is being squeezed.' },
    e0: { text: 'Void ratio of the clay before loading.', typical: VOIDS.slice(2) },
    Cc: { text: 'Slope of the steep part of the oedometer curve, per tenfold rise in stress.', typical: [['Stiff clay', 0.1, 0.2], ['Medium clay', 0.2, 0.5], ['Soft or organic clay', 0.5, 1.5]] },
    Cr: { text: 'Slope of the oedometer curve on unloading and reloading. Often one fifth to one tenth of the compression index.', typical: [['Most clays', 0.02, 0.1]] },
    s0: { text: 'Effective vertical stress at the middle of the clay before the new load. The “Effective stress in layers” calculator gives this.' },
    sp: { text: 'Largest effective stress the clay has carried in the past, from the oedometer curve. For clay never loaded more than now, enter the same value as the stress now.' },
    ds: { text: 'Extra vertical stress at the middle of the clay from the new load. The “Stress under loads” calculators give this.' },
    cv: { text: 'How quickly the clay drains and settles, from the oedometer test.', typical: [['Soft clay', 0.3, 3], ['Silty clay', 2, 10]] },
    drain: { text: 'Choose “Top and bottom” when there is sand or gravel on both sides of the clay. Choose “One side only” when one side is rock or another clay.' },
    t: { text: 'Time after the load was applied when you want to know the settlement.' },
  },
  'pile-capacity': {
    section: { text: 'Cross-section of the pile.' },
    D: { text: 'Diameter of a round pile, or the side of a square one.', typical: [['Precast driven pile', 0.25, 0.45], ['Bored pile', 0.45, 1.5]] },
    L: { text: 'Length of pile in the ground. The layers must reach at least this deep.' },
    ...layer, 'layers.soil': { text: 'Clay uses undrained strength. Sand uses friction angle.' },
    'layers.cu': { text: 'Strength of the clay under quick loading, from triaxial, vane or CPT tests.', typical: UNDRAINED },
    'layers.phi': phi, dw, gw,
    FS: { text: 'How many times stronger the pile must be than its working load.', typical: [['With load tests', 2, 2], ['Without load tests', 2.5, 3]] },
  },
  'rankine-pressure': {
    H: { text: 'Height of soil held back, from the base of the wall to the top of the backfill.' },
    g, gsat, phi, c: { ...cohesion, text: 'Strength of the backfill that does not depend on pressure. Use 0 for sand or gravel, and for a cautious result in clay.' },
    q0: { text: 'Even load on the ground behind the wall. Enter 0 if there is none.', typical: [['Footpath', 5, 5], ['Road traffic', 10, 20]] },
    dw: { text: 'Distance from the top of the wall down to the water behind it. For a drained wall, enter the wall height or more.' }, gw,
  },
  'coulomb-seismic-pressure': {
    H: { text: 'Height of soil held back, from the base of the wall to the top of the backfill.' }, g, phi,
    delta: { text: 'Friction between the wall and the soil. It cannot exceed the soil friction angle. Often taken as one half to two thirds of it.', typical: [['Smooth concrete or steel', 11, 20], ['Rough concrete', 20, 30]] },
    theta: { text: 'Tilt of the back face of the wall from vertical. Positive when the wall leans so that soil rests on it. Enter 0 for a vertical wall.' },
    beta: { text: 'Upward slope of the ground behind the wall. Enter 0 for level ground.' },
    kh: { text: 'Horizontal earthquake acceleration as a share of gravity. Often half the peak ground acceleration. Enter 0 for no earthquake.', typical: SHAKING },
    kv: { text: 'Vertical earthquake acceleration as a share of gravity. Often taken as 0. Positive acts upwards.' },
  },
  'infinite-slope': {
    beta: { text: 'Angle of the ground surface from horizontal.' },
    z: { text: 'Vertical depth from the surface to the weak layer or the rock the soil could slide on.', typical: [['Shallow slides', 1, 5]] },
    hw: { text: 'Height of the water level above the slip surface, measured vertically. Enter 0 for a dry slope.' },
    c: { text: 'Long-term cohesion, from drained tests. Use 0 for sand.', typical: [['Sand', 0, 0], ['Clay', 5, 25]] },
    phi, g, gsat, gw,
  },
};

// Inputs with a safe standard value. They start filled in, under "More options", so the main form holds only site data.
const MORE = {
  'point-load': ['nu'], 'rectangular-load': ['nu'], 'effective-stress': ['surcharge', 'gw'],
  'phase-relations': ['emax', 'emin', 'gw'], 'quick-condition': ['gw'], 'bearing-capacity': ['ecc', 'FS', 'gw'],
  'elastic-settlement': ['H'], 'pile-capacity': ['FS', 'gw'], 'rankine-pressure': ['gw'],
  'coulomb-seismic-pressure': ['theta', 'beta', 'kh', 'kv'], 'infinite-slope': ['gw'],
};

module.exports = { INFO, MORE };
