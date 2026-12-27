'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const load = async () => ({ ...await import('../public/js/section/engine.mjs'), ...await import('../public/js/section/model.mjs'), ...await import('../public/js/section/holes.mjs') });
const hole = (name, x, level, ...strata) => ({ name, x, level, water: null, spt: [], strata: strata.map(([n, base]) => ({ name: n, base })) });

test('the section shows each log exactly as it was drilled', async () => {
  const { build, blank, bandsAt } = await load();
  let seed = 7;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, names = ['Fill', 'Clay', 'Sand', 'Peat', 'Gravel'];
  for (let run = 0; run < 300; run++) {
    const m = blank();
    m.holes = Array.from({ length: 1 + Math.floor(rnd() * 6) }, (_, i) => {
      let base = 0, last = '';
      const strata = Array.from({ length: 1 + Math.floor(rnd() * 6) }, () => { let n; do n = names[Math.floor(rnd() * 5)]; while (n === last); last = n; base += 0.5 + rnd() * 4; return [n, Number(base.toFixed(2))]; });
      return hole(`BH${i}`, i * 10, Number((20 + rnd() * 8).toFixed(2)), ...strata);
    });
    build(m);
    for (const h of m.holes) {
      let top = 0;
      const bands = bandsAt(m, h.x);
      for (const s of h.strata) {
        const y = h.level - (top + s.base) / 2, b = bands.find((q) => q.top >= y && q.bottom < y);
        assert.equal(m.soils[b.soil].name, s.name, `run ${run} ${h.name} at ${y}`);
        top = s.base;
      }
    }
  }
});

test('layers taper out where a log lacks them, and are assumed below the end of a log', async () => {
  const { build, blank } = await load(), m = blank();
  m.holes = [hole('A', 0, 10, ['Clay', 4], ['Sand', 9]), hole('B', 20, 10, ['Clay', 3], ['Peat', 5], ['Sand', 9]), hole('C', 40, 10, ['Clay', 2])];
  const notes = build(m), by = Object.fromEntries(m.layers.map((l) => [m.soils[l.soil].name, l.points]));
  assert.deepEqual(by.Peat, [[0, 6], [20, 7], [40, 7]]);
  assert.deepEqual(by.Sand, [[0, 6], [20, 5], [40, 5]]);
  assert.ok(notes.some((n) => n.startsWith('Assumed') && n.includes('of C,')));
  assert.equal(m.soils.length, 3);
  // An assumed layer never rises into what was drilled.
  m.holes[2].strata[0].base = 8;
  build(m);
  assert.deepEqual(Object.fromEntries(m.layers.map((l) => [m.soils[l.soil].name, l.points[2][1]])), { Peat: 2, Sand: 2 });
  assert.equal(m.soils.length, 3);
});

test('neighbouring layers given one name become one layer', async () => {
  const { build, blank } = await load(), m = blank();
  m.holes = [hole('A', 0, 10, ['Clay', 2], ['clay ', 4], ['Sand', 9])];
  build(m);
  assert.deepEqual(m.layers.map((l) => l.points[0][1]), [6]);
});

test('a drawn ground line is kept, and boreholes that disagree are named', async () => {
  const { build, blank } = await load(), m = blank();
  m.ground = [[-5, 10], [30, 14]];
  m.holes = [{ ...hole('A', 0, 12, ['Clay', 4]), water: 1 }];
  const notes = build(m);
  assert.deepEqual(m.ground, [[-5, 10], [30, 14]]);
  assert.deepEqual(m.water, [[-5, 11], [30, 11]]);
  assert.ok(notes.some((n) => n.includes('0.25 m') && n.includes('A')));
  m.holes.push(hole('B', 0, 12, ['Clay', 4]));
  assert.throws(() => build(m), /same distance/);
});

const AGS = (loca, geol, extra = '') => `"GROUP","LOCA"\r\n"HEADING","LOCA_ID","LOCA_NATE","LOCA_NATN","LOCA_GL"\r\n"UNIT","","m","m","m"\r\n"TYPE","ID","2DP","2DP","2DP"\r\n${loca.map((r) => `"DATA",${r.map((v) => `"${v}"`).join(',')}`).join('\r\n')}\r\n\r\n"GROUP","GEOL"\r\n"HEADING","LOCA_ID","GEOL_TOP","GEOL_BASE","GEOL_DESC","GEOL_GEOL"\r\n"UNIT","","m","m","",""\r\n"TYPE","ID","2DP","2DP","X","PA"\r\n${geol.map((r) => `"DATA",${r.map((v) => `"${v}"`).join(',')}`).join('\r\n')}\r\n${extra}`;

test('AGS 4: positions, names, water and blow counts', async () => {
  const { fromAgs } = await load();
  const places = [['BH2', '530030', '180040', '21'], ['BH1', '530000', '180000', '20'], ['BH3', '530060', '180080', '22'], ['BH4', '530090', '180120', '']];
  const soils = [['BH1', '0.00', '2.00', 'Firm brown ""sandy"" CLAY', ''], ['BH1', '2.00', '5.00', 'Medium dense SAND', ''], ['BH2', '0', '3', 'Firm grey CLAY', ''], ['BH3', '0', '4', 'Peat', '']];
  const water = '"GROUP","WSTG"\r\n"HEADING","LOCA_ID","WSTG_DPTH"\r\n"DATA","BH1","3.20"\r\n"GROUP","WSTD"\r\n"HEADING","LOCA_ID","WSTG_DPTH","WSTD_POST"\r\n"DATA","BH1","3.20","2.75"\r\n"GROUP","ISPT"\r\n"HEADING","LOCA_ID","ISPT_TOP","ISPT_NVAL"\r\n"DATA","BH1","3.00","18"\r\n"DATA","BH1","4.00",""\r\n';
  const { holes, notes } = fromAgs(AGS(places, soils, water));
  assert.deepEqual(holes.map((h) => [h.name, h.x]), [['BH1', 0], ['BH2', 50], ['BH3', 100]]);
  assert.deepEqual(holes[0], { name: 'BH1', level: 20, strata: [{ name: 'Firm clay', base: 2 }, { name: 'Medium dense sand', base: 5 }], x: 0, water: 2.75, spt: [[3, 18]] });
  assert.ok(notes.some((n) => n.includes('BH4 has no ground level')));
  const coded = fromAgs(AGS(places.slice(0, 1), [['BH2', '0', '3', 'x', 'LC']], '"GROUP","ABBR"\r\n"HEADING","ABBR_HDNG","ABBR_CODE","ABBR_DESC"\r\n"DATA","GEOL_GEOL","LC","London Clay"\r\n'));
  assert.equal(coded.holes[0].strata[0].name, 'London Clay');
  assert.throws(() => fromAgs(AGS(places.slice(0, 1), [['BH2', '0', '3', 'CLAY', ''], ['BH2', '4', '5', 'SAND', '']])), /gap in its log from 3 to 4/);
  assert.throws(() => fromAgs('"**PROJ"\r\n"*PROJ_ID"'), /AGS 3/);
  assert.throws(() => fromAgs('hello'), /LOCA/);
});

test('CSV: the example, other separators and clear errors', async () => {
  const { fromCsv, CSV_EXAMPLE, build, blank, clean, sync, problems } = await load();
  const { holes } = fromCsv(CSV_EXAMPLE);
  assert.deepEqual(holes.map((h) => [h.name, h.x, h.level, h.water, h.strata.length]), [['BH1', 0, 24, 3.5, 3], ['BH2', 25, 19.5, 1.5, 3], ['BH3', 45, 15, 0.4, 2]]);
  const m = blank();
  m.holes = holes;
  build(m); sync(m);
  assert.deepEqual(clean(JSON.parse(JSON.stringify(m))), m);
  assert.equal(problems(m).length, 4); // only soil values are left to enter
  assert.deepEqual(fromCsv('Hole;GL;To;Geology\nA;10,5;2,5;Clay\nA;;4;Sand').holes[0].strata, [{ name: 'Clay', base: 2.5 }, { name: 'Sand', base: 4 }]);
  assert.throws(() => fromCsv('Hole,To\nA,2'), /Ground level, Soil/);
  assert.throws(() => fromCsv('Hole,GL,To,Soil\nA,1,two,Clay'), /Row 2 has a depth/);
  assert.deepEqual(clean({ soils: [{}], holes: [null, { x: 'a' }, { x: 1, level: 2, strata: [{ name: 'Clay', base: 3 }, { base: 2 }] }] }).holes.map((h) => h.strata), [[{ name: 'Clay', base: 3 }]]);
});
