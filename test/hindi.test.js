'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { groups } = require('../lib/calculators');
const { INFO } = require('../lib/calculators/info');

const SAME = new Set(['Vesic', 'Hansen', 'Meyerhof', 'Terzaghi', 'AASHTO LRFD']);
test('every calculator name, summary, input and pop-up has Hindi wording', async () => {
  const { hindi } = await import('../public/js/hi.js'), missing = new Set();
  const need = (text) => { if (text && !SAME.has(text) && !hindi(text)) missing.add(text); };
  for (const g of groups) {
    need(g.title);
    for (const c of g.items) {
      need(c.title); need(c.summary);
      for (const f of c.fields.flatMap((x) => [x, ...(x.columns ?? [])])) { need(f.label); f.options?.forEach((o) => need(o.label)); }
      for (const i of Object.values(INFO[c.id])) { need(i.text); i.typical?.forEach(([name]) => need(name)); }
    }
  }
  assert.deepEqual([...missing], []);
  assert.equal(hindi('Combination 2, design load'), 'संयोजन 2, डिज़ाइन भार');
  assert.equal(hindi('Enter in kPa, more than 0, at most 50'), 'kPa में भरें, 0 से अधिक, 50 या कम');
  assert.equal(hindi('Something new'), null);
});
