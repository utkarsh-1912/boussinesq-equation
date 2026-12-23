'use strict';
const foundations = require('./foundations');
const walls = require('./walls');

const groups = [
  { id: 'stress', title: 'Stress under loads', items: require('./stress') },
  { id: 'soil', title: 'Soil and water', items: require('./soil') },
  { id: 'foundations', title: 'Foundations', items: foundations.list },
  { id: 'walls', title: 'Walls and slopes', items: [...walls.list, walls.slope] },
];
const byId = new Map(groups.flatMap((g) => g.items.map((c) => [c.id, c])));

module.exports = { groups, byId };
