import { typeset } from './dom.js';

// Lays another language over the English pages. Whole texts are matched, so numbers, formulas and names stay as they are.
export function translator({ PAIRS, SAY }) {
  const words = new Map(PAIRS.trim().split('\n').map((l) => l.split('|')));
  const word = (t) => words.get(t) ?? words.get(t[0].toUpperCase() + t.slice(1)) ?? t;
  // Texts with gaps: {1} keeps what stands there, such as a name or number, and {w1} is worded too. The most specific come first.
  const gaps = [...words].filter(([t]) => /\{w?\d\}/.test(t)).sort((a, b) => b[0].replace(/\{w?\d\}/g, '').length - a[0].replace(/\{w?\d\}/g, '').length)
    .map(([t, own]) => ({ shape: new RegExp(`^${t.split(/\{w?\d\}/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)')}$`), names: t.match(/\{w?\d\}/g), own }));
  const fill = (t) => {
    for (const { shape, names, own } of gaps) {
      const m = t.match(shape);
      if (m) return own.replace(/\{w?\d\}/g, (g) => { const v = m[names.indexOf(g) + 1]; return g[1] === 'w' ? fill(v) ?? v.split(', ').map(word).join(SAY.comma) : v; });
    }
    return null;
  };
  // Sentences with a number or a name inside.
  const SHAPES = [
    [/^Combination (\d), (.+)$/, (_, n, rest) => SAY.combination(n, word(rest))],
    [/^Typical values(.*)$/, (_, u) => SAY.typical(u)],
    [/^Options: (.+)\.$/, (_, list) => SAY.options(list.split(', ').map(word))],
    [/^(?:Enter in (.+?)|No unit)((?:, (?:more than|at least|less than|at most) [\d.e+-]+)*)$/, (_, u, limits) => (u ? SAY.enter(SAY[u] ?? u) : SAY.none)
      + limits.replace(/, (more than|at least|less than|at most) ([\d.e+-]+)/g, (__, w, n) => SAY.comma + SAY[w](n))],
    [/^(Reading|Test) (\d+), (.+)$/, (_, w, n, rest) => `${word(w)} ${n}${SAY.comma}${word(rest)}`],
    [/^Effective stress at the base of layer (\d+)$/, (_, n) => `${word('Effective stress at the base')}${SAY.comma}${SAY.layer(n)}`],
    [/^Layer (\d+)$/, (_, n) => SAY.layer(n)],
    [/^(Meets|Below) ([\d.e+-]+(?: \S+)?)$/, (_, w, n) => (w === 'Meets' ? SAY.meets(n) : SAY.below(n))],
    [/^(Enlarge|Rename|Duplicate|Delete|Remove|Update|Move up|Move down|Move) (.+)$/, (_, w, what) => SAY.doing(word(w), what.replace(/^layer (\d+)$/, (__, n) => SAY.layer(n)))],
    [/^(.+) \((\S+)\)$/, (all, name, unit) => (words.has(name) ? `${words.get(name)} (${unit})` : all)],
    [/^(.+), (\S+)$/, (all, name, unit) => (words.has(name) && !words.has(unit) ? `${words.get(name)}${SAY.comma}${unit}` : all)],
    [/^About (.+)$/, (_, what) => SAY.about(word(what))],
  ];
  return (text) => {
    const t = text.trim();
    let found = words.get(t) ?? fill(t);
    for (const [shape, make] of SHAPES) { if (found) break; if (shape.test(t)) { const next = t.replace(shape, make); if (next !== t) found = next; } }
    if (!found) { // several sentences, if every one of them is known
      const parts = t.split(/(?<=[.?!]) (?=\S)/), own = parts.length > 1 && parts.map((p) => words.get(p) ?? fill(p));
      if (own && own.every(Boolean)) found = own.join(SAY.comma === '，' ? '' : ' ');
    }
    return found ? text.replace(t, () => found) : null;
  };
}

const ATTRIBUTES = ['aria-label', 'placeholder', 'data-label', 'data-tip'];
export function start(language) {
  const say = translator(language);
  const turn = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      // Names a person typed, and code, are left alone.
      if (node.parentElement?.closest('script, style, .soil-name, [data-own]')) return;
      const next = say(node.data);
      if (next && next !== node.data) node.data = next;
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    for (const a of ATTRIBUTES) { const next = node.hasAttribute(a) && say(node.getAttribute(a)); if (next) node.setAttribute(a, next); }
    if (node.dataset?.said) { const next = say(node.dataset.said); if (next) { node.textContent = next; typeset(node); } if (next) return; }
    for (const child of node.childNodes) turn(child);
  };
  document.documentElement.lang = language.LANG;
  turn(document.body);
  new MutationObserver((list) => list.forEach((c) => { if (c.type === 'childList') c.addedNodes.forEach(turn); else turn(c.target); }))
    .observe(document.body, { childList: true, subtree: true, characterData: true });
}
