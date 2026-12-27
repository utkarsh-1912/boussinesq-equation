import { el, svg, compact } from './dom.js';

const M = { top: 34, right: 18, bottom: 40, left: 52 };
let clips = 0;
let paper = 0;

function ticks(lo, hi, count) {
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw);
  const out = [];
  for (let i = Math.ceil(lo / step - 1e-9); i * step <= hi + step * 1e-9; i++) out.push(Number((i * step).toPrecision(12)));
  return out;
}
const named = (axis) => (axis.unit ? `${axis.label} (${axis.unit})` : axis.label);

const tool = (name, tip, d, act) => el('button', { type: 'button', class: 'icon-tool', 'aria-label': name, 'data-tip': tip, onclick: act }, svg('svg', { viewBox: '0 0 20 20', 'aria-hidden': 'true' }, svg('path', { d })));

function frame(chart, legend) {
  const plot = el('div', { class: 'plot' });
  const tip = el('div', { class: 'tip', hidden: true });
  const box = el('section', { class: 'panel chart' }, el('div', { class: 'chart-top' }, el('h3', { class: 'chart-title' }, chart.title),
    el('div', { class: 'chart-tools' }, !chart.large && tool(`Enlarge ${chart.title}`, 'Enlarge', 'M12 3.5h4.5V8M16.5 3.5 11.5 8.5M8 16.5H3.5V12M3.5 16.5l5-5', () => enlarge(chart)),
      tool(`Save ${chart.title} as an image`, 'Save image', 'M10 3v9.5M6 8.75l4 4 4-4M3.5 13.5v3h13v-3', () => savePicture(chart, box)),
      chart.large && tool('Close', 'Close', 'm5 5 10 10M15 5 5 15', () => dialog.close()))), el('p', { class: 'hint' }, chart.subtitle || ''), legend, plot);
  plot.append(tip);
  return { box, plot, tip };
}

function axes(g, { x, y, w, h, chart, sx, sy, xt, yt }) {
  for (const t of xt) {
    g.append(svg('path', { class: 'grid', d: `M${sx(t)} ${M.top}V${M.top + h}` }),
      svg('text', { x: sx(t), y: M.top + h + 16, 'text-anchor': 'middle' }, compact(t)));
  }
  for (const t of yt) {
    g.append(svg('path', { class: 'grid', d: `M${x} ${sy(t)}H${x + w}` }),
      svg('text', { x: x - 7, y: sy(t) + 4, 'text-anchor': 'end' }, compact(t)));
  }
  g.append(svg('text', { class: 'name', x: x + w / 2, y: M.top + h + 34, 'text-anchor': 'middle' }, named(chart.x)),
    svg('text', { class: 'name', transform: `translate(${x - 40} ${M.top + h / 2}) rotate(-90)`, 'text-anchor': 'middle' }, named(chart.y)));
}

function showTip(tip, plot, x, y, lines) {
  tip.replaceChildren(...lines);
  tip.hidden = false;
  const max = plot.clientWidth - tip.offsetWidth - 4;
  tip.style.left = `${Math.max(4, Math.min(max, x + 14))}px`;
  tip.style.top = `${Math.max(0, y - tip.offsetHeight - 10)}px`;
}

// Value of a series at a position along the tracked axis (0 = x, 1 = y).
function valueAt(points, axis, at) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if ((a[axis] <= at && at <= b[axis]) && b[axis] !== a[axis]) {
      return a[1 - axis] + (b[1 - axis] - a[1 - axis]) * (at - a[axis]) / (b[axis] - a[axis]);
    }
  }
  return null;
}

function xyChart(chart) {
  const many = chart.series.length > 1;
  const key = (i) => el('i', { class: `key k${i + 1}` });
  const legend = many && el('ul', { class: 'legend' }, ...chart.series.map((s, i) => el('li', {}, s.style === 'points' ? el('i', { class: 'key-dot' }) : key(i), s.name)));
  const { box, plot, tip } = frame(chart, legend);
  const log = Boolean(chart.x.log), lx = log ? Math.log10 : (v) => v, back = log ? (v) => 10 ** v : (v) => v;
  const plain = chart.series.filter((s) => !s.style); // the rest are drawn, but are not curves to read off
  const track = chart.y.q === 'length' && !chart.equal ? 1 : 0;

  const draw = () => {
    plot.querySelector('svg')?.remove();
    const W = paper || plot.clientWidth;
    if (!W) return;
    let H = Math.min(tallest(chart), Math.max(280, W * 0.78));
    let w = W - M.left - M.right, h = H - M.top - M.bottom;
    const all = [...chart.series.flatMap((s) => s.points), ...(chart.marker ? [[chart.marker.x, chart.marker.y]] : [])];
    const range = (i, extra = []) => {
      const v = [...all.map((p) => p[i]), ...extra];
      const lo = Math.min(0, ...v), hi = Math.max(...v);
      return [lo, hi === lo ? lo + 1 : hi + (hi - lo) * 0.05];
    };
    const ref = chart.reference;
    const xs = all.map((p) => p[0]);
    const [x0, x1] = log ? [Math.floor(lx(Math.min(...xs)) - 1e-9), Math.ceil(lx(Math.max(...xs)) + 1e-9)] : range(0, ref?.x === undefined ? [] : [ref.x]), [y0, y1] = range(1, ref?.y === undefined ? [] : [ref.y]);
    if (chart.equal) {
      // One scale for both directions, so a circle looks like one.
      const scale = Math.min(w / (x1 - x0), tallest(chart) / (y1 - y0));
      w = scale * (x1 - x0);
      h = scale * (y1 - y0);
      H = h + M.top + M.bottom;
    }
    const sx = (v) => M.left + (lx(v) - x0) / (x1 - x0) * w;
    const sy = (v) => (chart.y.down ? M.top + (v - y0) / (y1 - y0) * h : M.top + h - (v - y0) / (y1 - y0) * h);
    const root = svg('svg', { width: W, height: H, role: 'img', 'aria-label': `${chart.title}. ${named(chart.y)} against ${named(chart.x)}. The values are in the table below.` });
    axes(root, { x: M.left, y: M.top, w, h, chart, sx, sy, xt: log ? Array.from({ length: x1 - x0 + 1 }, (_, i) => 10 ** (x0 + i)) : ticks(x0, x1, W < 420 ? 4 : 6), yt: ticks(y0, y1, 6) });
    if (ref?.x !== undefined) {
      root.append(svg('path', { class: 'reference', d: `M${sx(ref.x)} ${M.top}V${M.top + h}` }),
        svg('text', { x: sx(ref.x), y: M.top - 8, 'text-anchor': 'middle' }, ref.label));
    } else if (ref) {
      const ry = sy(ref.y);
      root.append(svg('path', { class: 'reference', d: `M${M.left} ${ry}H${M.left + w}` }),
        svg('text', { x: M.left + w, y: ry - 6, 'text-anchor': 'end' }, chart.reference.label));
    }
    chart.series.forEach((s, i) => s.style !== 'points' && root.append(svg('path', {
      class: `line k${i + 1}`, d: s.points.map((p, j) => `${j ? 'L' : 'M'}${sx(p[0]).toFixed(2)} ${sy(p[1]).toFixed(2)}`).join(''),
    })));
    chart.series.forEach((s) => (chart.dots || s.style === 'points') && s.points.forEach((p) => root.append(svg('circle', { class: 'dot', cx: sx(p[0]), cy: sy(p[1]), r: 4 }))));
    if (chart.marker) root.append(svg('circle', { class: 'dot', cx: sx(chart.marker.x), cy: sy(chart.marker.y), r: 5 }));
    const hair = svg('path', { class: 'hair' });
    root.append(hair);
    root.addEventListener('pointermove', (e) => {
      const r = root.getBoundingClientRect();
      const px = Math.min(M.left + w, Math.max(M.left, e.clientX - r.left)), py = Math.min(M.top + h, Math.max(M.top, e.clientY - r.top));
      const at = track ? y0 + (chart.y.down ? py - M.top : M.top + h - py) / h * (y1 - y0) : back(x0 + (px - M.left) / w * (x1 - x0));
      const rows = plain.map((s) => [valueAt(s.points, track, at), s, chart.series.indexOf(s)]).filter(([v]) => v !== null);
      if (!rows.length) { tip.hidden = true; hair.setAttribute('d', ''); return; }
      hair.setAttribute('d', track ? `M${M.left} ${py}H${M.left + w}` : `M${px} ${M.top}V${M.top + h}`);
      const main = track ? chart.y : chart.x, other = track ? chart.x : chart.y;
      showTip(tip, plot, px, py + (track ? 0 : 30), [
        el('span', {}, `${main.label} ${compact(at)} ${main.unit}`),
        ...rows.map(([v, s, i]) => el('span', {}, many ? key(i) : null, el('b', {}, `${compact(v)} ${other.unit}`), many ? ` ${s.name}` : '')),
      ]);
    });
    root.addEventListener('pointerleave', () => { tip.hidden = true; hair.setAttribute('d', ''); });
    plot.append(root);
  };

  // About twelve rows are enough to read the curve.
  const base = plain.reduce((a, s) => (s.points.length > a.points.length ? s : a));
  const n = base.points.length;
  const step = Math.max(1, Math.ceil((n - 1) / 12));
  const main = track ? chart.y : chart.x, other = track ? chart.x : chart.y;
  const rows = base.points.filter((_, i) => i % step === 0 || i === n - 1);
  box.append(el('details', { class: 'data' }, el('summary', {}, 'Show values'), el('div', { class: 'scroll' }, el('table', {},
    el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, named(main)), ...plain.map((s) => el('th', { scope: 'col' }, `${s.name}${other.unit ? ` (${other.unit})` : ''}`)))),
    el('tbody', {}, ...rows.map((p) => el('tr', {}, el('td', {}, compact(p[track])), ...plain.map((s) => {
      const v = s === base ? p[1 - track] : valueAt(s.points, track, p[track]);
      return el('td', {}, v === null ? '' : compact(v));
    }))))))));
  return { box, draw };
}

function contourChart(chart) {
  const { xs, ys, grid, levels, value } = chart;
  const legend = el('ul', { class: 'legend' }, ...levels.map((l, i) => el('li', {}, el('i', { class: `swatch b${i + 1}` }), compact(l))), el('li', { class: 'unit' }, `${value.unit} and above`));
  const { box, plot, tip } = frame(chart, legend);
  const xLo = xs[0], xHi = xs.at(-1), yHi = ys.at(-1);

  // Bilinear interpolation on the grid the server sent.
  const at = (x, y) => {
    const fx = (x - xLo) / (xHi - xLo) * (xs.length - 1), fy = Math.max(0, (y - ys[0]) / (yHi - ys[0]) * (ys.length - 1));
    const i = Math.min(xs.length - 2, Math.max(0, Math.floor(fx))), j = Math.min(ys.length - 2, Math.floor(fy));
    const a = fx - i, b = fy - j;
    return (grid[j][i] * (1 - a) + grid[j][i + 1] * a) * (1 - b) + (grid[j + 1][i] * (1 - a) + grid[j + 1][i + 1] * a) * b;
  };

  const draw = () => {
    plot.querySelector('svg')?.remove();
    plot.querySelector('canvas')?.remove();
    const W = paper || plot.clientWidth;
    if (!W) return;
    // One scale for both axes, so the bulb keeps its true shape.
    const scale = Math.min((W - M.left - M.right) / (xHi - xLo), (tallest(chart) - 20) / yHi);
    const w = scale * (xHi - xLo), h = scale * yHi;
    const left = M.left + (W - M.left - M.right - w) / 2;
    const H = h + M.top + M.bottom;
    const sx = (v) => left + (v - xLo) * scale, sy = (v) => M.top + v * scale;

    const css = getComputedStyle(box);
    const rgb = levels.map((_, i) => css.getPropertyValue(`--b${i + 1}`).trim().match(/[\da-f]{2}/gi).map((c) => parseInt(c, 16)));
    const ratio = Math.min(2, devicePixelRatio || 1);
    const cw = Math.round(w * ratio), ch = Math.round(h * ratio);
    const canvas = el('canvas', { width: cw, height: ch, 'aria-hidden': 'true' });
    canvas.style.cssText = `left:${left}px;top:${M.top}px;width:${w}px;height:${h}px`;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(cw, ch);
    for (let j = 0, o = 0; j < ch; j++) {
      for (let i = 0; i < cw; i++, o += 4) {
        const v = at(xLo + (i + 0.5) / cw * (xHi - xLo), (j + 0.5) / ch * yHi);
        let b = -1;
        while (b + 1 < levels.length && v >= levels[b + 1]) b++;
        if (b < 0) continue;
        [img.data[o], img.data[o + 1], img.data[o + 2]] = rgb[b];
        img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    const id = `clip${++clips}`;
    const root = svg('svg', { width: W, height: H, role: 'img', 'aria-label': `${chart.title}: ${value.label.toLowerCase()} in ${value.unit}, highest just below the load and fading with depth and distance.` },
      svg('clipPath', { id }, svg('rect', { x: left, y: 0, width: w, height: H })));
    axes(root, { x: left, y: M.top, w, h, chart, sx, sy, xt: ticks(xLo, xHi, w < 380 ? 4 : 7), yt: ticks(0, yHi, 5) });
    root.append(svg('path', { class: 'ground', d: `M${left} ${M.top}H${left + w}` }));
    const loads = svg('g', { 'clip-path': `url(#${id})` });
    for (const l of chart.loads) {
      const a = sx(l.x1), b = sx(l.x2), t = M.top;
      const pale = /eyond/.test(l.kind) ? ' pale' : '';
      if (/point/.test(l.kind)) loads.append(svg('path', { class: `arrow${pale}`, d: `M${a} ${t - 26}V${t - 2}m-5-7 5 7 5-7` }));
      else if (l.kind === 'triangle') loads.append(svg('path', { class: 'footprint', d: `M${a} ${t}H${b}V${t - 18}Z` }));
      else loads.append(svg('rect', { class: `footprint${pale}`, x: a, y: t - 12, width: Math.max(2, b - a), height: 12 }));
    }
    root.append(loads, svg('circle', { class: 'dot', cx: sx(chart.marker.x), cy: sy(chart.marker.y), r: 5 }));
    root.addEventListener('pointermove', (e) => {
      const r = root.getBoundingClientRect();
      const px = e.clientX - r.left, py = e.clientY - r.top;
      const x = xLo + (px - left) / scale, y = (py - M.top) / scale;
      if (x < xLo || x > xHi || y < 0 || y > yHi) { tip.hidden = true; return; }
      showTip(tip, plot, px, py, [el('span', {}, el('b', {}, `${compact(at(x, y))} ${value.unit}`)), el('span', {}, `${compact(x)} ${chart.x.unit} across, ${compact(y)} ${chart.y.unit} deep`)]);
    });
    root.addEventListener('pointerleave', () => { tip.hidden = true; });
    plot.append(canvas, root);
  };
  return { box, draw };
}

let current = [];
// On paper two charts share a page width, in light colours whatever the screen shows.
let screenTheme;
addEventListener('beforeprint', () => {
  const root = document.documentElement;
  screenTheme = root.dataset.theme;
  root.dataset.theme = 'light';
  paper = 300;
  redraw();
});
addEventListener('afterprint', () => {
  const root = document.documentElement;
  if (screenTheme) root.dataset.theme = screenTheme; else delete root.dataset.theme;
  paper = 0;
  redraw();
});
const tallest = (chart) => (chart.large ? Math.max(260, innerHeight - 300) : 420);
let big = null;
const build = (c) => ({ ...(c.type === 'contour' ? contourChart(c) : xyChart(c)), chart: c });
const redraw = () => [...current, ...(big ? [big] : [])].forEach((c) => c.draw());

// ---- Enlarging and saving -------------------------------------------------
const dialog = document.getElementById('chart-box');
function enlarge(chart) {
  big = build({ ...chart, large: true });
  document.getElementById('chart-body').replaceChildren(big.box);
  dialog.showModal();
  big.draw();
}
dialog.addEventListener('close', () => { big = null; document.getElementById('chart-body').replaceChildren(); });
addEventListener('resize', () => big?.draw());

const LOOK = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'font-size', 'font-weight', 'text-anchor'];
/** The chart, its title and its key as one PNG at twice screen size, always in light colours for reports. */
async function savePicture(chart, box) {
  const one = [...current, ...(big ? [big] : [])].find((c) => c.box === box), root = document.documentElement, theme = root.dataset.theme;
  root.dataset.theme = 'light';
  one.draw();
  const shape = box.querySelector('.plot svg'), shade = box.querySelector('.plot canvas'), copy = shape.cloneNode(true), W = shape.clientWidth || Number(shape.getAttribute('width')), H = Number(shape.getAttribute('height'));
  const from = [...shape.querySelectorAll('*')];
  [...copy.querySelectorAll('*')].forEach((n, i) => { const css = getComputedStyle(from[i]); n.setAttribute('style', `${LOOK.map((k) => `${k}:${css.getPropertyValue(k)}`).join(';')};font-family:Arial,sans-serif`); });
  copy.querySelector('.hair')?.remove();
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const keys = [...box.querySelectorAll('.legend li')].map((li) => { const mark = li.querySelector('i'); return { text: li.textContent, colour: mark && getComputedStyle(mark).backgroundColor }; });
  const shading = shade && { image: Object.assign(document.createElement('canvas'), { width: shade.width, height: shade.height }), x: parseFloat(shade.style.left), y: parseFloat(shade.style.top), w: parseFloat(shade.style.width), h: parseFloat(shade.style.height) };
  if (shading) shading.image.getContext('2d').drawImage(shade, 0, 0);
  if (theme) root.dataset.theme = theme; else delete root.dataset.theme;
  one.draw();

  const picture = new Image();
  picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
  await picture.decode();
  const sheet = document.createElement('canvas'), pen = sheet.getContext('2d'), places = [];
  pen.font = '13px Arial, sans-serif';
  let x = 14, row = 0;
  for (const k of keys) {
    const w = pen.measureText(k.text).width + (k.colour ? 20 : 0);
    if (x > 14 && x + w > W - 10) { x = 14; row += 1; }
    places.push({ ...k, x, row }); x += w + 16;
  }
  const head = 34 + (keys.length ? (row + 1) * 20 + 4 : 0);
  sheet.width = W * 2; sheet.height = (H + head + 8) * 2;
  pen.scale(2, 2);
  pen.fillStyle = '#fff'; pen.fillRect(0, 0, W, H + head + 8);
  pen.fillStyle = '#1b1e22'; pen.font = 'bold 16px Arial, sans-serif'; pen.fillText(chart.title, 14, 24);
  pen.font = '13px Arial, sans-serif';
  for (const p of places) {
    const y = 48 + p.row * 20;
    if (p.colour) { pen.fillStyle = p.colour; pen.fillRect(p.x, y - 10, 13, 11); }
    pen.fillStyle = '#1b1e22'; pen.fillText(p.text, p.x + (p.colour ? 20 : 0), y);
  }
  if (shading) pen.drawImage(shading.image, shading.x, head + shading.y, shading.w, shading.h);
  pen.drawImage(picture, 0, head, W, H);
  sheet.toBlob((blob) => {
    const url = URL.createObjectURL(blob);
    el('a', { href: url, download: `${chart.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}
addEventListener('themechange', redraw);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);
let width = 0;
const observer = new ResizeObserver(([entry]) => {
  if (Math.abs(entry.contentRect.width - width) < 1) return;
  width = entry.contentRect.width;
  redraw();
});

export function renderCharts(host, charts) {
  const open = [...host.querySelectorAll('details')].map((d) => d.open);
  current = charts.map(build);
  host.replaceChildren(...current.map((c) => c.box));
  host.querySelectorAll('details').forEach((d, i) => { d.open = Boolean(open[i]); });
  observer.observe(host);
  redraw();
}
