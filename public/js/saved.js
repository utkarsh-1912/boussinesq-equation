// Everything a person keeps lives in this browser: saved calculations, projects with their soil, and shortcuts.
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
const text = (v, max = 80) => String(v ?? '').slice(0, max);

/** Saved calculations. Each is a name and the address that reopens it. */
export const goodSaved = (list) => (Array.isArray(list) ? list.filter((s) => s && typeof s.url === 'string' && s.url.startsWith('/calculators/')) : []);
export const savedList = () => goodSaved(read('saved'));
const number = (v) => (Number.isSafeInteger(Number(v)) && Number(v) > 0 ? Number(v) : undefined);
/** A calculation from a file or an account: known parts only. `result` is its answer in short, `link` the soil layer it follows. */
export const goodCalc = (s) => ({
  id: number(s.id), name: text(s.name), title: text(s.title), url: s.url, at: Number.isNaN(Date.parse(s.at)) ? new Date().toISOString() : s.at,
  ...(s.result && typeof s.result === 'object' && { result: { label: text(s.result.label, 120), value: text(s.result.value, 60), unit: text(s.result.unit, 20), ok: typeof s.result.ok === 'boolean' ? s.result.ok : null, checks: (Array.isArray(s.result.checks) ? s.result.checks : []).slice(0, 12).map((c) => ({ label: text(c?.label, 120), text: text(c?.text, 80), ok: c?.ok === true })) } }),
  ...(s.link && Array.isArray(s.link.fields) && { link: { layer: number(s.link.layer) ?? 0, fields: s.link.fields.slice(0, 40).map((f) => text(f, 20)) } }),
});

/** Section drawings that belong to a project. `data` is what the workspace saves in a file. */
export const goodDrawings = (list) => (Array.isArray(list) ? list.filter((d) => d && typeof d === 'object' && d.data && Array.isArray(d.data.soils)) : [])
  .map((d) => ({ id: number(d.id), project: number(d.project), name: text(d.name, 60) || 'Section', at: Number.isNaN(Date.parse(d.at)) ? new Date().toISOString() : d.at, data: d.data,
    ...(Number.isFinite(d.result?.F) && { result: { F: d.result.F, target: Number(d.result.target) || 1.5, stage: text(d.result.stage, 60) } }) }));
export const drawings = () => goodDrawings(read('drawings'));
export const saveDrawings = (list) => write('drawings', list.slice(0, 200));

/** The project that is open. Every page works in it until another one is opened. */
export const activeId = () => number(read('active')) ?? 0;
export const activeProject = () => { const id = activeId(); return projects().find((p) => p.id === id) ?? null; };
export function openProject(id) { write('active', id || 0); dispatchEvent(new Event('project')); }
/** Projects a person may put things in. */
export const writable = () => projects().filter((p) => p.cloud?.role !== 'viewer');
export const saveList = (list) => write('saved', list.slice(0, 500));

/** The soil values a project layer can hold, with the kind of quantity each one is. */
export const SOIL = [
  ['h', 'Thickness', 'length'], ['g', 'Unit weight above water', 'unitWeight'], ['gsat', 'Unit weight below water', 'unitWeight'],
  ['c', 'Cohesion', 'stress'], ['phi', 'Friction angle', 'angle'], ['cu', 'Undrained strength', 'stress'], ['E', 'Stiffness', 'modulus'], ['nu', 'Poisson’s ratio', 'ratio'],
  ['e0', 'Void ratio', 'ratio'], ['Cc', 'Compression index', 'ratio'], ['Cr', 'Recompression index', 'ratio'], ['ocr', 'Overconsolidation ratio', 'ratio'], ['cv', 'Consolidation coefficient', 'cv'],
];
export const newId = () => Date.now() * 1000 + Math.floor(Math.random() * 1000);
export const newLayer = () => ({ id: newId(), name: '', soil: 'clay', ...Object.fromEntries(SOIL.map(([k]) => [k, ''])) });
export const goodProject = (p) => ({
  id: Number(p.id) || newId(), name: text(p.name) || 'Project', units: p.units === 'us' ? 'us' : 'si', dw: text(p.dw, 60),
  info: Object.fromEntries(['client', 'number', 'author', 'notes'].map((k) => [k, text(p.info?.[k], k === 'notes' ? 1000 : 80)])),
  layers: (Array.isArray(p.layers) ? p.layers : []).slice(0, 20).map((l, i) => ({ id: number(l?.id) ?? i + 1, name: text(l?.name, 40), soil: l?.soil === 'sand' ? 'sand' : 'clay', ...Object.fromEntries(SOIL.map(([k]) => [k, text(l?.[k], 60)])) })),
  ...(typeof p.cloud?.id === 'string' && { cloud: { id: text(p.cloud.id, 36), version: Number(p.cloud.version) || 0, role: ['owner', 'editor'].includes(p.cloud.role) ? p.cloud.role : 'viewer', by: text(p.cloud.by, 40), print: Number(p.cloud.print) || 0 } }),
});
export function projects() {
  const list = read('projects');
  return Array.isArray(list) ? list.filter((p) => p && typeof p === 'object').map(goodProject) : [];
}
export const saveProjects = (list) => write('projects', list.slice(0, 100));

/** Adds the projects and calculations of a backup file to those already here. Returns how many came in. */
export function restore(raw) {
  const data = JSON.parse(raw);
  if (data?.app !== 'CiviLITE projects') throw new Error('not a backup');
  const ids = new Map(), stamp = newId();
  const come = (Array.isArray(data.projects) ? data.projects : []).filter((p) => p && typeof p === 'object').map(goodProject).map((p, i) => { ids.set(p.id, stamp + i); const { cloud, ...own } = p; return { ...own, id: stamp + i }; });
  const calcs = goodSaved(data.saved).map((s, i) => ({ ...goodCalc(s), id: stamp + 1000 + i, project: ids.get(s.project) }));
  const plans = goodDrawings(data.drawings).map((d, i) => ({ ...d, id: stamp + 3000 + i, project: ids.get(d.project) }));
  if (!saveProjects([...come, ...projects()]) || !saveList([...calcs, ...savedList()]) || !saveDrawings([...plans, ...drawings()])) throw new Error('full');
  return [come.length, calcs.length, plans.length];
}

/** Shortcuts on the home page: calculator ids, newest first. */
const ids = (key) => { const l = read(key); return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : []; };
export const recent = () => ids('recent');
export const noteRecent = (id) => write('recent', [id, ...recent().filter((x) => x !== id)].slice(0, 6));
export const starred = () => ids('starred');
export const star = (id, on) => write('starred', on ? [id, ...starred().filter((x) => x !== id)] : starred().filter((x) => x !== id));
