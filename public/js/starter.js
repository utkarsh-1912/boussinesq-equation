// Starting a project: an empty one, or a worked example that shows how the parts fit together.
import { projects, saveProjects, savedList, saveList, drawings, saveDrawings, newId, newLayer, openProject } from './saved.js';
import { catalogue, rework, urlOf } from './linked.js';
import { soilValues } from './soil.js';
import { showLoader, hideLoader } from './loader.js';
import { example } from './section/model.mjs';

const usual = () => { try { return localStorage.getItem('units') === 'us' ? 'us' : 'si'; } catch { return 'si'; } };
const info = { client: '', number: '', author: '', notes: '' };
const FULL = 'This browser would not save the project. Its storage may be full or blocked.';

export function newProject() {
  const list = projects(), names = new Set(list.map((p) => p.name));
  let n = list.length + 1;
  while (names.has(`Project ${n}`)) n++;
  const p = { id: newId(), name: `Project ${n}`, units: usual(), dw: '', info, layers: [newLayer()] };
  if (!saveProjects([p, ...list])) throw new Error(FULL);
  openProject(p.id);
  return p;
}

export async function exampleProject() {
  const calcs = await catalogue(), { units } = JSON.parse(document.getElementById('data').textContent), id = newId();
  const layer = (n, more) => ({ ...newLayer(), id: id + n, ...more });
  const project = {
    id, name: 'Riverside offices (example)', units: 'si', dw: '1.5', info: { ...info, client: 'Example client', number: 'EX-01', author: '', notes: 'Three-storey offices beside a river. Made-up values that show how a project works.' },
    layers: [
      layer(1, { name: 'Compacted fill', soil: 'sand', h: '1.5', g: '19', gsat: '20.5', c: '5', phi: '30', E: '20', nu: '0.3' }),
      layer(2, { name: 'Soft silty clay', soil: 'clay', h: '5', g: '17', gsat: '18', c: '8', phi: '22', cu: '35', E: '6', nu: '0.35', e0: '1.1', Cc: '0.35', Cr: '0.05', ocr: '1.3', cv: '2' }),
      layer(3, { name: 'Dense sand', soil: 'sand', h: '10', g: '18.5', gsat: '21', c: '0', phi: '38', E: '45', nu: '0.3' }),
    ],
  };
  const make = [['effective-stress', 'Stress in the ground today', 0], ['bearing-capacity', 'Pad footing F1', 1], ['footing-code', 'Pad footing F1 to Eurocode 7', 1], ['consolidation', 'Clay under the offices', 2], ['pile-capacity', 'Pile P1, instead of pads', 0]];
  const saved = await Promise.all(make.map(async ([to, name, n], i) => {
    const calc = calcs.get(to), at = Math.max(0, n - 1), soil = soilValues(calc, project, at, units, 'si');
    const inputs = { ...Object.fromEntries(calc.fields.map((f) => [f.id, structuredClone(f.def)])), ...soil };
    const s = { id: id + 10 + i, project: id, name, title: calc.title, at: new Date().toISOString(), url: urlOf(calc, { inputs, units: 'si', decimals: 3 }), link: { layer: n && project.layers[at].id, fields: Object.keys(soil) } };
    return rework(calc, s);
  }));
  const m = example();
  m.name = 'Access road embankment';
  if (!saveProjects([project, ...projects()]) || !saveList([...saved, ...savedList()]) || !saveDrawings([{ id: id + 20, project: id, name: m.name, at: new Date().toISOString(), data: m }, ...drawings()])) throw new Error(FULL);
  openProject(id);
}

/** Wires the two buttons that start a project, wherever they stand. */
export function startButtons(note) {
  document.getElementById('new').addEventListener('click', () => { try { newProject(); location.assign('/project?new'); } catch (e) { note(e.message); } });
  document.getElementById('example').addEventListener('click', async (e) => {
    e.target.disabled = true;
    showLoader('Setting up the example');
    try { await exampleProject(); location.assign('/project'); } catch (err) { hideLoader(true); note(err.message); e.target.disabled = false; }
  });
}
