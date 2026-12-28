import { svg } from './dom.js';

// Cross-sections that follow the inputs. Every size is drawn to one scale. `get(id)` gives { v, known, text }:
// v is a usable number (an example until the person types one), text is what to print beside the symbol.
const PAD = { l: 60, r: 72, t: 34, b: 40 };

function sheet(host, x0, x1, y0, y1) {
  const W = host.clientWidth, H = Math.round(Math.min(330, Math.max(210, W * 0.6)));
  const s = Math.min((W - PAD.l - PAD.r) / (x1 - x0), (H - PAD.t - PAD.b) / (y1 - y0));
  const left = PAD.l + (W - PAD.l - PAD.r - s * (x1 - x0)) / 2, top = PAD.t + (H - PAD.t - PAD.b - s * (y1 - y0)) / 2;
  return { root: svg('svg', { width: W, height: H, role: 'img' }), X: (x) => left + (x - x0) * s, Y: (y) => top + (y1 - y) * s, W, H };
}
const poly = (d, cls, points, ids) => svg('path', { class: cls, 'data-for': ids, d: `M${points.map(([x, y]) => `${d.X(x)} ${d.Y(y)}`).join('L')}Z` });

/** Symbol with its subscript, then the value once it has been entered. */
function label(x, y, id, [main, sub], g, anchor = 'middle') {
  const text = svg('text', { x, y, 'text-anchor': anchor }, svg('tspan', { class: 'v' }, main));
  if (sub) text.append(svg('tspan', { class: 'v sub', dy: 4 }, sub));
  const rest = svg('tspan', sub ? { dy: -4 } : {}, g.known ? ` = ${g.text}` : '\u200b');
  text.append(rest);
  return text;
}
function across(id, x1, x2, y, name, g, below = false) {
  return svg('g', { class: g.known ? 'dim' : 'dim faint', 'data-for': id },
    svg('path', { d: `M${x1} ${y}H${x2}M${x1} ${y - 5}v10M${x2} ${y - 5}v10` }), label((x1 + x2) / 2, below ? y + 18 : y - 7, id, name, g));
}
function upright(id, x, y1, y2, name, g, side) {
  return svg('g', { class: g.known ? 'dim' : 'dim faint', 'data-for': id },
    svg('path', { d: `M${x} ${y1}V${y2}M${x - 5} ${y1}h10M${x - 5} ${y2}h10` }),
    label(x + (side === 'left' ? -9 : 9), (y1 + y2) / 2 + 4, id, name, g, side === 'left' ? 'end' : 'start'));
}

function footing(host, get) {
  const B = get('B'), D = get('D'), dw = get('dw'), ecc = get.has('ecc') ? get('ecc') : { known: false, v: 0, text: '' };
  const b = B.v, depth = D.v + 1.2 * b, t = D.v > 0 ? Math.min(0.28 * b, D.v * 0.6) : 0.2 * b;
  const d = sheet(host, -1.5 * b, 1.5 * b, -depth, 0.5 * b);
  const wet = Math.min(dw.v, depth);
  d.root.append(poly(d, 'soil', [[-1.5 * b, 0], [1.5 * b, 0], [1.5 * b, -wet], [-1.5 * b, -wet]], 'c phi g'));
  if (dw.v < depth) {
    d.root.append(poly(d, 'water', [[-1.5 * b, -wet], [1.5 * b, -wet], [1.5 * b, -depth], [-1.5 * b, -depth]], 'c phi gsat gw'),
      svg('path', { class: 'level', d: `M${d.X(-1.5 * b)} ${d.Y(-wet)}H${d.X(1.5 * b)}` }));
  }
  d.root.append(svg('path', { class: 'ground', d: `M${d.X(-1.5 * b)} ${d.Y(0)}H${d.X(1.5 * b)}` }),
    poly(d, 'concrete', [[-b / 2, -D.v], [b / 2, -D.v], [b / 2, t - D.v], [0.12 * b, t - D.v], [0.12 * b, 0.3 * b], [-0.12 * b, 0.3 * b], [-0.12 * b, t - D.v], [-b / 2, t - D.v]], 'shape'));
  const at = d.X(ecc.known ? ecc.v : 0), tip = d.Y(0.3 * b);
  d.root.append(svg('path', { class: 'load', 'data-for': 'ecc', d: `M${at} ${tip - 28}V${tip - 3}m-5-7 5 7 5-7` }));
  if (ecc.known && ecc.v > 0) d.root.append(svg('g', { class: 'dim', 'data-for': 'ecc' }, label(at + 9, tip - 16, 'ecc', ['e'], ecc, 'start')));
  if (D.v > 0) d.root.append(upright('D', d.X(-0.85 * b), d.Y(0), d.Y(-D.v), ['D'], D, 'left'));
  d.root.append(across('B', d.X(-b / 2), d.X(b / 2), d.Y(-D.v) + 14, ['B'], B, true));
  if (dw.v < depth && dw.v > 0) d.root.append(upright('dw', d.X(0.85 * b), d.Y(0), d.Y(-dw.v), ['d', 'w'], dw, 'right'));
  else if (dw.known && dw.v > 0) d.root.append(svg('g', { class: 'dim', 'data-for': 'dw' }, svg('text', { x: d.W / 2, y: d.H - 12, 'text-anchor': 'middle' }, `Water is ${dw.text} down, below this view`)));
  return d.root;
}

function wall(host, get) {
  const [H, B, toe, ts, tb, beta, q0] = ['H', 'B', 'toe', 'ts', 'tb', 'beta', 'q0'].map(get);
  const h = H.v, right = Math.max(B.v, toe.v + ts.v) + 0.4 * h, left = -0.2 * h, face = toe.v + ts.v, up = Math.tan((beta.known ? Math.min(45, Math.max(0, beta.v)) : 0) * Math.PI / 180), top = h + (right - face) * up;
  const d = sheet(host, left, right, 0, top);
  d.root.append(poly(d, 'soil', [[face, h], [right, top], [right, 0], [B.v, 0], [B.v, tb.v], [face, tb.v]], 'g phi'),
    poly(d, 'soil', [[left, tb.v], [0, tb.v], [0, 0], [left, 0]]),
    poly(d, 'concrete', [[0, 0], [B.v, 0], [B.v, tb.v], [face, tb.v], [face, h], [toe.v, h], [toe.v, tb.v], [0, tb.v]], 'gc'),
    svg('path', { class: 'base', 'data-for': 'db qa', d: `M${d.X(0)} ${d.Y(0)}H${d.X(B.v)}` }),
    svg('path', { class: 'ground', d: `M${d.X(left)} ${d.Y(tb.v)}H${d.X(0)}M${d.X(face)} ${d.Y(h)}L${d.X(right)} ${d.Y(top)}` }));
  if (up > 0) d.root.append(svg('path', { class: 'aid', d: `M${d.X(face)} ${d.Y(h)}H${d.X(right)}` }), svg('g', { class: 'dim', 'data-for': 'beta' }, label(d.X(face) + 0.55 * (d.X(right) - d.X(face)), d.Y(h) + 16, 'beta', ['β'], beta, 'middle')));
  if (q0.known && q0.v > 0) {
    const from = d.X(face) + 34, n = Math.max(2, Math.floor((d.X(right) - from) / 18));
    for (let i = 0; i <= n; i++) d.root.append(svg('path', { class: 'load', 'data-for': 'q0', d: `M${from + (d.X(right) - from) * i / n} ${d.Y(h) - 16 - (from - d.X(face) + (d.X(right) - from) * i / n) * up}v13m-3-4 3 4 3-4` }));
  }
  d.root.append(upright('H', d.X(right) + 8, d.Y(h), d.Y(0), ['H'], H, 'right'),
    across('B', d.X(0), d.X(B.v), d.Y(0) + 12, ['B'], B, true),
    across('ts', d.X(toe.v), d.X(face), d.Y(h) - 8, ['t', 's'], ts),
    upright('tb', d.X(0) - 10, d.Y(tb.v), d.Y(0), ['t', 'b'], tb, 'left'));
  if (toe.v > 0) d.root.append(across('toe', d.X(0), d.X(toe.v), d.Y(tb.v) - 10, ['L', 't'], toe));
  return d.root;
}

function slope(host, get) {
  const H = get('H'), beta = get('beta'), hard = get('hard');
  const h = H.v, run = h / Math.tan(beta.v * Math.PI / 180);
  const stops = hard.known && hard.v <= 1.5 * h;
  const low = -(stops ? hard.v + 0.12 * h : 0.35 * h), left = -0.6 * h, right = run + 0.7 * h;
  const d = sheet(host, left, right, low, h);
  d.root.append(poly(d, 'soil', [[left, 0], [0, 0], [run, h], [right, h], [right, low], [left, low]], 'c phi g ru'));
  if (stops) {
    d.root.append(poly(d, 'rock', [[left, -hard.v], [right, -hard.v], [right, low], [left, low]], 'hard'));
    if (hard.v > 0) d.root.append(upright('hard', d.X(left) + 14, d.Y(0), d.Y(-hard.v), ['D', 'h'], hard, 'right'));
  }
  const r = Math.min(46, Math.max(24, d.X(run) - d.X(0))), a = beta.v * Math.PI / 180, x = d.X(0), y = d.Y(0);
  d.root.append(svg('path', { class: 'ground', d: `M${d.X(left)} ${y}H${x}L${d.X(run)} ${d.Y(h)}H${d.X(right)}` }),
    svg('path', { class: 'aid', d: `M${x} ${y}H${d.X(right)}` }),
    svg('g', { class: beta.known ? 'dim' : 'dim faint', 'data-for': 'beta' }, svg('path', { d: `M${x + r} ${y}A${r} ${r} 0 0 0 ${x + r * Math.cos(a)} ${y - r * Math.sin(a)}` }),
      label(x + r + 8, y - 8, 'beta', ['β'], beta, 'start')),
    upright('H', d.X(right) + 8, d.Y(h), y, ['H'], H, 'right'));
  return d.root;
}

/** A small cross where the stress is wanted, with its distances. */
function target(d, get, x, z, idX, nameX, from = 0, clear = -Infinity) {
  const X = d.X(x.v), Y = d.Y(-z.v), out = [svg('path', { class: 'point', 'data-for': `${idX} z`, d: `M${X - 7} ${Y}h14M${X} ${Y - 7}v14` }), svg('circle', { class: 'point', cx: X, cy: Y, r: 4 })];
  out.push(svg('path', { class: 'aid', d: `M${X} ${d.Y(0)}V${Y}` }), upright('z', Math.max(X, clear) + 14, d.Y(0), Y, ['z'], z, 'right'));
  if (Math.abs(d.X(x.v) - d.X(from)) > 6) out.push(across(idX, Math.min(d.X(from), X), Math.max(d.X(from), X), Y + 18, nameX, x, true));
  return out;
}
const surface = (d, x0, x1, low) => [poly(d, 'soil', [[x0, 0], [x1, 0], [x1, low], [x0, low]]), svg('path', { class: 'ground', d: `M${d.X(x0)} ${d.Y(0)}H${d.X(x1)}` })];
const arrow = (x, y, long, ids) => svg('path', { class: 'load', 'data-for': ids, d: `M${x} ${y - long}V${y - 3}m-4-6 4 6 4-6` });

function point(host, get) {
  const x = get('x'), z = get('z'), Q = get(get.has('Q') ? 'Q' : 'q'), reach = Math.max(Math.abs(x.v), z.v * 0.6);
  const d = sheet(host, Math.min(0, x.v) - 0.5 * reach, Math.max(0, x.v) + 0.6 * reach, -1.25 * z.v, 0.35 * z.v);
  const at = d.X(0);
  d.root.append(...surface(d, Math.min(0, x.v) - 0.5 * reach, Math.max(0, x.v) + 0.6 * reach, -1.25 * z.v), arrow(at, d.Y(0), 40, get.has('Q') ? 'Q' : 'q'),
    svg('g', { class: Q.known ? 'dim' : 'dim faint', 'data-for': get.has('Q') ? 'Q' : 'q' }, label(at + 10, d.Y(0) - 26, 'Q', [get.has('Q') ? 'Q' : 'q'], Q, 'start')), ...target(d, get, x, z, 'x', ['x']));
  return d.root;
}

function spread(host, get) {
  const round = get.has('a'), idX = round ? 'r' : 'x', x = get(idX), z = get('z'), w = get(round ? 'a' : 'B'), q0 = get('q0'), rising = get.choice('shape') === 'triangle';
  const half = round ? w.v : w.v / 2, reach = Math.max(half, z.v * 0.5), x0 = Math.min(-half, x.v) - 0.35 * reach, x1 = Math.max(half, x.v) + 0.6 * reach;
  const d = sheet(host, x0, x1, -1.3 * z.v, 0.35 * z.v), a = d.X(-half), b = d.X(half), y = d.Y(0), n = Math.max(2, Math.round((b - a) / 20));
  d.root.append(...surface(d, x0, x1, -1.3 * z.v));
  for (let i = 0; i <= n; i++) { const long = rising ? 26 * i / n : 26; if (long > 7) d.root.append(arrow(a + (b - a) * i / n, y, long, 'q0 shape')); }
  d.root.append(svg('path', { class: 'load', 'data-for': 'q0 shape', d: rising ? `M${a} ${y}L${b} ${y - 26}` : `M${a} ${y - 26}H${b}` }),
    svg('g', { class: q0.known ? 'dim' : 'dim faint', 'data-for': 'q0' }, label((a + b) / 2, y - 34, 'q0', ['q', '0'], q0)),
    round ? across('a', d.X(0), b, y + 12, ['a'], w, true) : across('B', a, b, y + 12, ['B'], w, true), ...target(d, get, x, z, idX, [idX], 0, b));
  return d.root;
}

function several(host, get) {
  const n = get.count('loads'), x = get('x'), z = get('z');
  const list = Array.from({ length: n }, (_, i) => ({ i, at: get(`loads.${i}.x`), wide: get.choice(`loads.${i}.kind`) === 'point' ? null : get(`loads.${i}.B`) }));
  const ends = list.flatMap(({ at, wide }) => [at.v - (wide?.v || 0) / 2, at.v + (wide?.v || 0) / 2]).concat(x.v);
  const lo = Math.min(...ends), hi = Math.max(...ends), pad = Math.max(0.15 * (hi - lo), 0.4 * z.v);
  const d = sheet(host, lo - pad, hi + pad, -1.3 * z.v, 0.35 * z.v);
  d.root.append(...surface(d, lo - pad, hi + pad, -1.3 * z.v));
  for (const { i, at, wide } of list) {
    const ids = `loads.${i}.Q loads.${i}.x loads.${i}.B loads.${i}.kind`, mid = d.X(at.v), half = wide ? (d.X(at.v + wide.v / 2) - mid) : 0;
    if (wide) d.root.append(svg('path', { class: 'load', 'data-for': ids, d: `M${mid - half} ${d.Y(0) - 24}H${mid + half}` }), arrow(mid - half, d.Y(0), 24, ids), arrow(mid + half, d.Y(0), 24, ids));
    d.root.append(arrow(mid, d.Y(0), wide ? 24 : 34, ids), svg('g', { class: at.known ? 'dim' : 'dim faint', 'data-for': ids }, svg('text', { x: mid, y: d.Y(0) - 40, 'text-anchor': 'middle' }, `${i + 1}`)));
  }
  d.root.append(...target(d, get, x, z, 'x', ['x'], x.v));
  return d.root;
}

/** Soil layers one above another, with a pile, a footing or a point of interest where the calculator has one. */
function layers(host, get) {
  const n = get.count('layers'), list = Array.from({ length: n }, (_, i) => get(`layers.${i}.h`)), dw = get('dw');
  const deep = list.reduce((s, h) => s + h.v, 0), pile = get.has('section'), foot = !pile && get.has('Q'), wide = Math.max(1.15 * deep, foot ? get('B').v * 2 : 0);
  const d = sheet(host, 0, wide, -deep, 0.12 * deep), L = d.X(0), R = d.X(wide), y = (v) => d.Y(-v);
  let top = 0;
  list.forEach((h, i) => {
    const kind = get.choice(`layers.${i}.soil`), ids = `layers.${i}.h layers.${i}.soil layers.${i}.g layers.${i}.gsat`;
    d.root.append(svg('path', { class: `stratum ${kind || (i % 2 ? 'odd' : 'even')}`, 'data-for': ids, d: `M${L} ${y(top)}H${R}V${y(top + h.v)}H${L}Z` }));
    if (y(top + h.v) - y(top) > 15) d.root.append(upright(`layers.${i}.h`, R + 8, y(top), y(top + h.v), ['h', String(i + 1)], h, 'right'));
    top += h.v;
  });
  if (dw.v < deep) d.root.append(svg('path', { class: 'wet', d: `M${L} ${y(dw.v)}H${R}V${y(deep)}H${L}Z` }), svg('path', { class: 'level', 'data-for': 'dw', d: `M${L} ${y(dw.v)}H${R}` }));
  d.root.append(svg('path', { class: 'ground', d: `M${L} ${y(0)}H${R}` }));
  if (dw.v > 0 && dw.v < deep) d.root.append(upright('dw', L - 10, y(0), y(dw.v), ['d', 'w'], dw, 'left'));
  list.reduce((t, h, i) => {
    const kind = get.choice(`layers.${i}.soil`);
    if (kind && y(t + h.v) - y(t) > 15) d.root.append(svg('g', { class: 'dim' }, svg('text', { x: L + 8, y: (y(t) + y(t + h.v)) / 2 + 5 }, kind === 'clay' ? 'Clay' : 'Sand')));
    return t + h.v;
  }, 0);
  const mid = d.X(wide * 0.55);
  if (pile) {
    const D = get('D'), len = get('L'), half = Math.max(3, (d.X(D.v) - L) / 2), end = Math.min(len.v, deep * 1.02);
    d.root.append(svg('path', { class: 'concrete', 'data-for': 'D section', d: `M${mid - half} ${y(0) - 8}H${mid + half}V${y(end)}H${mid - half}Z` }), arrow(mid, y(0) - 8, 22, ''), upright('L', mid + half + 12, y(0), y(end), ['L'], len, 'right'));
  } else if (foot) {
    const B = get('B'), D = get('D'), half = (d.X(B.v) - L) / 2, thick = Math.max(5, Math.min(14, y(D.v) - y(0)));
    d.root.append(svg('path', { class: 'concrete', 'data-for': 'B D', d: `M${mid - half} ${y(D.v)}h${2 * half}v${-thick}h${-2 * half}Z` }), arrow(mid, y(D.v) - thick, 26, 'Q'), across('B', mid - half, mid + half, y(D.v) + 12, ['B'], B, true));
  } else if (get.has('z')) {
    const z = get('z');
    d.root.append(svg('circle', { class: 'point', 'data-for': 'z', cx: mid, cy: y(z.v), r: 5 }), upright('z', mid + 14, y(0), y(z.v), ['z'], z, 'right'));
  }
  return d.root;
}

function group(host, get) { // seen from above
  const m = Math.min(50, Math.max(1, Math.round(get('m').v))), n = Math.min(50, Math.max(1, Math.round(get('n').v))), s = get('s'), D = get('D');
  const w = (n - 1) * s.v + D.v, h = (m - 1) * s.v + D.v, edge = D.v * 0.6;
  const d = sheet(host, -edge, w + edge, -edge, h + edge), r = (d.X(D.v) - d.X(0)) / 2;
  d.root.append(svg('path', { class: 'cap', d: `M${d.X(-edge)} ${d.Y(-edge)}H${d.X(w + edge)}V${d.Y(h + edge)}H${d.X(-edge)}Z` }));
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) d.root.append(svg('circle', { class: 'concrete', 'data-for': 'm n D', cx: d.X(j * s.v + D.v / 2), cy: d.Y(i * s.v + D.v / 2), r }));
  const c = d.X(D.v / 2);
  if (n > 1) d.root.append(across('s', c, d.X(s.v + D.v / 2), d.Y(-edge) + 12, ['s'], s, true));
  else if (m > 1) d.root.append(upright('s', d.X(w + edge) + 8, d.Y(s.v + D.v / 2), d.Y(D.v / 2), ['s'], s, 'right'));
  d.root.append(across('D', d.X(0), d.X(D.v), d.Y(h + edge) - 8, ['D'], D));
  return d.root;
}

function lateral(host, get) {
  const L = get('L'), D = get('D'), e = get('e'), up = Math.max(e.v, 0.08 * L.v), wide = 0.6 * L.v;
  const d = sheet(host, -wide, wide, -1.12 * L.v, up + 0.05 * L.v), half = Math.max(3, (d.X(D.v) - d.X(0)) / 2), x = d.X(0), y = d.Y(e.v);
  d.root.append(...surface(d, -wide, wide, -1.12 * L.v), svg('path', { class: 'concrete', 'data-for': 'D My', d: `M${x - half} ${d.Y(up)}H${x + half}V${d.Y(-L.v)}H${x - half}Z` }),
    svg('path', { class: 'load', d: `M${x - half - 44} ${y}H${x - half - 3}m-7-5 7 5-7 5` }), upright('L', x + half + 12, d.Y(0), d.Y(-L.v), ['L'], L, 'right'));
  if (get.choice('head') === 'fixed') d.root.append(svg('path', { class: 'concrete', 'data-for': 'head', d: `M${x - half - 14} ${d.Y(up)}h${2 * half + 28}v-14h${-2 * half - 28}Z` }));
  if (e.v > 0 && d.Y(0) - y > 8) d.root.append(upright('e', x + half + 12, y, d.Y(0), ['e'], e, 'right'));
  return d.root;
}

const KINDS = {
  footing: [footing, 'footing'], wall: [wall, 'retaining wall'], slope: [slope, 'slope'], point: [point, 'load and your point'], spread: [spread, 'loaded area and your point'],
  several: [several, 'loads and your point'], layers: [layers, 'soil layers'], group: [group, 'pile group, seen from above'], lateral: [lateral, 'pile and sideways load'],
};

export function startDrawing(host, kind, get, focusInput) {
  const [draw, name] = KINDS[kind];
  let hot = '';
  const mark = () => host.querySelectorAll('[data-for]').forEach((n) => n.classList.toggle('hot', hot !== '' && n.dataset.for.split(' ').includes(hot)));
  const update = () => {
    if (!host.clientWidth) return;
    let root;
    try { root = draw(host, get); } catch { return; } // half-typed values: keep the last good drawing
    if (/NaN|Infinity/.test(root.outerHTML)) return;
    root.setAttribute('aria-label', `Drawing of the ${name}, to scale from the inputs.`);
    host.replaceChildren(root);
    // Long values are nudged back inside the frame.
    for (const text of root.querySelectorAll('text')) {
      const b = text.getBBox(), over = Math.min(0, host.clientWidth - 4 - b.x - b.width) || Math.max(0, 4 - b.x);
      if (over) text.setAttribute('transform', `translate(${over} 0)`);
    }
    mark();
  };
  host.addEventListener('click', (e) => {
    const ids = e.target.closest('[data-for]')?.dataset.for.split(' ') || [];
    ids.some(focusInput);
  });
  let width = 0;
  new ResizeObserver(([e]) => { if (Math.abs(e.contentRect.width - width) >= 1) { width = e.contentRect.width; update(); } }).observe(host);
  return { update, highlight(id) { hot = id; mark(); } };
}
