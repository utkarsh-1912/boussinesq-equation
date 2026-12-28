'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const near = (a, b, tol, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);
const load = async () => ({ ...await import('../public/js/section/engine.mjs'), ...await import('../public/js/section/model.mjs') });
const soil = (c, phi, g = 19.5) => ({ c, phi, g, gsat: g });
const ground = [[20, 25], [30, 25], [50, 35], [70, 35]];
const three = {
  ground, soil: 0, soils: [soil(0, 38), soil(5.3, 23), soil(7.2, 20)], floor: 20,
  layers: [{ soil: 1, points: [[20, 25], [30, 25], [40, 27], [50, 29], [54, 31], [70, 31]] }, { soil: 2, points: [[20, 25], [30, 25], [40, 27], [52, 24], [70, 24]] }],
};

const circleOf = async (section) => (await load()).analyse(section).circle;

test('published test slopes', async () => {
  const { analyse } = await load();
  const one = await circleOf({ ground, soil: 0, soils: [soil(3, 19.6, 20)], layers: [], floor: 20 });
  near(one.bishop, 0.987, 0.01); near(one.spencer, 0.986, 0.01);
  const r = analyse(three);
  near(r.circle.bishop, 1.405, 0.01); near(r.circle.spencer, 1.375, 0.01);
  assert.ok(r.shape.spencer <= r.circle.spencer + 0.002 && r.shape.spencer > 1.33);
  // The same slope with an earthquake of 0.15 of the weight.
  const quake = await circleOf({ ...three, kh: 0.15 });
  near(quake.bishop, 1.015, 0.01); near(quake.spencer, 0.991, 0.01);
  // A thin weak layer: 1.24 to 1.27, far below the worst circle. Tension near the top makes this one slightly lower.
  const seam = analyse({ ground: [[20, 27.75], [43, 27.75], [67.5, 40], [84, 40]], soil: 0, floor: 20, soils: [soil(28.5, 20, 18.84), soil(0, 10, 18.84)], layers: [{ soil: 1, points: [[20, 27], [84, 27]] }, { soil: 0, points: [[20, 26.5], [84, 26.5]] }] });
  assert.ok(seam.lowest > 1.21 && seam.lowest < 1.27, `${seam.lowest}`); assert.equal(seam.governs, 'shape'); assert.ok(seam.circle.bishop > 1.45);
});

test('still water over a slope acts like buoyant weight, exactly', async () => {
  const { analyse, spencer, bishop, internals } = await load();
  const base = { ground, soil: 0, layers: [], floor: 20 }, dry = { ...base, soils: [soil(10, 22, 19 - 9.81)] }, wet = { ...base, soils: [soil(10, 22, 19)], gw: 9.81 };
  const c = analyse(dry).circle, cut = (s) => internals.slice(s, internals.roundBase(c), 200);
  for (const level of [36, 60]) {
    const s = cut({ ...wet, water: [[20, level], [70, level]] });
    near(spencer(s).F, spencer(cut(dry)).F, 1e-3); near(bishop(s, c), bishop(cut(dry), c), 1e-3);
  }
});

test('a flat slip matches the hand formula, and a many-sided slip matches its circle', async () => {
  const { analyse, spencer, internals } = await load();
  const s = internals.slice({ ground: [[0, 0], [10, 10], [30, 10]], soil: 0, soils: [soil(5, 25, 18)], layers: [] }, internals.lineBase([[0, 0], [20, 10]]), 100);
  const W = 18 * 50, a = Math.atan(0.5), L = Math.hypot(20, 10);
  near(spencer(s).F, (5 * L + W * Math.cos(a) * Math.tan(25 * Math.PI / 180)) / (W * Math.sin(a)), 1e-6);
  const c = analyse(three).circle, b = internals.roundBase(c), pts = Array.from({ length: 81 }, (_, i) => c.xa + (c.xb - c.xa) * i / 80).map((x) => [x, b.y(x)]);
  near(spencer(internals.slice(three, internals.lineBase(pts), 160)).F, c.spencer, 0.01);
});

test('anchors: moment by hand, partial bond, and those that miss', async () => {
  const { bishop, anchorAt, internals } = await load();
  const base = { ground, soil: 0, soils: [soil(20, 0, 19)], layers: [], floor: 20 };
  const c = await circleOf(base), rb = internals.roundBase(c), F = (anchors) => bishop(internals.slice({ ...base, anchors }, rb, 200), c);
  const a = { x: 40, x2: 68, y2: 22, bond: 5, T: 60 }, free = F([]);
  // With no friction the resistance is fixed, so only the driving moment changes: F = M / (M / F0 - T d).
  const y1 = 30, len = Math.hypot(28, 8), arm = Math.abs((68 - 40) * (y1 - c.cy) - (40 - c.cx) * (22 - y1)) / len;
  const n = 4000, resist = Array.from({ length: n }, (_, i) => c.xa + (i + 0.5) * (c.xb - c.xa) / n).reduce((t, x) => t + 20 * (c.xb - c.xa) / n / (1 - ((x - c.cx) / c.R) ** 2) ** 0.5, 0) * c.R;
  near(F([a]), resist / (resist / free - 60 * arm), 2e-3);
  assert.equal(anchorAt(base, a, rb).share, 1);
  const hit = anchorAt(base, a, rb), past = Math.hypot(68 - hit.x, 22 - hit.y);
  near(anchorAt(base, { ...a, bond: past * 2 }, rb).share, 0.5, 1e-9);
  near(F([{ ...a, bond: past * 2 }]), F([{ ...a, T: 30 }]), 1e-9);
  // A strong anchor in a flooded slope must not leave a false slip around its head, whatever the slicing.
  const { example, analyse, spencer } = await load();
  const deep = { ...example(), floor: -3, water: [[0, 20], [45, 20]], anchors: [{ x: 20, x2: 41, y2: 1, bond: 5, T: 200 }] }, got = analyse(deep);
  assert.ok(got.lowest > analyse({ ...deep, anchors: [] }).lowest);
  const fine = internals.slice(deep, internals.lineBase(got.shape.pts), 500);
  near(spencer(fine).F, got.shape.spencer, 0.01);
  assert.equal(anchorAt(base, { ...a, x2: 41, y2: 30 }, rb), null);
  assert.equal(F([{ ...a, x2: 41, y2: 30 }]), free);
});

test('agrees with the slip circle calculator, dry and with pore pressure', async () => {
  const { analyse } = await load();
  const { byId } = require('../lib/calculators');
  const { calculate } = require('../lib/engine');
  const c = byId.get('slip-circle');
  const other = Number(calculate(c, { H: '10', beta: '26.565051177', c: '10', phi: '22', g: '19', ru: '0', hard: '5' }).results[0].value);
  near(analyse({ ground, soil: 0, soils: [soil(10, 22, 19)], layers: [], floor: 20 }).circle.bishop, other, 0.01);
  // A soil weighing 19 with water at the surface has the pore pressure ratio 9.81/19.
  const wet = Number(calculate(c, { H: '10', beta: '26.565051177', c: '10', phi: '22', g: '19', ru: String(9.81 / 19), hard: '5' }).results[0].value);
  near(analyse({ ground, water: ground, gw: 9.81, soil: 0, soils: [soil(10, 22, 19)], layers: [], floor: 20 }).circle.bishop, wet, 0.01);
});

test('direction does not matter, layers that change nothing change nothing, and loads and water make it worse', async () => {
  const { analyse } = await load();
  const flip = (p) => p.map(([x, y]) => [90 - x, y]).reverse();
  const base = analyse(three).circle.bishop;
  near(analyse({ ...three, ground: flip(ground), layers: three.layers.map((l) => ({ ...l, points: flip(l.points) })) }).circle.bishop, base, 1e-3); // the search steps in another order
  const plain = { ground, soil: 0, soils: [soil(10, 25), soil(10, 25)], layers: [], floor: 20 };
  near(analyse({ ...plain, layers: [{ soil: 1, points: [[25, 22], [65, 31]] }] }).circle.bishop, analyse(plain).circle.bishop, 1e-9);
  assert.ok(analyse({ ...three, loads: [{ x1: 50, x2: 60, q: 40 }] }).circle.bishop < base);
  assert.ok(analyse({ ...three, water: [[20, 25], [30, 25], [50, 32], [70, 33]] }).circle.bishop < base);
  assert.equal(analyse({ ...plain, ground: [[0, 0], [10, 0]] }), null);
});

test('soil at a point is that of the lowest line above it', async () => {
  const { bandsAt, breaks } = await load();
  const s = { ground: [[0, 10], [10, 10]], soil: 0, layers: [{ soil: 1, points: [[0, 8], [10, 2]] }, { soil: 2, points: [[0, 2], [10, 8]] }] };
  assert.deepEqual(bandsAt(s, 1).map((b) => b.soil), [0, 1, 2]);
  assert.deepEqual(bandsAt(s, 9).map((b) => b.soil), [0, 2, 1]);
  assert.deepEqual(breaks(s), [0, 5, 10]);
});

test('cut, fill and stages', async () => {
  const { dig, heap, fill, excavate, analyse, blank, addStage, removeStage, removeSoil, sync, show, clean, example, bandsAt, floorOf } = await load();
  const area = (l) => l.slice(1).reduce((t, p, i) => t + (p[0] - l[i][0]) * (p[1] + l[i][1]) / 2, 0), flat = [[0, 5], [30, 5]];
  assert.deepEqual(dig(flat, [[10, 6], [12, 2], [16, 2], [18, 6]]), [[0, 5], [10.5, 5], [12, 2], [16, 2], [17.5, 5], [30, 5]]);
  assert.deepEqual(heap(flat, [[10, 5], [14, 9], [18, 5]]), [[0, 5], [10, 5], [14, 9], [18, 5], [30, 5]]);
  assert.deepEqual(dig(flat, [[10, 7], [20, 7]]), flat);
  assert.deepEqual(dig(flat, [[40, 2], [50, 2]]), flat);
  // An upright face where the line stops short of the ground, and a line past both ends of the drawing.
  near(area(flat) - area(dig(flat, [[10, 2], [20, 2]])), 30, 0.04);
  const pit = dig(flat, [[10, 2], [20, 2]]);
  assert.deepEqual(pit, [[0, 5], [9.99, 5], [10, 2], [20, 2], [20.01, 5], [30, 5]]);
  assert.deepEqual(dig(pit, [[10, 9], [20, 9]]), pit);
  assert.deepEqual(dig(pit, [[20, 3], [25, 3]]), [[0, 5], [9.99, 5], [10, 2], [20, 2], [20.01, 3], [25, 3], [25.01, 5], [30, 5]]);
  assert.deepEqual(dig(flat, [[-5, 3], [50, 3]]), [[0, 3], [30, 3]]);

  // Building the slope in two lifts gives the same answer as drawing it.
  const strong = { g: 19, gsat: 19, c: 10, phi: 22 }, m = blank();
  Object.assign(m.soils[0], strong); m.ground = [[20, 25], [70, 25]];
  addStage(m); fill(m, [[30, 25], [40, 30], [70, 30]]); Object.assign(m.soils[1], strong);
  addStage(m); fill(m, [[40, 30], [50, 35], [70, 35]]);
  assert.equal(m.soils.length, 2);
  const direct = { ground, soil: 0, soils: [strong], layers: [], floor: 20 };
  near(analyse({ ...m, floor: 20 }).lowest, analyse(direct).lowest, 0.005);
  sync(m);
  assert.deepEqual(m.stages[0].ground, [[20, 25], [70, 25]]);
  assert.deepEqual(m.stages[1].ground.at(-1), [70, 30]);

  // Deleting a soil renumbers every stage, once.
  const e = example();
  assert.equal(e.stages.length, 3);
  removeSoil(e, 1);
  assert.deepEqual(e.stages.map((s) => s.layers.map((l) => l.soil)), [[0, 1], [0, 1], [0, 1]]);
  assert.deepEqual(clean(JSON.parse(JSON.stringify(e))), e);
  removeStage(e, 0); assert.equal(e.stages.length, 2); assert.deepEqual(e.water, e.stages[0].water);
  // Files from before stages still open.
  const { stages, at, ...old } = example();
  assert.equal(clean(old).stages.length, 1); assert.deepEqual(clean(old).ground, old.ground);
  assert.throws(() => clean({ soils: [{}], stages: [null] }));

  // Cut below two lines drawn lowest first: the lowest still names the soil.
  const s = { ground: [[0, 1], [10, 1]], soil: 0, layers: [{ soil: 2, points: [[0, 3], [10, 3]] }, { soil: 1, points: [[0, 6], [10, 6]] }] };
  assert.deepEqual(bandsAt(s, 5).map((b) => b.soil), [2]);
  const trench = example(), F = (i) => { show(trench, i); return analyse({ ...trench, floor: floorOf(trench) }).lowest; };
  const built = F(0); show(trench, 2); excavate(trench, [[0, 5], [45, 5]].map(([x]) => [x, 50]));
  assert.ok(F(2) < built);
});

test('steep faces: found in a wide drawing, both ways round, and straight slips balance', async () => {
  const { analyse, spencer, internals } = await load();
  const soils = [{ c: 8, phi: 28, g: 18, gsat: 20 }], turn = (p, w) => p.map(([x, y]) => [w - x, y]).reverse();
  const run = (ground) => analyse({ ground, soil: 0, soils, layers: [], floor: 1 });
  const wide = run([[0, 5], [20, 5], [20.8, 9], [50, 9]]), back = run(turn([[0, 5], [20, 5], [20.8, 9], [50, 9]], 50)), close = run([[14, 5], [20, 5], [20.8, 9], [28, 9]]);
  near(wide.circle.bishop, 0.9574, 0.02); // lowest of a separate fine sweep
  for (const r of [back, close]) { near(r.circle.bishop, wide.circle.bishop, 0.003); near(r.lowest, wide.lowest, 0.01); }
  // Planes through the toe of the steep face, against the closed form.
  for (const deg of [20, 35, 50]) {
    const a = deg * Math.PI / 180, end = 20 + 4 / Math.tan(a), L = 4 / Math.sin(a), W = 18 * 4 * (end - 20 - 0.8) / 2;
    const s = internals.slice({ ground: [[0, 5], [20, 5], [20.8, 9], [50, 9]], soil: 0, soils, layers: [] }, internals.lineBase([[20, 5], [end, 9]]), 100);
    near(spencer(s).F, (8 * L + W * Math.cos(a) * Math.tan(28 * Math.PI / 180)) / (W * Math.sin(a)), 1e-3);
  }
});

test('walls and footings: weight, no slip through concrete, and links', async () => {
  const { analyse, internals, blank, addWall, blocksOf, withBuilt, checkLink, problems, clean, heightAt, floorOf, toDxf, fromDxf, sync } = await load();
  const base = { ground: [[0, 0], [10, 10], [40, 10]], soil: 0, soils: [{ c: 5, phi: 25, g: 18, gsat: 20 }], layers: [], floor: -20 };
  const slip = internals.lineBase([[0, 0], [8, 1], [16, 4], [22, 10]]), cut = (more) => internals.slice({ ...base, ...more }, slip, 200), sum = (s, k) => s.reduce((t, i) => t + i[k], 0);
  const block = { x1: 10, x2: 13, y1: 6, y2: 8 };
  // 6 m2 of concrete in place of soil, dry and then half under water.
  near(sum(cut({ blocks: [block] }), 'W') - sum(cut({}), 'W'), 6 * (24 - 18), 1e-6);
  const water = [[0, 7], [40, 7]];
  near(sum(cut({ blocks: [block], water }), 'W') - sum(cut({ water }), 'W'), 3 * (24 - 18) + 3 * (24 - 20), 1e-6);
  // The same weight as soil changes nothing at all.
  near(sum(cut({ blocks: [block], gc: 18, kh: 0.2 }), 'm'), sum(cut({ kh: 0.2 }), 'm'), 1e-2); // slices start at different places
  assert.equal(cut({ blocks: [{ x1: 10, x2: 13, y1: 1, y2: 3 }] }), null);
  assert.equal(cut({ blocks: [{ x1: 11, x2: 11.3, y1: 0, y2: 9 }] }), null);
  assert.ok(cut({ blocks: [{ x1: 10, x2: 13, y1: -3, y2: -1 }] }));

  // Two touching blocks can part along their joint, but one body cannot.
  const joint = internals.lineBase([[12, 10], [13, 5], [16, 5], [22, 10]]), pair = [{ x1: 13.1, x2: 16, y1: 4, y2: 5 }, { x1: 13.1, x2: 14, y1: 5, y2: 9 }];
  assert.equal(internals.slice({ ...base, blocks: pair.map((b) => ({ ...b, y2: b.y2 - 0.01, y1: b.y1 + 0.01, body: 0 })) }, internals.lineBase([[0, 0], [13, 4.5], [16, 4.5], [22, 10]]), 50), null);
  assert.ok(internals.slice({ ...base, blocks: [pair[0]] }, joint, 50));
  assert.equal(internals.slice({ ...base, blocks: pair.map((b) => ({ ...b, body: 0 })) }, joint, 50), null);

  for (const flip of [1, -1]) {
    const turn = (p) => (flip > 0 ? p : p.map(([x, y]) => [50 - x, y]).reverse()), m = blank();
    Object.assign(m.soils[0], { c: 8, phi: 28, g: 18, gsat: 20 });
    m.ground = turn([[0, 5], [20, 5], [20.8, 9], [50, 9]]);
    const bare = analyse({ ...m, floor: floorOf(m) }).lowest, x = flip > 0 ? 19 : 31;
    const w = addWall(m, [x, 5], [x, 9]);
    assert.equal(w.side, flip);
    Object.assign(m.soils[1], { c: 0, phi: 34, g: 19, gsat: 21 });
    assert.deepEqual(problems(m), []);
    near(heightAt(withBuilt(m).ground, x + flip * 0.2), 9, 1e-9);
    const section = { ...withBuilt(m), floor: floorOf(m) }, r = analyse(section);
    assert.ok(r.lowest > bare + 0.2, `${r.lowest} against ${bare}`);
    const y = r.governs === 'shape' ? (v) => heightAt(r.shape.pts, v) : (v) => r.circle.cy - Math.sqrt(r.circle.R ** 2 - (v - r.circle.cx) ** 2);
    const [a, b] = r.governs === 'shape' ? [r.shape.pts[0][0], r.shape.pts.at(-1)[0]] : [r.circle.xa, r.circle.xb];
    for (const q of section.blocks) for (let v = q.x1 + 0.01; v < q.x2; v += 0.05) if (v > a && v < b) assert.ok(y(v) <= q.y1 + 0.01 || y(v) >= q.y2 - 0.01);
    const url = new URL(checkLink(m, w), 'http://x');
    assert.equal(url.pathname, '/calculators/retaining-wall');
    assert.deepEqual(['H', 'phi', 'g'].map((k) => Number(url.searchParams.get(k))), [w.H, 28, 18]); // the heel reaches past the narrow fill into natural soil
    near(Number(url.searchParams.get('db')), 28 * 2 / 3, 1e-3);
    const beta = Number(url.searchParams.get('beta')), up = heightAt(m.ground, x + flip * (w.ts + w.H)) - 9;
    near(beta, Math.max(0, Math.atan(up / w.H) * 180 / Math.PI), 1e-3);
    sync(m);
    assert.deepEqual(clean(JSON.parse(JSON.stringify(m))), m);
    const back = fromDxf(toDxf(m));
    assert.equal(back.skipped, blocksOf(w).length); assert.deepEqual(back.model.ground, m.ground);
    w.base += 3;
    assert.match(problems(m).join(), /above the ground/);
  }
  // A footing presses like a load of the same size.
  const f = { ...blank(), ...base, ground: [[0, 0], [10, 0], [20, 8], [40, 8]], built: [{ kind: 'footing', x: 24, base: 7, B: 2, t: 0.5, V: 300 }] }, s = withBuilt(f);
  assert.deepEqual(s.loads, [{ x1: 23, x2: 25, q: 150 }]);
  assert.ok(analyse(s).lowest < analyse({ ...f, built: [] }).lowest);
  assert.equal(new URL(checkLink({ ...f }, f.built[0]), 'http://x').searchParams.get('D'), '1');
});

test('DXF goes out and comes back, and CAD shapes are read', async () => {
  const { example, toDxf, fromDxf, clean, problems, blank } = await load();
  const m = example();
  assert.deepEqual(problems(m), []);
  assert.deepEqual(clean(JSON.parse(JSON.stringify(m))), m);
  const { model, skipped } = fromDxf(toDxf(m, { circle: { cx: 20, cy: 25, R: 18, xa: 10, xb: 30 } }));
  assert.deepEqual([model.ground, model.water, model.layers.map((l) => l.points)], [m.ground, m.water, m.layers.map((l) => l.points)]);
  assert.equal(skipped, 1);
  const cad = ['0', 'SECTION', '2', 'ENTITIES', '0', 'LWPOLYLINE', '8', 'TOP', '90', '3', '10', '20', '20', '5', '10', '10', '20', '3', '10', '0', '20', '3', '0', 'LINE', '8', 'clay', '10', '0', '20', '1', '11', '20', '21', '2', '0', 'CIRCLE', '8', 'x', '10', '1', '20', '1', '40', '2', '0', 'ENDSEC', '0', 'EOF'].join('\n');
  const got = fromDxf(cad).model;
  assert.deepEqual([got.ground, got.layers[0].points], [[[0, 3], [10, 3], [20, 5]], [[0, 1], [20, 2]]]);
  assert.throws(() => fromDxf('hello'), /DXF/);
  for (const bad of [null, {}, { soils: [] }, { soils: [{}], ground: [[1, 1], [0, 0]] }]) assert.throws(() => clean(bad));
  assert.equal(clean({ soils: [{ colour: '"><script>' }] }).soils[0].colour, blank().soils[0].colour);
});
