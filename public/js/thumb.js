// Small pictures of the ground: a soil column of a project, and a section drawing.
import { svg } from './dom.js';
import { clean, floorOf, withBuilt } from './section/model.mjs';
import { bandsAt, heightAt } from './section/engine.mjs';

const TONES = { clay: ['#7f9a8c', '#93a99d', '#6f8b7d'], sand: ['#d8b45c', '#e2c57c', '#c9a24a'] };
/** Layers of a project to scale, with the water table. `metres` turns a typed depth into a number. */
export function column(project, unit, { width = 260, height = 320 } = {}) {
  const layers = project.layers.map((l) => ({ ...l, size: Number(l.h) })).filter((l) => l.h !== '' && l.size > 0), total = layers.reduce((a, l) => a + l.size, 0);
  if (!total) return null;
  const top = 18, k = (height - top - 14) / total, left = 46, wide = 84, out = [], seen = { clay: 0, sand: 0 };
  let y = top, depth = 0;
  const words = (text, x, at, extra = {}) => svg('text', { x, y: at, ...extra }, text);
  for (const l of layers) {
    const h = l.size * k;
    out.push(svg('rect', { x: left, y, width: wide, height: h, fill: TONES[l.soil][seen[l.soil]++ % 3], stroke: 'var(--ink)', 'stroke-width': 1 }), words(String(Number(depth.toFixed(2))), left - 6, y + 4, { 'text-anchor': 'end', class: 'num' }));
    if (h >= 13) out.push(words(l.name || (l.soil === 'clay' ? 'Clay' : 'Sand'), left + wide + 10, y + h / 2 + 4, { 'data-own': '', class: 'strong' }));
    y += h; depth += l.size;
  }
  out.push(words(`${Number(depth.toFixed(2))} ${unit}`, left - 6, y + 4, { 'text-anchor': 'end', class: 'num' }));
  const w = project.dw === '' ? NaN : Number(project.dw);
  if (w >= 0 && w <= total) { const at = top + w * k; out.push(svg('path', { d: `M${left - 4} ${at}H${left + wide + 4}M${left + wide - 16} ${at - 9}h10l-5 8z`, fill: 'none', stroke: 'var(--k1)', 'stroke-width': 2 })); }
  return svg('svg', { viewBox: `0 0 ${width} ${height}`, class: 'column', role: 'img', 'aria-label': `Soil column, ${layers.length} layers, ${Number(depth.toFixed(2))} ${unit} deep` }, ...out);
}

/** A section drawing in miniature, or null when no ground is drawn. */
export function section(data, { width = 480, height = 220 } = {}) {
  let m;
  try { m = withBuilt(clean(data)); } catch { return null; }
  if (!m.ground) return null;
  const a = m.ground[0][0], b = m.ground.at(-1)[0], low = floorOf(m), high = Math.max(...m.ground.map((p) => p[1]), ...m.blocks.map((q) => q.y2));
  const k = Math.min((width - 8) / (b - a), (height - 26) / (high - low)), x0 = (width - (b - a) * k) / 2, X = (x) => x0 + (x - a) * k, Y = (y) => height - 4 - (y - low) * k;
  const paths = new Map(), COUNT = 160, step = (b - a) / COUNT, put = (n) => n.toFixed(1);
  for (let i = 0; i < COUNT; i++) {
    const x = a + (i + 0.5) * step;
    for (const s of bandsAt(m, x)) { const bottom = Math.max(low, s.bottom); if (s.top > bottom) paths.set(s.soil, `${paths.get(s.soil) ?? ''}M${put(X(a + i * step))} ${put(Y(s.top))}h${put(step * k + 0.6)}v${put((s.top - bottom) * k + 0.4)}h${put(-step * k - 0.6)}z`); }
  }
  const line = (pts, more) => svg('polyline', { points: pts.map((p) => `${put(X(p[0]))},${put(Y(p[1]))}`).join(' '), fill: 'none', ...more });
  return svg('svg', { viewBox: `0 0 ${width} ${height}`, class: 'mini', role: 'img', 'aria-label': `Drawing of ${m.name || 'a section'}` },
    ...[...paths].map(([s, d]) => svg('path', { d, fill: m.soils[s].colour })),
    ...m.blocks.map((q) => svg('rect', { x: X(q.x1), y: Y(q.y2), width: (q.x2 - q.x1) * k, height: (q.y2 - q.y1) * k, fill: '#a9aeb4', stroke: '#1b1e22' })),
    line(m.ground, { stroke: '#1b1e22', 'stroke-width': 2 }), ...(m.water ? [line(m.water, { stroke: '#257de0', 'stroke-width': 2, 'stroke-dasharray': '6 4' })] : []),
    ...m.anchors.map((q) => line([[q.x, heightAt(m.ground, q.x)], [q.x2, q.y2]], { stroke: '#b3261e', 'stroke-width': 2 })),
    ...m.loads.map((l) => svg('path', { d: `M${put(X(l.x1))} ${put(Y(heightAt(m.ground, l.x1)) - 14)}H${put(X(l.x2))}M${put(X(l.x1))} ${put(Y(heightAt(m.ground, l.x1)) - 14)}v12M${put(X(l.x2))} ${put(Y(heightAt(m.ground, l.x1)) - 14)}v12`, stroke: '#9a4200', 'stroke-width': 2, fill: 'none' })));
}
