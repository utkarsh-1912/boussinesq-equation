'use strict';
const foundations = require('./foundations');
const walls = require('./walls');
const site = require('./site');
const design = require('./design');
const lab = require('./lab');
const codes = require('./codes');

const all = [...foundations.list, ...design.foundations, lab.drains, codes.footing, codes.pile];
// Similar calculators sit side by side.
const pick = (...ids) => ids.map((id) => all.find((c) => c.id === id));

const groups = [
  { id: 'stress', title: 'Stress under loads', items: require('./stress') },
  { id: 'soil', title: 'Soil and water', items: require('./soil') },
  { id: 'site', title: 'Site and lab tests', items: [...site.list, lab.strength, lab.classification] },
  { id: 'foundations', title: 'Foundations', items: pick('bearing-capacity', 'footing-code', 'footing-size', 'elastic-settlement', 'consolidation', 'layered-consolidation', 'vertical-drains', 'pile-capacity', 'pile-code', 'pile-group', 'lateral-pile') },
  { id: 'walls', title: 'Walls and slopes', items: [...walls.list, design.walls[0], codes.wall, walls.slope, design.walls[1], codes.slope] },
];
const byId = new Map(groups.flatMap((g) => g.items.map((c) => [c.id, c])));

module.exports = { groups, byId };
