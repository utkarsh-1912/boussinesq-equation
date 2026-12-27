// The server's own calculation engine, run in the browser.
import { calculate, byId } from '/engine.js';

onmessage = ({ data: { job, id, body } }) => {
  let answer;
  try {
    answer = { ok: true, body: calculate(byId.get(id), body.inputs, body) };
  } catch (e) {
    answer = { ok: false, body: { error: e.fields ? e.message : 'The calculation failed. Check the inputs and try again.', fields: e.fields } };
  }
  postMessage({ job, answer });
};
