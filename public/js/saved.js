// Everything a person keeps lives in this browser: saved calculations, projects with their soil, and shortcuts.
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
const text = (v, max = 80) => String(v ?? '').slice(0, max);

/** Saved calculations. Each is a name and the address that reopens it. */
export const goodSaved = (list) => (Array.isArray(list) ? list.filter((s) => s && typeof s.url === 'string' && s.url.startsWith('/calculators/')) : []);
export const savedList = () => goodSaved(read('saved'));
export const saveList = (list) => write('saved', list.slice(0, 500));

/** The soil values a project layer can hold, with the kind of quantity each one is. */
export const SOIL = [
  ['h', 'Thickness', 'length'], ['g', 'Unit weight above water', 'unitWeight'], ['gsat', 'Unit weight below water', 'unitWeight'],
  ['c', 'Cohesion', 'stress'], ['phi', 'Friction angle', 'angle'], ['cu', 'Undrained strength', 'stress'], ['E', 'Stiffness', 'modulus'], ['nu', 'Poisson’s ratio', 'ratio'],
  ['e0', 'Void ratio', 'ratio'], ['Cc', 'Compression index', 'ratio'], ['Cr', 'Recompression index', 'ratio'], ['ocr', 'Overconsolidation ratio', 'ratio'], ['cv', 'Consolidation coefficient', 'cv'],
];
export const newId = () => Date.now() * 1000 + Math.floor(Math.random() * 1000);
export const newLayer = () => ({ name: '', soil: 'clay', ...Object.fromEntries(SOIL.map(([k]) => [k, ''])) });
export const goodProject = (p) => ({
  id: Number(p.id) || newId(), name: text(p.name) || 'Project', units: p.units === 'us' ? 'us' : 'si', dw: text(p.dw, 60),
  layers: (Array.isArray(p.layers) ? p.layers : []).slice(0, 20).map((l) => ({ name: text(l?.name, 40), soil: l?.soil === 'sand' ? 'sand' : 'clay', ...Object.fromEntries(SOIL.map(([k]) => [k, text(l?.[k], 60)])) })),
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
  const calcs = goodSaved(data.saved).map((s, i) => ({ id: stamp + 1000 + i, name: text(s.name), title: text(s.title), url: s.url, at: new Date(s.at).getTime() ? s.at : new Date().toISOString(), project: ids.get(s.project) }));
  if (!saveProjects([...come, ...projects()]) || !saveList([...calcs, ...savedList()])) throw new Error('full');
  return [come.length, calcs.length];
}

/** Shortcuts on the home page: calculator ids, newest first. */
const ids = (key) => { const l = read(key); return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : []; };
export const recent = () => ids('recent');
export const noteRecent = (id) => write('recent', [id, ...recent().filter((x) => x !== id)].slice(0, 6));
export const starred = () => ids('starred');
export const star = (id, on) => write('starred', on ? [id, ...starred().filter((x) => x !== id)] : starred().filter((x) => x !== id));
