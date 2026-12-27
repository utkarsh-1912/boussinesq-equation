import { el } from './dom.js';
import { savedList, drawings, openProject, activeId } from './saved.js';

export const day = (at) => new Date(at).toLocaleDateString(document.documentElement.lang, { day: 'numeric', month: 'short', year: 'numeric' });
const count = (n, label) => el('div', {}, el('dd', {}, String(n)), el('dt', {}, label));

/** One project as a card: what it holds and whether anything in it fails. `more` adds buttons. */
export function projectCard(p, ...more) {
  const calcs = savedList().filter((s) => s.project === p.id), plans = drawings().filter((d) => d.project === p.id);
  const low = calcs.filter((s) => s.result?.ok === false).length + plans.filter((d) => d.result && d.result.F < d.result.target).length;
  const last = [...calcs, ...plans].map((x) => x.at).sort().at(-1);
  return el('li', { class: 'project-card', ...(p.id === activeId() && { 'data-open': '' }) },
    el('div', { class: 'card-head' }, el('h3', {}, el('a', { href: '/project', 'data-own': '', onclick: () => openProject(p.id) }, p.name)),
      p.cloud && el('span', { class: 'badge' }, p.cloud.role === 'viewer' ? 'Shared, you can look' : 'In your account')),
    el('p', { class: 'hint' }, p.info.client && el('span', { 'data-own': '' }, `${p.info.client}. `), last && el('span', {}, 'Last changed'), last && ` ${day(last)}`),
    el('dl', { class: 'counts' }, count(p.layers.filter((l) => l.h !== '').length, 'Soil layers'), count(calcs.length, 'Calculations'), count(plans.length, 'Drawings')),
    low ? el('p', {}, el('span', { class: 'verdict low' }, 'Below a limit'), ` ${low}`) : calcs.some((s) => s.result?.ok) ? el('p', {}, el('span', { class: 'verdict ok' }, 'All checks met')) : null,
    more.length > 0 && el('div', { class: 'card-tools' }, ...more));
}
