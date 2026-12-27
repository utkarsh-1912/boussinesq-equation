// Asks the server for an answer. If it is slow, busy or out of reach, the same engine runs on this device instead.
const PATIENCE = 4000;
let worker, jobs = 0;
const waiting = new Map();

function here(id, body) {
  if (!worker) {
    worker = new Worker('/js/engine-worker.js', { type: 'module' });
    worker.addEventListener('message', ({ data }) => { waiting.get(data.job)?.ok(data.answer); waiting.delete(data.job); });
    // The engine could not be loaded, for example on a first visit without a connection.
    worker.addEventListener('error', () => { worker = null; waiting.forEach((w) => w.no(new TypeError('no engine'))); waiting.clear(); });
  }
  return new Promise((ok, no) => { const job = ++jobs; waiting.set(job, { ok, no }); worker.postMessage({ job, id, body }); });
}

export async function ask(id, body, signal) {
  const server = fetch(`/api/calculate/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, signal, body: JSON.stringify(body) })
    .then(async (r) => { if (r.status === 429 || r.status >= 500) throw new TypeError('busy'); return { ok: r.ok, body: await r.json() }; });
  server.catch(() => {}); // handled below, but it may fail after the other answer has won
  try {
    const first = await Promise.race([server, new Promise((ok) => { setTimeout(ok, PATIENCE, null); })]);
    if (first) return first;
  } catch (e) { if (e.name === 'AbortError') throw e; }
  const own = here(id, JSON.parse(JSON.stringify(body))).then((a) => ({ ...a, local: true }));
  return Promise.any([server, own]).catch((e) => { throw e.errors[0]; });
}
