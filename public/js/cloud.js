// Projects kept in an account. The copy in this browser stays the one people work on; this file keeps it in step.
import { projects, saveProjects, savedList, saveList, drawings, saveDrawings, goodProject, goodSaved, goodCalc, goodDrawings, newId } from './saved.js';

export async function call(method, path, body) {
  let r;
  try { r = await fetch(`/api/online/${path}`, { method, headers: body || method !== 'GET' ? { 'content-type': 'application/json' } : {}, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) }); } catch { throw Object.assign(new Error('No connection. Your work is kept in this browser until you are back online.'), { status: 0 }); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error ?? 'That did not work. Try again.'), { status: r.status });
  return data;
}

const bare = ({ cloud, id, ...p }) => p;
const calcsOf = (p) => savedList().filter((s) => s.project === p.id).map(goodCalc);
const plansOf = (p) => drawings().filter((d) => d.project === p.id).map(({ project, ...d }) => d);
const content = (p) => ({ project: bare(p), saved: calcsOf(p), drawings: plansOf(p) });
/** A short print of what was last sent or fetched, to tell whether something changed here since. */
const print = (p) => { let h = 5381; for (const c of JSON.stringify(content(p))) h = (h * 33 + c.codePointAt(0)) % 4294967291; return h; };

function edit(id, fn) { const list = projects(), p = list.find((x) => x.id === id); if (p) fn(p, list); if (!saveProjects(list)) throw new Error('This browser has no room to keep the project.'); return p; }
const settle = (id, version, role) => edit(id, (p) => { p.cloud = { ...p.cloud, version, role: role ?? p.cloud.role, print: print(p) }; });

/** Puts what the server holds into this browser. */
function take(got, own) {
  const fresh = goodProject(got.body.project ?? {}), id = own?.id ?? newId();
  const next = { ...fresh, name: got.name, id, cloud: { id: got.id, version: got.version, role: got.role, by: got.by, print: 0 } };
  const list = projects(), at = list.findIndex((p) => p.id === id);
  if (at >= 0) list[at] = next; else list.unshift(next);
  // Numbers are kept, so a page that has one of these open still finds it, unless another project here uses them.
  const others = [savedList().filter((s) => s.project !== id), drawings().filter((d) => d.project !== id)];
  const numbered = (items, rest) => { const used = new Set(rest.map((x) => x.id)); return items.map((x, i) => { const n = x.id && !used.has(x.id) ? x.id : newId() + i; used.add(n); return { ...x, id: n, project: id }; }); };
  const calcs = numbered(goodSaved(got.body.saved).slice(0, 200).map(goodCalc), others[0]), plans = numbered(goodDrawings(got.body.drawings).slice(0, 60), others[1]);
  if (!saveList([...calcs, ...others[0]]) || !saveDrawings([...plans, ...others[1]]) || !saveProjects(list)) throw new Error('This browser has no room to keep the project.');
  settle(id, got.version, got.role);
}
/** Keeps someone's own changes as a separate project before theirs is replaced. */
function split(p) {
  const id = newId(), list = projects();
  saveList([...savedList().filter((s) => s.project === p.id).map((s, i) => ({ ...s, id: id + 1 + i, project: id })), ...savedList()]);
  saveDrawings([...drawings().filter((d) => d.project === p.id).map((d, i) => ({ ...d, id: id + 500 + i, project: id })), ...drawings()]);
  list.unshift({ ...bare(p), id, name: `${p.name} (your copy)`.slice(0, 80) });
  saveProjects(list);
}

export async function upload(p) {
  const made = await call('POST', 'shared', { name: p.name, body: content(p) });
  edit(p.id, (x) => { x.cloud = { ...made, print: 0 }; });
  settle(p.id, made.version, made.role);
}

let busy = null;
/** Sends what changed here and fetches what changed elsewhere. Returns sentences about anything a person should know. */
export function sync() { busy ??= run().finally(() => { busy = null; }); return busy; }
async function run() {
  const notes = [], there = new Map((await call('GET', 'shared')).map((s) => [s.id, s]));
  for (const { id } of projects().filter((p) => p.cloud)) {
    const p = projects().find((x) => x.id === id);
    if (!p?.cloud) continue;
    const s = there.get(p.cloud.id), changed = print(p) !== p.cloud.print;
    if (!s) { edit(id, (x) => { delete x.cloud; }); notes.push(`“${p.name}” is no longer shared with you. Your copy stays in this browser.`); continue; }
    there.delete(p.cloud.id);
    if (changed && s.role !== 'viewer' && s.version === p.cloud.version) {
      const sent = print(p);
      try {
        const { version } = await call('PUT', `shared/${p.cloud.id}`, { name: p.name, version: p.cloud.version, body: content(p) });
        edit(id, (x) => { x.cloud = { ...x.cloud, version, role: s.role, print: sent }; });
        continue;
      } catch (e) { if (e.status !== 409) throw e; }
    } else if (s.version === p.cloud.version && !changed) { if (s.role !== p.cloud.role) edit(id, (x) => { x.cloud.role = s.role; }); continue; }
    const got = await call('GET', `shared/${p.cloud.id}`), now = projects().find((x) => x.id === id);
    if (now && print(now) !== now.cloud.print && s.role !== 'viewer') { split(now); notes.push(`${got.by} changed “${p.name}” at the same time as you. Theirs is in the shared project. Yours is kept as “${p.name} (your copy)”.`); }
    take(got, now);
  }
  for (const s of there.values()) take(await call('GET', `shared/${s.id}`));
  return notes;
}
/** Takes account projects out of this browser, for signing out. */
export function clearShared() {
  const gone = new Set(projects().filter((p) => p.cloud).map((p) => p.id));
  saveList(savedList().filter((s) => !gone.has(s.project)));
  saveDrawings(drawings().filter((d) => !gone.has(d.project)));
  saveProjects(projects().filter((p) => !p.cloud));
}
