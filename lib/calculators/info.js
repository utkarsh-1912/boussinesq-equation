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

const layersInfo = INFO['pile-capacity'];
const compress = INFO.consolidation;
Object.assign(INFO, {
  spt: {
    soil: { text: 'Sand gives friction angle, density and stiffness. Clay gives undrained strength.' },
    N: { text: 'Blows for the last 300 mm (1 ft) of the test, as written on the borehole log.', typical: [['Loose sand', 4, 10], ['Medium dense sand', 10, 30], ['Dense sand', 30, 50]] },
    sv: { text: 'Effective vertical stress at the depth of the test. The “Effective stress in layers” calculator gives this.' },
    ER: { text: 'Share of the theoretical hammer energy that reaches the rods. Use the measured value if you have it.', typical: [['Donut hammer', 45, 60], ['Safety hammer', 55, 75], ['Automatic hammer', 80, 95]] },
    CB: { text: 'Correction for borehole size. Use 1.0 for 65 to 115 mm, 1.05 for 150 mm and 1.15 for 200 mm.' },
    CR: { text: 'Correction for rod length. Use 0.75 for 3 to 4 m, 0.85 for 4 to 6 m, 0.95 for 6 to 10 m and 1.0 for longer rods.' },
    CS: { text: 'Correction for the sampler. Use 1.0 for a standard sampler, or 1.1 to 1.3 for one used without its liner.' },
  },
  cpt: {
    qc: { text: 'Force on the cone tip divided by its area, from the CPT log.', typical: [['Soft clay', 200, 1000], ['Loose sand', 2000, 5000], ['Dense sand', 12000, 25000]] },
    fs: { text: 'Friction on the sleeve behind the cone, from the CPT log.', typical: [['Most soils', 10, 200]] },
    sv0: { text: 'Total vertical stress at the test depth, including water.' },
    sv: { text: 'Effective vertical stress at the test depth. The “Effective stress in layers” calculator gives both stresses.' },
    u2: { text: 'Pore pressure measured just behind the cone. In sand it is close to still water pressure. It can be negative in stiff clay.' },
    an: { text: 'Net area ratio of the cone, from its calibration sheet.', typical: [['Most cones', 0.55, 0.85]] },
    Nkt: { text: 'Converts cone resistance to undrained strength. Match it to laboratory or vane tests where you can.', typical: [['Most clays', 10, 18]] },
  },
  liquefaction: {
    'tests.z': { text: 'Depth of this SPT reading below the ground surface. The method applies down to 23 m.' },
    'tests.N60': { text: 'Blow count corrected to 60% energy, before any stress correction. The “SPT correction” calculator gives this.' },
    'tests.fc': { text: 'Share of the soil finer than 0.075 mm, from a sieve test.', typical: [['Clean sand', 0, 5], ['Silty sand', 12, 50]] },
    amax: { text: 'Peak ground acceleration at the surface as a share of gravity, from a seismic hazard map or study.', typical: [['Low seismic area', 0.02, 0.05], ['Moderate', 0.05, 0.15], ['High', 0.15, 0.4]] },
    Mw: { text: 'Moment magnitude of the design earthquake.' }, dw, g, gsat, gw,
  },
  'footing-size': {
    Q: { text: 'Vertical working load from the column, without safety factors.', typical: [['House column', 100, 300], ['Office column', 500, 3000]] },
    D: INFO['bearing-capacity'].D, c: cohesion, phi, g, gsat, dw, E: INFO['elastic-settlement'].E, nu,
    smax: { text: 'Most settlement the structure can accept.', typical: [['Footings on sand', 0.025, 0.025], ['Footings on clay', 0.025, 0.05]] }, FS: FSf, gw,
  },
  'layered-consolidation': {
    Q: { text: 'Load the footing adds to the ground: the working load minus the weight of soil dug out.' },
    B: { text: 'Shorter side of the footing.' }, L: { text: 'Longer side of the footing.' }, D: INFO['bearing-capacity'].D,
    ...layer, 'layers.soil': { text: 'Only clay settles in this calculation. Include sand layers so the stresses are right.' },
    'layers.e0': compress.e0, 'layers.Cc': compress.Cc, 'layers.Cr': compress.Cr,
    'layers.ocr': { text: 'Largest past effective stress divided by the stress now. Enter 1 for clay never loaded more than now.', typical: [['Normally consolidated', 1, 1], ['Lightly overconsolidated', 1.2, 2], ['Stiff clay', 3, 10]] }, dw, gw,
  },
  'footing-code': {
    code: { text: 'Each code has its own factors. In Eurocode 7 your country’s National Annex says which Design Approach to use.' },
    G: { text: 'Load that is always there, unfactored: the structure, the footing and the soil on it.' },
    Qv: { text: 'Load that comes and goes, unfactored: people, stored goods, traffic or snow.' },
    B: { text: 'Shorter side of the footing.' }, L: { text: 'Longer side of the footing.' }, D: { text: 'Depth from the lower ground level beside the footing to its underside.' },
    c: { text: 'Characteristic cohesion, before any factor. For quick loading on clay, enter the undrained strength and a friction angle of 0.' }, phi,
    g, gsat: layer['layers.gsat'], dw, gw,
    FS: { text: 'Factor on the net failure pressure.', typical: [['Common range', 2.5, 3]] },
  },
  'pile-group': {
    soil: { text: 'Clay is checked as separate piles and as one block. Sand starts from the capacity of a single pile.' },
    made: { text: 'Driving packs sand together. Boring loosens it, so bored piles close together carry less.' },
    Q1: { text: 'Failure load of one pile on its own, before any factor of safety. The “Single pile capacity” calculator gives this as the ultimate load.' },
    m: { text: 'Number of rows of piles.' }, n: { text: 'Number of piles in each row.' },
    D: layersInfo.D, s: { text: 'Distance between the middles of neighbouring piles. Three diameters is common.' },
    L: { text: 'Length of pile in the ground.' }, cu: { text: 'Average undrained strength over the pile length.', typical: UNDRAINED },
    cb: { text: 'Undrained strength just below the pile tips.', typical: UNDRAINED },
    alpha: { text: 'Share of the clay strength that acts on the pile side.', typical: [['Soft clay', 0.8, 1], ['Stiff clay', 0.4, 0.6]] }, FS: FSf,
  },
  'vertical-drains': {
    pattern: { text: 'How the drains are laid out on plan. Triangles cover the ground slightly more evenly.' },
    s: { text: 'Distance between the middles of neighbouring drains.', typical: [['Wick drains', 1, 3]] },
    w: { text: 'Width of the flat drain, from its data sheet.', typical: [['Most wick drains', 95, 105]] },
    td: { text: 'Thickness of the flat drain, from its data sheet.', typical: [['Most wick drains', 3, 6]] },
    H: { text: 'Full thickness of the clay. The drains are taken to pass right through it.' }, drain: compress.drain, cv: compress.cv,
    ch: { text: 'How quickly the clay drains sideways, from a horizontal oedometer test or a piezocone. Often 1 to 3 times the vertical value.', typical: [['Soft clay', 0.5, 6]] },
    sr: { text: 'Pushing in a drain disturbs the clay around it. This is the width of that zone divided by the drain diameter. Enter 1 for no disturbance.', typical: [['Most sites', 2, 3]] },
    kr: { text: 'How many times more slowly water moves through the disturbed clay. Enter 1 for no disturbance.', typical: [['Most clays', 2, 3], ['Layered or sensitive clay', 3, 6]] },
    t: { text: 'Time after the load was applied when you want to know the consolidation.' },
  },
  'shear-strength': {
    test: { text: 'Direct shear pushes a boxed sample along a flat plane. Triaxial squeezes a cylinder of soil inside a pressurised cell.' },
    'shear.sn': { text: 'Vertical load on the sample divided by its area. Test over the range of stress expected on site.', typical: [['Common test stages', 50, 400]] },
    'shear.tau': { text: 'Highest shear stress reached in this test, or the steady value at large movement if you want the residual strength.' },
    'cells.s3': { text: 'Water pressure around the sample, called σ₃.', typical: [['Common test stages', 50, 400]] },
    'cells.dev': { text: 'Extra vertical stress at failure, called σ₁ − σ₃.' },
    'cells.uf': { text: 'Pore pressure inside the sample at failure, for undrained tests that measure it. Leave it blank for drained tests and quick undrained tests.' },
  },
  'soil-classification': {
    'sieves.d': { text: 'Size of the sieve opening. Include one that everything passes, and the 0.075 mm sieve. The 4.75 mm sieve separates gravel from sand. You can add hydrometer sizes below 0.075 mm.' },
    'sieves.p': { text: 'Share of the whole sample, by weight, that passes this opening.' },
    LL: { text: 'Water content where the soil starts to flow, from the Atterberg limits test. Leave both limits blank for soil that is not plastic.', typical: [['Silt', 20, 45], ['Low plasticity clay', 25, 50], ['High plasticity clay', 50, 120]] },
    PL: { text: 'Water content where a 3 mm thread of soil starts to crumble.', typical: [['Most clays', 15, 35]] },
  },
  'lateral-pile': {
    soil: { text: 'Clay uses undrained strength. Sand uses friction angle and unit weight.' },
    head: { text: 'Choose “Free to turn” for a single pile with nothing holding its top. Choose “Fixed in a cap” when a stiff cap stops the top turning.' },
    D: layersInfo.D, L: { text: 'Length of pile in the ground.' }, e: { text: 'Height above ground where the horizontal load acts. Enter 0 for ground level.' },
    My: { text: 'Bending moment at which the pile section yields, from the structural design of the pile.' },
    cu: { text: 'Undrained strength near the top of the pile, which matters most here.', typical: UNDRAINED },
    g: { text: 'Unit weight of the sand. Below the water table, use the saturated weight minus the weight of water.', typical: [['Above water', 16, 20], ['Below water', 8, 12]] }, phi, FS: { text: 'How many times the failure load exceeds the working load.', typical: [['Common range', 2, 3]] },
  },
  'retaining-wall': {
    H: { text: 'Height from the underside of the base to the top of the backfill.' },
    B: { text: 'Full width of the base, from toe to heel.', typical: [] }, toe: { text: 'Part of the base in front of the stem, on the side away from the backfill.' },
    ts: { text: 'Thickness of the upright part. For a tapered stem, use the average.' }, tb: { text: 'Thickness of the base slab.' }, g, phi,
    db: { text: 'Friction angle between the concrete base and the ground. Often two thirds of the soil friction angle.', typical: [['Sand or gravel', 20, 30], ['Silt or clay', 14, 20]] },
    qa: { text: 'Pressure the ground can safely carry. The “Bearing capacity” calculator gives this.' },
    beta: { text: 'Upward slope of the ground behind the wall. Enter 0 for level ground.' }, q0: INFO['rankine-pressure'].q0, gc: { text: 'Unit weight of the wall. 24 suits reinforced concrete.' },
  },
  'slip-circle': {
    H: { text: 'Vertical height from the toe to the crest.' }, beta: { text: 'Angle of the slope face from horizontal. A slope of 2 across to 1 up is 26.57°.' },
    c: { text: 'Cohesion of the soil. For quick loading on clay, use the undrained strength and a friction angle of 0. For sand without cohesion, use the “Long slope stability” calculator.' }, phi, g,
    ru: { text: 'Pore pressure as a share of the weight of soil above. Enter 0 for a dry slope.', typical: [['Dry', 0, 0], ['Some seepage', 0.1, 0.25], ['Water near the surface', 0.4, 0.5]] },
    q0: { text: 'Pressure from traffic, buildings or stored goods behind the crest. Leave blank for none.', typical: [['Light traffic', 10, 10], ['Heavy traffic', 20, 20]] },
    hard: { text: 'Depth below the toe to rock or much stronger soil that a slip cannot pass through. Leave blank if there is none nearby.' },
  },
});
delete INFO['retaining-wall'].B.typical;
const code = INFO['footing-code'].code;
Object.assign(INFO, {
  'wall-code': {
    ...INFO['retaining-wall'], code, gf: { ...g, text: 'Unit weight of the soil under and in front of the base.' },
    cf: { ...cohesion, text: 'Characteristic cohesion of the soil under the base, drained. Use 0 for sand or gravel.' }, phif: { ...phi, text: 'Characteristic friction angle of the soil under the base, before any factor.' },
    D: { text: 'Depth of soil in front of the wall down to the underside of the base. Leave out soil that may be dug away later.' }, FS: { text: 'Factor on the net failure pressure of the ground.', typical: [['Common range', 2.5, 3]] },
  },
  'slope-code': { ...INFO['slip-circle'], code, FS: { text: 'Smallest factor of safety you accept.', typical: [['Lasting slope', 1.5, 1.5], ['Short-lived slope', 1.3, 1.3]] } },
  'pile-code': {
    ...INFO['pile-capacity'], code, G: { text: 'Load that is always there, unfactored: the structure and the pile itself.' }, Qv: INFO['footing-code'].Qv,
    made: { text: 'Bored piles are cast in a drilled hole. Driven piles are hammered or pressed in.' }, model: { text: 'Covers doubt about the calculation method. Your National Annex gives the value, and load tests can lower it.', typical: [['Without load tests', 1.4, 1.4], ['With load tests', 1.2, 1.2]] },
  },
});
delete INFO['wall-code'].qa;

const INTEGRATED = 'Matches direct numerical integration of the point load formula to 25 decimals or better.';
// Shown with the formula, so people can judge how far to trust each calculator.
const CHECKED = {
  'point-load': 'Matches the published axis factor of 0.4775 and the elastic sum of stresses.',
  'line-load': INTEGRATED, 'strip-load': INTEGRATED, 'rectangular-load': `${INTEGRATED} Gives Newmark’s 0.1752 for m = n = 1.`,
  'circular-load': INTEGRATED, 'multiple-loads': 'Equals the sum of the separate calculators.',
  'effective-stress': 'Hand calculation.', 'phase-relations': 'Hand calculation at full saturation.', permeability: 'Hand calculation.', 'quick-condition': 'Hand calculation.',
  'shear-strength': 'Tests made up from a known cohesion and friction angle give both back.',
  'soil-classification': 'Every group in both systems, one made-up soil at a time, and sizes read by hand.',
  'vertical-drains': 'Barron’s exact factor for drains without smear, and the time to 90% put back in.',
  spt: 'Hand calculation. The correlations themselves are approximate.', cpt: 'Hand calculation of the soil index. The correlations themselves are approximate.',
  liquefaction: 'Field records of 226 sites shaken by earthquakes (Idriss & Boulanger, 2010). Of the 114 that liquefied, 105 come out below 1.',
  'bearing-capacity': 'Worked examples by the methods of Terzaghi, Hansen and Meyerhof, from university notes that follow Bowles and Das, within 1%.',
  'elastic-settlement': 'Numerical integration of displacement below a point load.', consolidation: 'Example 7-3 in FHWA NHI-06-088 (2006): settlement and time for 90%. Also the published time factors of 0.197 at 50% and 0.848 at 90%.',
  'pile-capacity': 'Hand calculation in uniform clay.', 'footing-size': 'The size found is put back into the bearing and settlement calculators.',
  'layered-consolidation': 'Separate recalculation with fine slices. In Example 8-3 of FHWA NHI-06-089 (2006), a rough average of the pressure gives 28 mm; this gives 34 mm, because it uses the higher pressure under the centre.', 'pile-group': 'Hand calculation, in clay and in sand.', 'footing-code': 'Eurocode 7: Example 10.1 in Bond & Harris, “Decoding Eurocode 7”, by all three design approaches. The AASHTO factors for shape, water and bearing agree with FHWA NHI-06-089 (2006). The IS factors and formulas agree with IS 6403:1981.', 'wall-code': 'Separate recalculation of sliding, overturning and bearing for each code. Eurocode 7: the wall with sloping fill in JRC report EUR 26227 (2013), by Design Approach 1, within 3%. The AASHTO factors agree with Example E14-1 of the Wisconsin DOT Bridge Manual, and the IS factors with IS 456:2000 and IS 6403:1981.', 'slope-code': 'Agrees with “Slip circle stability” run on soil factored by hand. The Eurocode 7 factors agree with JRC report EUR 26227 (2013), and the AASHTO ones with the Wisconsin DOT Bridge Manual.', 'pile-code': 'Eurocode 7: the driven pile in clay in JRC report EUR 26227 (2013), by all three design approaches. The AASHTO factors agree with the tables in the Caltrans amendments (2026), and the IS factor of safety with IS 2911 (Part 1/Sec 2): 2010.', 'lateral-pile': 'Force and moment balance checked for each failure mode.',
  'rankine-pressure': 'Hand calculation, dry and with water.', 'coulomb-seismic-pressure': 'Direct search for the worst failure wedge, with every angle in play, and the wall with sloping fill in JRC report EUR 26227 (2013).',
  'retaining-wall': 'Example 10-3 in FHWA NHI-06-089 (2006), a wall with sloping fill, within 1%.', 'infinite-slope': 'Dry sand gives tan φ / tan β.',
  'slip-circle': 'Three published slopes: about 1.00 (ACADS 1a), 1.38 (Bishop & Morgenstern) and 1.96 (Example 6-1 in FHWA NHI-06-088).',
};

// Results that can be passed on: the symbol of the result, then the calculator and input that receive it.
const toClay = [{ from: 'Δσz', to: 'consolidation', field: 'ds' }];
const LINKS = {
  'point-load': toClay, 'line-load': toClay, 'strip-load': toClay, 'rectangular-load': toClay, 'circular-load': toClay, 'multiple-loads': toClay,
  'effective-stress': [{ from: 'σ′v', to: 'consolidation', field: 's0' }, { from: 'σ′v', to: 'spt', field: 'sv' }],
  'phase-relations': [{ from: 'e', to: 'consolidation', field: 'e0' }, { from: 'e', to: 'quick-condition', field: 'e' }],
  spt: [{ from: 'φ′', to: 'bearing-capacity', field: 'phi' }, { from: 'φ′', to: 'footing-size', field: 'phi' }, { from: 'cu', to: 'lateral-pile', field: 'cu' }],
  cpt: [{ from: 'φ′', to: 'bearing-capacity', field: 'phi' }, { from: 'cu', to: 'lateral-pile', field: 'cu' }],
  'shear-strength': [{ from: 'φ′', to: 'bearing-capacity', field: 'phi' }, { from: 'c′', to: 'bearing-capacity', field: 'c' }, { from: 'φ′', to: 'retaining-wall', field: 'phi' }],
  'footing-size': [{ from: 'B', to: 'bearing-capacity', field: 'B' }],
  'bearing-capacity': [{ from: 'qa', to: 'retaining-wall', field: 'qa' }],
};

// Inputs with a safe standard value. They start filled in, under "More options", so the main form holds only site data.
const MORE = {
  'point-load': ['nu'], 'rectangular-load': ['nu'], 'effective-stress': ['surcharge', 'gw'],
  'phase-relations': ['emax', 'emin', 'gw'], 'quick-condition': ['gw'], 'bearing-capacity': ['ecc', 'FS', 'gw'],
  'elastic-settlement': ['H'], 'pile-capacity': ['FS', 'gw'], 'rankine-pressure': ['gw'],
  'coulomb-seismic-pressure': ['theta', 'beta', 'kh', 'kv'], 'infinite-slope': ['gw'],
  spt: ['ER', 'CB', 'CR', 'CS'], cpt: ['an', 'Nkt'], liquefaction: ['gw'], 'footing-size': ['nu', 'FS', 'gw'], 'layered-consolidation': ['gw'],
  'pile-group': ['FS'], 'footing-code': ['FS', 'gw'], 'wall-code': ['beta', 'q0', 'FS', 'gc'], 'slope-code': ['ru', 'q0', 'hard', 'FS'], 'pile-code': ['model', 'FS', 'gw'], 'lateral-pile': ['FS'], 'retaining-wall': ['beta', 'q0', 'gc'], 'slip-circle': ['ru', 'q0', 'hard'],
};

// Headings for the longer forms. Inputs under "More options" keep their own section.
const SECTIONS = {
  'strip-load': [['Load', 'shape', 'q0', 'B'], ['Your point', 'x', 'z']],
  'line-load': [['Load', 'extent', 'q', 'L'], ['Your point', 'x', 'y', 'z']],
  'rectangular-load': [['Load', 'q0', 'B', 'L'], ['Your point', 'x', 'y', 'z']],
  'multiple-loads': [['Loads', 'loads'], ['Your point', 'x', 'y', 'z']],
  permeability: [['Sample', 'test', 'L', 'A'], ['Test readings', 't', 'V', 'h', 'a', 'h1', 'h2']],
  liquefaction: [['Site tests', 'tests'], ['Earthquake', 'amax', 'Mw'], ['Soil and water', 'dw', 'g', 'gsat']],
  'bearing-capacity': [['Method', 'method'], ['Footing', 'shape', 'B', 'L', 'D'], ['Soil', 'c', 'phi', 'g', 'gsat'], ['Water', 'dw']],
  'elastic-settlement': [['Footing', 'shape', 'q0', 'B', 'L'], ['Soil', 'E', 'nu']],
  consolidation: [['Clay layer', 'H', 'e0', 'Cc', 'Cr'], ['Stresses', 's0', 'sp', 'ds'], ['Time', 'cv', 'drain', 't']],
  'pile-capacity': [['Pile', 'section', 'D', 'L'], ['Soil and water', 'layers', 'dw']],
  'footing-size': [['Load and depth', 'Q', 'D'], ['Soil', 'c', 'phi', 'g', 'gsat', 'E'], ['Water', 'dw'], ['Settlement', 'smax']],
  'layered-consolidation': [['Footing', 'Q', 'B', 'L', 'D'], ['Soil and water', 'layers', 'dw']],
  'wall-code': [['Method', 'code'], ['Wall', 'H', 'B', 'toe', 'ts', 'tb'], ['Backfill', 'g', 'phi'], ['Ground under the base', 'gf', 'cf', 'phif', 'db', 'D']],
  'slope-code': [['Method', 'code'], ['Slope', 'H', 'beta'], ['Soil', 'c', 'phi', 'g']],
  'pile-code': [['Code and loads', 'code', 'G', 'Qv'], ['Pile', 'made', 'section', 'D', 'L'], ['Soil and water', 'layers', 'dw']],
  'footing-code': [['Code and loads', 'code', 'G', 'Qv'], ['Footing', 'B', 'L', 'D'], ['Soil', 'c', 'phi', 'g', 'gsat'], ['Water', 'dw']],
  'pile-group': [['Group', 'm', 'n', 's'], ['Pile', 'D', 'L'], ['Soil', 'soil', 'cu', 'cb', 'alpha', 'made', 'Q1']],
  'vertical-drains': [['Drains', 'pattern', 's', 'w', 'td'], ['Clay layer', 'H', 'drain', 'cv', 'ch'], ['Disturbance from installing', 'sr', 'kr'], ['Time', 't']],
  'soil-classification': [['Sieve test', 'sieves'], ['Plasticity limits, if the soil is plastic', 'LL', 'PL']],
  'lateral-pile': [['Pile', 'head', 'D', 'L', 'e', 'My'], ['Soil', 'soil', 'cu', 'g', 'phi']],
  'rankine-pressure': [['Wall and load', 'H', 'q0'], ['Soil', 'g', 'gsat', 'phi', 'c'], ['Water', 'dw']],
  'retaining-wall': [['Wall', 'H', 'B', 'toe', 'ts', 'tb'], ['Backfill', 'g', 'phi'], ['Ground under the base', 'db', 'qa']],
  'infinite-slope': [['Slope', 'beta', 'z', 'hw'], ['Soil', 'c', 'phi', 'g', 'gsat']],
  'slip-circle': [['Slope', 'H', 'beta'], ['Soil', 'c', 'phi', 'g']],
};
const DRAWINGS = {
  'footing-code': 'footing', 'wall-code': 'wall', 'slope-code': 'slope', 'pile-code': 'layers',
  'point-load': 'point', 'line-load': 'point', 'strip-load': 'spread', 'rectangular-load': 'spread', 'circular-load': 'spread', 'multiple-loads': 'several',
  'effective-stress': 'layers', 'layered-consolidation': 'layers', 'pile-capacity': 'layers', 'pile-group': 'group', 'lateral-pile': 'lateral',
  'bearing-capacity': 'footing', 'retaining-wall': 'wall', 'slip-circle': 'slope' };

module.exports = { INFO, MORE, CHECKED, LINKS, SECTIONS, DRAWINGS };
