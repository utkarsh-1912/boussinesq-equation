'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { groups } = require('../lib/calculators');
const { calculate } = require('../lib/engine');
const { INFO, CHECKED } = require('../lib/calculators/info');

const SAME = new Set(['Vesic', 'Hansen', 'Meyerhof', 'Terzaghi', 'AASHTO LRFD']);
const SAMPLE = {
  hi: ['संयोजन 2, डिज़ाइन भार', 'kPa में भरें, 0 से अधिक, 50 या कम'], zh: ['组合 2，设计荷载', '单位：kPa，大于 0，不大于 50'], fr: ['Combinaison 2, charge de calcul', 'À saisir en kPa, plus de 0, au plus 50'],
};
const keys = (l) => l.PAIRS.trim().split('\n').map((x) => x.split('|')[0]);

for (const [code, sample] of Object.entries(SAMPLE)) {
  test(`every calculator name, summary, input and pop-up has ${code} wording`, async () => {
    const { translator } = await import('../public/js/translate.js'), language = await import(`../public/js/lang/${code}.js`), say = translator(language), missing = new Set();
    const need = (text) => { if (text && !SAME.has(text) && !say(text)) missing.add(text); };
    for (const g of groups) {
      need(g.title);
      for (const c of g.items) {
        need(CHECKED[c.id]);
        need(c.title); need(c.summary);
        c.assumptions.forEach(need);
        const out = calculate(c, Object.fromEntries(c.fields.map((f) => [f.id, f.def])), { decimals: 3 });
        [...out.results, ...out.working].forEach((r) => need(r.label));
        for (const f of c.fields.flatMap((x) => [x, ...(x.columns ?? [])])) { need(f.label); f.options?.forEach((o) => need(o.label)); }
        for (const i of Object.values(INFO[c.id])) { need(i.text); i.typical?.forEach(([name]) => need(name)); }
      }
    }
    assert.deepEqual([...missing], []);
    assert.equal(say('Combination 2, design load'), sample[0]);
    assert.equal(say('Enter in kPa, more than 0, at most 50'), sample[1]);
    assert.equal(say('Something new'), null);
    // Joined labels leave no English behind.
    for (const t of ['Reading 1, earthquake stress ratio', 'Reading 1, clean-sand blow count', 'Test 2, middle of circle', 'Effective stress at the base of layer 3']) assert.doesNotMatch(say(t), /earthquake|clean|middle|Effective stress/);
  });
}
test('the languages cover the same texts, and keep the numbers in them', async () => {
  const all = await Promise.all(Object.keys(SAMPLE).map((c) => import(`../public/js/lang/${c}.js`)));
  const first = keys(all[0]).sort();
  for (const l of all) {
    assert.equal(new Set(keys(l)).size, keys(l).length);
    assert.deepEqual(keys(l).sort(), first);
    for (const pair of l.PAIRS.trim().split('\n')) {
      const [en, own] = pair.split('|');
      for (const n of en.match(/\d+\.\d+/g) ?? []) assert.ok(own.includes(n), pair);
    }
  }
});

test('the workspace messages are worded in every language, with names and numbers kept', async () => {
  const { readFileSync } = require('node:fs'), { translator } = await import('../public/js/translate.js');
  // Example data, and column names that a file must have as they are.
  const KEEP = /^(Borehole,Distance|Force \(kN\/m\)|Trench at the toe|Road embankment|Soft silty clay|The ground is flat$|Click points along the 7,|No borehole could be used\. 7)/;
  for (const code of Object.keys(SAMPLE)) {
    const say = translator(await import(`../public/js/lang/${code}.js`)), missing = new Set();
    for (const file of ['app', 'model', 'holes', 'fem', 'settle']) {
      const source = readFileSync(`${__dirname}/../public/js/section/${file}.mjs`, 'utf8').replace(/^\s*\/\/.*$/gm, '');
      for (const m of source.matchAll(/'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)) {
        const raw = m[1] ?? m[2];
        if (/\$\{[^}]*[?`]/.test(raw) || raw.includes('\\p{')) continue; // put together from other parts
        const text = raw.replace(/\$\{[^}]*(\{[^}]*\}[^}]*)*\}/g, '7').trim();
        if (/[A-Za-z]{3}.* .*[A-Za-z]{2}/.test(text) && /^[A-Z7“]/.test(text) && !KEEP.test(text) && !say(text)) missing.add(text);
      }
    }
    assert.deepEqual([...missing], [], code);
    const own = say('Sand (old): enter unit weight above water, cohesion.');
    assert.ok(own.includes('Sand (old)') && !/unit weight|cohesion/.test(own), own);
    assert.ok(say('Imported 3 boreholes. The ground and layers are drawn from them.').includes('3'));
    assert.equal(say('Imported 3 boreholes. Something new.'), null);
  }
  // The gaps are the same in every language.
  const gaps = (t) => (t.match(/\{w?\d\}/g) ?? []).sort().join();
  for (const code of Object.keys(SAMPLE)) for (const pair of (await import(`../public/js/lang/${code}.js`)).PAIRS.trim().split('\n')) { const [en, own] = pair.split('|'); assert.equal(gaps(own), gaps(en), pair); }
});
