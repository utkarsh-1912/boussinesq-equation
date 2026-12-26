'use strict';
const foundations = require('./foundations');
const walls = require('./walls');
const site = require('./site');
const design = require('./design');

const groups = [
  { id: 'stress', title: 'Stress under loads', items: require('./stress') },
  { id: 'soil', title: 'Soil and water', items: require('./soil') },
  { id: 'site', title: 'Site tests', items: site.list },
  { id: 'foundations', title: 'Foundations', items: [...foundations.list, ...design.foundations] },
  { id: 'walls', title: 'Walls and slopes', items: [...walls.list, design.walls[0], walls.slope, design.walls[1]] },
];
const byId = new Map(groups.flatMap((g) => g.items.map((c) => [c.id, c])));

module.exports = { groups, byId };
