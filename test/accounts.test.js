'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.ACCOUNTS = 'memory';
process.env.RATE_LIMIT = '100000';
const app = require('../app');
let base, server;
before(() => new Promise((ok) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; ok(); }); }));
after(() => server.close());

/** One visitor, with their own cookie. */
function visitor() {
  let jar = '';
  const go = async (method, path, body, headers = {}) => {
    const r = await fetch(`${base}/api/online/${path}`, { method, headers: { ...(method !== 'GET' && { 'content-type': 'application/json' }), cookie: jar, ...headers }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
    const set = r.headers.get('set-cookie');
    if (set) { jar = set.split(';')[0]; go.set = set; }
    return { status: r.status, body: await r.json() };
  };
  return go;
}
const WORDS = 'gravel lantern orbit', body = (h) => ({ project: { name: 'Site', layers: [{ h }] }, saved: [] });
const make = async (name) => { const go = visitor(); assert.equal((await go('POST', 'account', { name, password: WORDS })).status, 201); return go; };

test('sign up, sign in, recover and delete', async () => {
  const go = visitor(), made = await go('POST', 'account', { name: 'Asha.K', password: WORDS });
  assert.equal(made.status, 201);
  assert.match(go.set, /HttpOnly/i); assert.match(go.set, /SameSite=Lax/i);
  assert.equal((await go('GET', 'account')).body.name, 'Asha.K');
  assert.equal((await visitor()('POST', 'account', { name: 'asha.k', password: WORDS })).status, 409);
  for (const [name, password] of [['ab', WORDS], ['good', 'short'], ['good', 'aaaaaaaaaaaa'], ['good', 'good-good-1'], ['a b c', WORDS], [5, WORDS], ['good', null]]) assert.equal((await visitor()('POST', 'account', { name, password })).status, 422);
  const other = visitor();
  const wrong = await other('POST', 'account/sign-in', { name: 'asha.k', password: 'something else' }), nobody = await other('POST', 'account/sign-in', { name: 'nobody', password: WORDS });
  assert.equal(wrong.status, 401); assert.deepEqual(wrong.body, nobody.body);
  assert.equal((await other('POST', 'account/sign-in', { name: 'ASHA.K', password: WORDS })).status, 200);
  assert.equal((await visitor()('POST', 'account/recover', { name: 'asha.k', code: 'AAAAA-AAAAA', password: 'another long one' })).status, 401);
  const back = await visitor()('POST', 'account/recover', { name: 'asha.k', code: made.body.code.toLowerCase(), password: 'another long one' });
  assert.equal(back.status, 200); assert.notEqual(back.body.code, made.body.code);
  // Every earlier session ends, and the old code and password stop working.
  assert.equal((await go('GET', 'account')).body.name, null);
  assert.equal((await other('GET', 'shared')).status, 401);
  assert.equal((await other('POST', 'account/recover', { name: 'asha.k', code: made.body.code, password: 'another long two' })).status, 401);
  assert.equal((await other('POST', 'account/sign-in', { name: 'asha.k', password: 'another long one' })).status, 200);
  assert.equal((await other('POST', 'account/delete', { password: 'no' })).status, 403);
  assert.equal((await other('POST', 'account/delete', { password: 'another long one' })).status, 200);
  assert.equal((await other('POST', 'account/sign-in', { name: 'asha.k', password: 'another long one' })).status, 401);
});

test('shared projects: roles, versions, invitations', async () => {
  const [owner, editor, viewer, stranger] = await Promise.all(['owner1', 'editor1', 'viewer1', 'stranger1'].map(make));
  const { id } = (await owner('POST', 'shared', { name: 'Bridge', body: body(1) })).body;
  for (const [m, p] of [['GET', ''], ['PUT', ''], ['DELETE', ''], ['GET', '/people'], ['POST', '/invite'], ['POST', '/leave']]) assert.equal((await stranger(m, `shared/${id}${p}`, { name: 'x', version: 1, body: body(9) })).status, 404, `${m} ${p}`);
  assert.equal((await visitor()('GET', `shared/${id}`)).status, 401);
  const code = async (role) => (await owner('POST', `shared/${id}/invite`, { role })).body.code;
  const change = await code('editor'), look = await code('viewer');
  assert.equal((await editor('POST', 'shared/join', { code: change })).status, 200);
  assert.equal((await viewer('POST', 'shared/join', { code: look })).status, 200);
  // Joining again with the stronger link does not raise a role.
  await viewer('POST', 'shared/join', { code: change });
  assert.equal((await viewer('PUT', `shared/${id}`, { name: 'x', version: 1, body: body(2) })).status, 403);
  assert.deepEqual((await editor('PUT', `shared/${id}`, { name: 'Bridge', version: 1, body: body(2) })).body, { version: 2 });
  assert.equal((await owner('PUT', `shared/${id}`, { name: 'Bridge', version: 1, body: body(3) })).status, 409);
  const got = (await viewer('GET', `shared/${id}`)).body;
  assert.equal(got.by, 'editor1'); assert.equal(got.role, 'viewer'); assert.deepEqual(got.body, body(2));
  for (const go of [editor, viewer]) for (const p of ['/invite', '/remove', '/end-invites']) assert.equal((await go('POST', `shared/${id}${p}`)).status, 403);
  assert.equal((await editor('DELETE', `shared/${id}`)).status, 403);
  assert.equal((await owner('POST', `shared/${id}/leave`)).status, 422);
  // Someone removed cannot come back with the old link.
  await owner('POST', `shared/${id}/remove`, { name: 'editor1' });
  assert.equal((await editor('GET', `shared/${id}`)).status, 404);
  assert.equal((await editor('POST', 'shared/join', { code: change })).status, 404);
  assert.equal((await owner('PUT', `shared/${id}`, { name: 'x', version: 2, body: 'no' })).status, 422);
  // Deleting the owner's account removes the project for everyone.
  assert.equal((await owner('GET', 'account/data')).body.projects.length, 1);
  await owner('POST', 'account/delete', { password: WORDS });
  assert.equal((await viewer('GET', `shared/${id}`)).status, 404);
  assert.deepEqual((await viewer('GET', 'shared')).body, []);
});

test('requests from other websites are refused', async () => {
  const go = await make('careful1');
  assert.equal((await go('POST', 'shared', { name: 'x', body: body(1) }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await go('POST', 'shared', { name: 'x', body: body(1) }, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await go('POST', 'account/sign-out', {}, { 'content-type': 'text/plain' })).status, 403);
  assert.equal((await go('GET', 'account')).body.name, 'careful1');
});
