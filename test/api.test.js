'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../app');
const { byId } = require('../lib/calculators');

let base, server;
test.before(() => new Promise((ok) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; ok(); }); }));
test.after(() => server.close());
const post = (id, body, raw) => fetch(`${base}/api/calculate/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: raw ?? JSON.stringify(body) });

test('calculates over HTTP', async () => {
  const r = await post('point-load', { inputs: { Q: '1000', x: '0', y: '0', z: '1', nu: '0.3' }, decimals: 30 });
  assert.equal(r.status, 200);
  // 3Q/(2 pi) = 1500/pi, from the published digits 1/pi = 0.318309886183790671537767526745028724...
  assert.equal((await r.json()).results[0].value, '477.464829275686007306651290117543');
});

test('explains bad requests', async () => {
  const bad = await post('point-load', { inputs: { Q: 'x' } });
  assert.equal(bad.status, 422);
  assert.ok((await bad.json()).fields.Q);
  assert.equal((await post('point-load', null, '{')).status, 400);
  assert.equal((await post('nothing', {})).status, 404);
  assert.equal((await post('constructor', {})).status, 404);
  assert.equal((await post('multiple-loads', { inputs: { loads: [null, 5] } })).status, 422);
  assert.equal((await post('point-load', { inputs: 5, decimals: null })).status, 422);
});

test('serves every page, old addresses and the catalogue', async () => {
  assert.equal((await fetch(base)).status, 200);
  for (const id of byId.keys()) assert.equal((await fetch(`${base}/calculators/${id}`)).status, 200, id);
  const old = await fetch(`${base}/Linear`, { redirect: 'manual' });
  assert.equal(old.headers.get('location'), '/calculators/line-load');
  assert.equal((await fetch(`${base}/nope`)).status, 404);
  assert.equal((await (await fetch(`${base}/api/calculators`)).json()).groups.length, 4);
});
