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
  for (const page of ['terms', 'privacy', 'methods']) assert.equal((await fetch(`${base}/${page}`)).status, 200, page);
  const icons = [...(await (await fetch(base)).text()).matchAll(/rel="(?:apple-touch-)?icon" href="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(icons.length, 3);
  for (const icon of [...icons, '/favicon.ico']) assert.match((await fetch(base + icon)).headers.get('content-type'), /^image\//, icon);
  assert.equal((await fetch(`${base}/nope`)).status, 404);
  assert.equal((await (await fetch(`${base}/api/calculators`)).json()).groups.length, 5);
});

test('health check, and a limit on how fast one visitor can calculate', async () => {
  assert.deepEqual(await (await fetch(`${base}/healthz`)).json(), { ok: true });
  const { execFileSync } = require('node:child_process');
  const script = `const s=require('./app').listen(0,async()=>{const u='http://127.0.0.1:'+s.address().port+'/api/calculate/point-load';
    const out=[];for(let i=0;i<3;i++){const r=await fetch(u,{method:'POST'});out.push(r.status,(await r.json()).error);}console.log(JSON.stringify(out));s.close();process.exit()})`;
  const out = JSON.parse(execFileSync(process.execPath, ['-e', script], { cwd: `${__dirname}/..`, env: { ...process.env, RATE_LIMIT: '2' } }));
  assert.deepEqual([out[0], out[2], out[4]], [422, 422, 429]);
  assert.match(out[5], /Too many/);
});
