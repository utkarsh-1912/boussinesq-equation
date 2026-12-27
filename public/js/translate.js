import { typeset } from './dom.js';

// Lays another language over the English pages. Whole texts are matched, so numbers, formulas and names stay as they are.
export function translator({ PAIRS, SAY }) {
  const words = new Map(PAIRS.trim().split('\n').map((l) => l.split('|')));
  const word = (t) => words.get(t) ?? words.get(t[0].toUpperCase() + t.slice(1)) ?? t;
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
    [/^About (.+)$/, (_, what) => SAY.about(word(what))],
  ];
  return (text) => {
    const t = text.trim();
    let found = words.get(t);
    for (const [shape, make] of SHAPES) { if (found) break; if (shape.test(t)) found = t.replace(shape, make); }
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
