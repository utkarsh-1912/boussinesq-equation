import { el } from './dom.js';
import { call, sync, clearShared } from './cloud.js';

const box = document.getElementById('account');
const say = (text, bad) => { const n = document.getElementById('account-note'); n.textContent = text; n.className = bad ? 'alert' : 'hint'; };
const field = (id, label, type, complete, hint) => el('div', { class: 'field' }, el('label', { for: id }, label), el('div', { class: 'box' }, el('input', { id, name: id, type, autocomplete: complete, required: '', ...(type === 'password' && complete === 'new-password' && { minlength: 10 }), maxlength: 200, autocapitalize: 'none', spellcheck: 'false' })), hint && el('p', { class: 'hint' }, hint));
const value = (id) => document.getElementById(id).value;

function form(title, fields, action, done) {
  const go = el('button', { type: 'submit', class: 'main' }, title);
  return el('form', { class: 'panel narrow', onsubmit: async (e) => { e.preventDefault(); go.disabled = true; say(''); try { await done(); } catch (err) { say(err.message, true); } go.disabled = false; } }, el('h2', {}, title), ...fields, el('div', { class: 'bar' }, go, ...action));
}
const link = (text, onclick) => el('button', { type: 'button', class: 'quiet', onclick }, text);
const onward = () => { location.href = '/projects'; };

function codeCard(code) {
  const tick = el('input', { type: 'checkbox', onchange: () => { next.disabled = !tick.checked; } }), next = el('button', { type: 'button', class: 'main', onclick: onward }, 'Go to projects');
  next.disabled = true;
  box.replaceChildren(el('section', { class: 'panel narrow' }, el('h2', {}, 'Write down your recovery code'), el('p', { class: 'code' }, code),
    el('p', {}, 'If you forget your password, this code is the only way back in, because the app holds no email address for you. It is shown once.'),
    el('label', { class: 'tick-box' }, tick, 'I have saved the code somewhere safe'), el('div', { class: 'bar' }, next, link('Copy code', async () => { try { await navigator.clipboard.writeText(code); say('Copied.'); } catch { say('Copying was blocked. Select the code and copy it by hand.', true); } }))));
}
const signIn = () => box.replaceChildren(form('Sign in', [field('name', 'User name', 'text', 'username'), field('password', 'Password', 'password', 'current-password')],
  [link('Create an account', create), link('Forgot password', recover)], async () => { await call('POST', 'account/sign-in', { name: value('name'), password: value('password') }); onward(); }));
const create = () => box.replaceChildren(form('Create an account', [field('name', 'User name', 'text', 'username', 'People you share a project with will see it. It does not have to be your real name.'), field('password', 'Password', 'password', 'new-password', 'At least 10 characters. A few unrelated words work well.')],
  [link('I have an account', signIn)], async () => codeCard((await call('POST', 'account', { name: value('name'), password: value('password') })).code)));
const recover = () => box.replaceChildren(form('Set a new password', [field('name', 'User name', 'text', 'username'), field('code', 'Recovery code', 'text', 'off'), field('password', 'New password', 'password', 'new-password', 'At least 10 characters.')],
  [link('Back to sign in', signIn)], async () => codeCard((await call('POST', 'account/recover', { name: value('name'), code: value('code'), password: value('password') })).code)));

function home(name) {
  box.replaceChildren(el('section', { class: 'panel narrow' }, el('h2', { 'data-own': '' }, name), el('p', {}, 'You are signed in. Projects you keep in your account are on the ', el('a', { href: '/projects' }, 'Projects page'), '.'),
    el('div', { class: 'bar' }, el('button', { type: 'button', class: 'main', onclick: async () => {
      try { await sync(); } catch (e) { if (!confirm(`${e.message}\n\nSign out anyway? Changes that were not sent will be lost.`)) return; }
      try { await call('POST', 'account/sign-out'); } catch (e) { say(e.message, true); return; }
      clearShared(); say('Signed out. Projects from your account were taken off this browser.'); signIn();
    } }, 'Sign out'), el('a', { class: 'quiet', href: '/api/online/account/data', download: '' }, 'Download my data'))),
  form('Change password', [field('old', 'Current password', 'password', 'current-password'), field('next', 'New password', 'password', 'new-password', 'Signs you out everywhere else.')], [], async () => { await call('POST', 'account/password', { password: value('old'), next: value('next') }); home(name); say('Password changed.'); }),
  form('Delete account', [el('p', {}, 'This deletes your account and every project you own, for everyone it is shared with. It cannot be undone. Copies in this browser stay.'), field('gone', 'Password', 'password', 'current-password')], [], async () => {
    if (!confirm('Delete your account and the projects you own?')) return;
    await call('POST', 'account/delete', { password: value('gone') }); say('Your account is deleted.'); signIn();
  }));
}
call('GET', 'account').then(({ name }) => (name ? home(name) : signIn()), (e) => say(e.message, true));
