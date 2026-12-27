import { analyse } from './engine.mjs';

onmessage = ({ data }) => {
  try { postMessage({ id: data.id, result: analyse(data.section) }); } catch (e) { postMessage({ id: data.id, error: String(e) }); }
};
