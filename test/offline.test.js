'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { engine, serviceWorker } = require('../lib/offline');
const { byId } = require('../lib/calculators');
const { calculate } = require('../lib/engine');
const fs = require('node:fs');

test('the browser engine gives the same answers as the server', async () => {
  const own = await import(`data:text/javascript;base64,${Buffer.from(engine()).toString('base64')}`);
  assert.deepEqual([...own.byId.keys()], [...byId.keys()]);
  for (const [id, calc] of byId) {
    if (id === 'slip-circle') continue; // slow, and shares its code with the rest
    const inputs = Object.fromEntries(calc.fields.map((f) => [f.id, f.def]));
    const options = { units: 'si', decimals: 30 };
    assert.deepEqual(own.calculate(own.byId.get(id), inputs, options), calculate(calc, inputs, options), id);
  }
  assert.throws(() => own.calculate(own.byId.get('point-load'), {}, {}), (e) => Boolean(e.fields.Q));
});

test('every kept file exists', async (t) => {
  const server = require('../app').listen(0);
  t.after(() => server.close());
  const source = serviceWorker(['/', '/projects']);
  const files = JSON.parse(/FILES = (\[.*\]);/.exec(source)[1]);
  assert.ok(files.includes('/js/ask.js') && files.some((f) => f.endsWith('.woff2')));
  for (const f of files) assert.equal((await fetch(`http://localhost:${server.address().port}${f}`)).status, 200, f);
});

test('a project layer fills a calculator in either unit system', async () => {
  const read = (f) => fs.readFileSync(`${__dirname}/../public/js/${f}`, 'utf8');
  const url = (code) => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
  const saved = url(read('saved.js'));
  const { soilValues, midStress } = await import(url(read('soil.js').replace("'./dom.js'", `'${url('export const el = null;')}'`).replace("'./saved.js'", `'${saved}'`)));
  const { unitTable } = require('../lib/engine');
  const units = unitTable();
  const project = { units: 'si', dw: '2', layers: [{ soil: 'sand', h: '4', g: '18', gsat: '20', phi: '32' }, { soil: 'clay', h: '6', g: '17', gsat: '18', e0: '0.9', Cc: '0.3', Cr: '0.05', ocr: '1.5', cv: '2' }] };
  // 2 x 18 + 2 x (20 - 9.81) + 3 x (18 - 9.81)
  assert.ok(Math.abs(midStress(project, 1, units) - 80.95) < 1e-9);
  const calc = byId.get('consolidation');
  const v = soilValues(calc, project, 1, units, 'si');
  assert.deepEqual([v.H, v.e0, v.Cc, v.Cr, v.cv, v.s0, v.sp], ['6', '0.9', '0.3', '0.05', '2', '80.95', '121.42']);
  assert.equal(soilValues(calc, project, 1, units, 'us').H, '19.685');
  const pile = soilValues(byId.get('pile-capacity'), project, 0, units, 'si');
  assert.equal(pile.layers.length, 2);
  assert.equal(pile.layers[0].phi, '32');
  assert.equal(pile.dw, '2');
  assert.equal(soilValues(byId.get('bearing-capacity'), project, 0, units, 'si').c, undefined);
});

test('pile group in sand, and a load behind the crest of a slope', () => {
  const run = (id, more) => {
    const calc = byId.get(id), inputs = { ...Object.fromEntries(calc.fields.map((f) => [f.id, f.def])), ...more };
    return Object.fromEntries(calculate(calc, inputs, { decimals: 6 }).results.map((r) => [r.symbol, Number(r.value)]));
  };
  const sand = { soil: 'sand', Q1: '1000', m: '3', n: '4', D: '0.5', FS: '2' };
  assert.equal(run('pile-group', { ...sand, made: 'driven', s: '1.5' }).Qa, 6000);
  assert.equal(run('pile-group', { ...sand, made: 'bored', s: '1.25' }).η, 65);
  assert.equal(run('pile-group', { ...sand, made: 'bored', s: '3' }).η, 100);
  assert.throws(() => run('pile-group', { ...sand, made: 'bored', s: '1' }), (e) => /2.5/.test(e.fields.s));
  const plain = run('slip-circle', {}).FS;
  assert.equal(run('slip-circle', { q0: '0' }).FS, plain);
  assert.ok(run('slip-circle', { q0: '40' }).FS < plain - 0.05);
});
