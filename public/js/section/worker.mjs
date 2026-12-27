import { analyse } from './engine.mjs';
import { withSeepage } from './seepage.mjs';
import { weaken, movement } from './fem.mjs';
import { drain } from './drain.mjs';

onmessage = ({ data }) => {
  try { postMessage({ id: data.id, key: data.key, result: data.what === 'drain' ? drain(withSeepage(data.from), withSeepage(data.section), data.section.floor, data.open) : data.what === 'move' ? movement(withSeepage(data.from), withSeepage(data.section), data.section.floor) : (data.what === 'weaken' ? weaken : analyse)(withSeepage(data.section), data.section.floor) }); } catch (e) { postMessage({ id: data.id, key: data.key, error: e.message }); }
};
