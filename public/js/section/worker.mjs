import { analyse } from './engine.mjs';
import { withSeepage } from './seepage.mjs';

onmessage = ({ data }) => {
  try { postMessage({ id: data.id, key: data.key, result: analyse(withSeepage(data.section)) }); } catch (e) { postMessage({ id: data.id, key: data.key, error: e.message }); }
};
