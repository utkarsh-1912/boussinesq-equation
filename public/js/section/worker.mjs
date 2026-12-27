import { analyse } from './engine.mjs';

onmessage = ({ data }) => {
  try { postMessage({ id: data.id, key: data.key, result: analyse(data.section) }); } catch (e) { postMessage({ id: data.id, key: data.key, error: String(e) }); }
};
