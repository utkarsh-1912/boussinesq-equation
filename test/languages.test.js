'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { groups } = require('../lib/calculators');
const { INFO } = require('../lib/calculators/info');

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
        need(c.title); need(c.summary);
        for (const f of c.fields.flatMap((x) => [x, ...(x.columns ?? [])])) { need(f.label); f.options?.forEach((o) => need(o.label)); }
        for (const i of Object.values(INFO[c.id])) { need(i.text); i.typical?.forEach(([name]) => need(name)); }
      }
    }
    assert.deepEqual([...missing], []);
    assert.equal(say('Combination 2, design load'), sample[0]);
    assert.equal(say('Enter in kPa, more than 0, at most 50'), sample[1]);
    assert.equal(say('Something new'), null);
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
