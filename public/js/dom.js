/** Create an element. Text is always inserted as text, never as HTML. */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  setAll(node, attrs);
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  setAll(node, attrs);
  node.append(...children);
  return node;
}

function setAll(node, attrs) {
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
}

/** Typeset a symbol such as σ′v or FSdry with its subscript. */
export function symbol(text) {
  const node = el('span', { class: 'sym' });
  const m = text !== 'FS' && /^(Δ?(?:FS|[A-Za-zȳΑ-ω])′?)([A-Za-z0-9,∞θγ]+)(′?)$/u.exec(text);
  if (m) node.append(m[1], el('sub', {}, m[2]), m[3]); else node.append(text);
  return node;
}

const SYMBOLS = /(qc|qt|CN|CB|CR|CS|Fr|rd|ru|amax|Mw|mα|Bg|Lg|cb|δb|Pa|Mo|Mr|My|smax|Δσz,i|Δσz|σ′v|σ′₀|σ′p|σv|σa|σp|γsat|γd|γw|γi|KAE|PAE|Kp|Ka|Nc|Nq|Nγ|Is|Tv|Hd|Cc|Cr|cv|cu|qu|qb|fs|As|Ab|Qu|Gs|icr|kh|kv|hw|hi|dw|s[cqγ]|d[cqγ])(?![A-Za-z])|\^(\([^)]*\)|[−-]?[\d.]*\d)/gu;

/** Typeset subscripts and powers inside an element's plain-text formula. */
export function typeset(node) {
  const text = node.textContent;
  const out = [];
  let from = 0;
  for (const m of text.matchAll(SYMBOLS)) {
    // Skip matches inside a longer word, such as the "cu" of "circular".
    if (m[1] && m.index > 0 && /[A-Za-z]/.test(text[m.index - 1])) continue;
    out.push(text.slice(from, m.index), m[1] ? symbol(m[1]) : el('sup', {}, m[2].replace(/^\(|\)$/g, '')));
    from = m.index + m[0].length;
  }
  node.replaceChildren(...out, text.slice(from));
  // The whole sentence is kept, because translation cannot find it in pieces.
  if (out.length) node.dataset.said = text.trim(); else delete node.dataset.said;
  return node;
}

export const compact = (n) => {
  if (n === 0) return '0';
  const a = Math.abs(n);
  if (a >= 1e6 || a < 1e-3) return n.toExponential(2).replace('e+', 'e');
  return Number(n.toPrecision(4)).toLocaleString('en', { maximumFractionDigits: 6 });
};

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Let something that was just shown slide into place. */
export function arrive(item) {
  item.animate(calm() ? { opacity: [0, 1] } : { opacity: [0, 1], transform: ['translateY(16px)', 'none'] }, { duration: calm() ? 80 : 200, easing: 'cubic-bezier(0, 0, .38, .9)' });
}
