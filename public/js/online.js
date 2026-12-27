// Accounts on the project pages: keeping in step, sharing, and invitations.
import { el } from './dom.js';
import { projects, savedList, drawings } from './saved.js';
import { call, sync, upload } from './cloud.js';

const small = (label, name, onclick) => el('button', { type: 'button', class: 'quiet', 'aria-label': `${label} ${name}`, onclick }, label);

/** `note(text)` tells the person something; `changed()` redraws after the server brought something new. */
export function online(on, note, changed) {
  let me = null, timer = 0, state = '';
  const picture = () => JSON.stringify([projects().map(({ cloud, ...p }) => ({ ...p, cloud: cloud && [cloud.id, cloud.role] })), savedList(), drawings()]);
  const attempt = async (fn) => { try { await fn(); } catch (e) { note(e.message); } };
  async function step() {
    if (!me || document.hidden) return;
    const before = picture();
    try {
      const notes = await sync();
      state = 'Up to date';
      if (notes.length) note(notes.join(' '));
    } catch (e) { state = e.status === 0 ? 'Offline. Changes will be sent later.' : e.message; if (e.status === 401) { me = null; note('You were signed out. Sign in again to send your changes.'); } }
    if (picture() !== before) { dispatchEvent(new Event('project')); changed(); }
    document.querySelectorAll('.cloud-state').forEach((n) => { n.textContent = state; });
  }
  /** Sends changes a moment after the last one. */
  const later = () => { if (!me || !projects().some((p) => p.cloud)) return; clearTimeout(timer); timer = setTimeout(step, 1200); };

  function bar(p) {
    if (!on) return null;
    if (!me) return el('p', { class: 'hint' }, p.cloud ? 'In an account.' : 'Kept in this browser only.', ' ', el('a', { href: '/account' }, 'Sign in'), ' ', p.cloud ? 'to send and receive changes.' : 'to share it with your team.');
    if (!p.cloud) return el('div', { class: 'cloud' }, el('p', { class: 'hint' }, 'Kept in this browser only.'), small('Keep in my account', p.name, () => attempt(async () => { await upload(p); changed(); note(`“${p.name}” is now in your account. You can invite people to it.`); })));
    const { role, id } = p.cloud, out = el('div', { class: 'people' });
    const people = () => attempt(async () => {
      const all = await call('GET', `shared/${id}/people`), WHAT = { owner: 'Owner', editor: 'Can change', viewer: 'Can look' };
      out.replaceChildren(el('ul', { class: 'who' }, ...all.map((x) => el('li', {}, el('span', { 'data-own': '' }, x.name), el('span', { class: 'hint' }, WHAT[x.role]), role === 'owner' && x.role !== 'owner' && small('Remove', x.name, () => attempt(async () => { await call('POST', `shared/${id}/remove`, { name: x.name }); await people(); }))))),
        role === 'owner' ? el('div', { class: 'bar' }, ...[['editor', 'Invite to change'], ['viewer', 'Invite to look']].map(([kind, label]) => el('button', { type: 'button', class: 'outline', onclick: () => attempt(async () => {
          const { code, days } = await call('POST', `shared/${id}/invite`, { role: kind }), address = `${location.origin}/projects#join=${code}`;
          const box = el('input', { type: 'text', readonly: '', 'aria-label': 'Invitation link', class: 'invite' });
          box.value = address;
          out.querySelector('.invite')?.remove(); out.append(box); box.select();
          try { await navigator.clipboard.writeText(address); note(`Invitation link copied. It works for ${days} days, for anyone who has it.`); } catch { note(`Copy the link below. It works for ${days} days, for anyone who has it.`); }
        }) }, label)), small('End open invitations', `to ${p.name}`, () => attempt(async () => { await call('POST', `shared/${id}/end-invites`); out.querySelector('.invite')?.remove(); note('Links that were sent out no longer work.'); }))) : '');
    });
    return el('div', { class: 'cloud' }, el('span', { class: 'badge' }, role === 'viewer' ? 'Shared, you can look' : 'In your account'), el('span', { class: 'hint cloud-state', role: 'status' }, state), small('People', `in ${p.name}`, people),
      role === 'owner' ? small('Stop sharing', p.name, () => confirm(`Take “${p.name}” out of your account? Everyone else loses access to it online. A copy stays in this browser.`) && attempt(async () => { await call('DELETE', `shared/${id}`); await step(); changed(); }))
        : small('Leave', p.name, () => confirm(`Leave “${p.name}”? A copy stays in this browser.`) && attempt(async () => { await call('POST', `shared/${id}/leave`); await step(); changed(); })), out);
  }

  async function connect() {
    if (!on) return;
    const code = /^#join=([\w-]+)$/.exec(location.hash)?.[1], link = document.getElementById('account-link');
    if (code) { history.replaceState(null, '', location.pathname); try { sessionStorage.setItem('join', code); } catch { /* used below */ } }
    try { me = (await call('GET', 'account')).name; } catch { return; }
    if (link) link.textContent = me ? 'Account' : 'Sign in';
    let join = code;
    try { join = sessionStorage.getItem('join'); } catch { /* use the one from the address */ }
    if (join && !me) note('You were invited to a project. Sign in or create an account, and it will open here.');
    if (join && me) { try { sessionStorage.removeItem('join'); } catch { /* nothing kept */ } await attempt(async () => { await call('POST', 'shared/join', { code: join }); note('You joined the project.'); }); }
    await step(); changed();
    setInterval(step, 30000);
    addEventListener('visibilitychange', step);
  }
  return { bar, later, connect };
}
