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
  const B = get('B'), D = get('D'), dw = get('dw'), ecc = get('ecc');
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
  const [H, B, toe, ts, tb, q0] = ['H', 'B', 'toe', 'ts', 'tb', 'q0'].map(get);
  const h = H.v, right = Math.max(B.v, toe.v + ts.v) + 0.4 * h, left = -0.2 * h, face = toe.v + ts.v;
  const d = sheet(host, left, right, 0, h);
  d.root.append(poly(d, 'soil', [[face, h], [right, h], [right, 0], [B.v, 0], [B.v, tb.v], [face, tb.v]], 'g phi'),
    poly(d, 'soil', [[left, tb.v], [0, tb.v], [0, 0], [left, 0]]),
    poly(d, 'concrete', [[0, 0], [B.v, 0], [B.v, tb.v], [face, tb.v], [face, h], [toe.v, h], [toe.v, tb.v], [0, tb.v]], 'gc'),
    svg('path', { class: 'base', 'data-for': 'db qa', d: `M${d.X(0)} ${d.Y(0)}H${d.X(B.v)}` }),
    svg('path', { class: 'ground', d: `M${d.X(left)} ${d.Y(tb.v)}H${d.X(0)}M${d.X(face)} ${d.Y(h)}H${d.X(right)}` }));
  if (q0.known && q0.v > 0) {
    const from = d.X(face) + 34, n = Math.max(2, Math.floor((d.X(right) - from) / 18));
    for (let i = 0; i <= n; i++) d.root.append(svg('path', { class: 'load', 'data-for': 'q0', d: `M${from + (d.X(right) - from) * i / n} ${d.Y(h) - 16}v13m-3-4 3 4 3-4` }));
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

const KINDS = { footing: [footing, 'footing'], wall: [wall, 'retaining wall'], slope: [slope, 'slope'] };

export function startDrawing(host, kind, get, focusInput) {
  const [draw, name] = KINDS[kind];
  let hot = '';
  const mark = () => host.querySelectorAll('[data-for]').forEach((n) => n.classList.toggle('hot', hot !== '' && n.dataset.for.split(' ').includes(hot)));
  const update = () => {
    if (!host.clientWidth) return;
    const root = draw(host, get);
    root.setAttribute('aria-label', `Cross-section of the ${name}, drawn to scale from the inputs.`);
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
