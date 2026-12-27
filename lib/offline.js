'use strict';
// Two files made from the app itself when it starts, so there is no build step:
//   /engine.js - every calculator as one browser module
//   /sw.js     - the service worker that keeps pages and files for use without a connection
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : path.join(dir, e.name))).sort();

function engine() {
  const done = new Map();
  const add = (file) => {
    if (done.has(file)) return done.get(file).id;
    const entry = { id: done.size };
    done.set(file, entry);
    entry.code = fs.readFileSync(file, 'utf8').replace(/require\('([^']+)'\)/g, (_, name) => `load(${add(require.resolve(name, { paths: [path.dirname(file)] }))})`);
    return entry.id;
  };
  const main = add(path.join(__dirname, 'engine.js')), list = add(path.join(__dirname, 'calculators', 'index.js'));
  const parts = [...done.values()].sort((a, b) => a.id - b.id).map((m) => `function (module, exports, load) {\n${m.code}\n}`);
  return `const parts = [${parts.join(',\n')}];
const ready = [];
function load(id) {
  if (!ready[id]) { ready[id] = { exports: {} }; parts[id].call(ready[id].exports, ready[id], ready[id].exports, load); }
  return ready[id].exports;
}
export const { calculate, InputError } = load(${main});
export const { byId } = load(${list});
`;
}

function serviceWorker(pages) {
  const files = walk(path.join(ROOT, 'public')), css = files.filter((f) => f.endsWith('.css')).map((f) => fs.readFileSync(f, 'utf8')).join('');
  const fonts = [...new Set([...css.matchAll(/url\((\/fonts\/[^)]+)\)/g)].map((m) => m[1]))];
  const hash = crypto.createHash('sha256');
  for (const f of [...files, ...walk(path.join(ROOT, 'views')), ...walk(__dirname), path.join(ROOT, 'app.js'), path.join(ROOT, 'package-lock.json')]) hash.update(f.slice(ROOT.length)).update(fs.readFileSync(f));
  const keep = [...pages, '/engine.js', ...files.map((f) => `/${path.relative(path.join(ROOT, 'public'), f).split(path.sep).join('/')}`), ...fonts];
  return `const NAME = 'civilite-${hash.digest('hex').slice(0, 16)}';
const FILES = ${JSON.stringify(keep)};
addEventListener('install', (e) => {
  skipWaiting();
  e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((names) => Promise.all(names.filter((n) => n.startsWith('civilite-') && n !== NAME).map((n) => caches.delete(n)))).then(() => clients.claim())));
// The network comes first, so nobody works with an old version. The kept copy steps in when it fails or takes over 4 seconds.
addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname === '/healthz') return;
  const kept = () => caches.open(NAME).then((c) => c.match(url.pathname, { ignoreVary: true }));
  e.respondWith((async () => {
    const live = fetch(e.request);
    live.catch(() => {});
    try {
      const first = await Promise.race([live, new Promise((ok) => { setTimeout(ok, 4000, null); })]);
      if (first && first.status < 500) return first;
      return await kept() || first || await live;
    } catch (error) {
      const copy = await kept();
      if (copy) return copy;
      throw error;
    }
  })());
});
`;
}

module.exports = { engine, serviceWorker };
