import { analyse } from './engine.mjs';
import { withSeepage } from './seepage.mjs';
import { weaken, loadMovement } from './fem.mjs';

onmessage = ({ data }) => {
  try { postMessage({ id: data.id, key: data.key, result: (data.what === 'weaken' ? weaken : data.what === 'move' ? loadMovement : analyse)(withSeepage(data.section), data.section.floor) }); } catch (e) { postMessage({ id: data.id, key: data.key, error: e.message }); }
};
