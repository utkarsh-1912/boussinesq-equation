'use strict';
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const express = require('express');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const scrypt = promisify(crypto.scrypt), COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const DAYS = 30, INVITE_DAYS = 7, MOST = 100, UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
class Refused extends Error { constructor(status, message, more) { super(message); this.refused = status; this.more = more; } }

const sha = (text) => crypto.createHash('sha256').update(text).digest('hex');
async function lock(secret) { const salt = crypto.randomBytes(16); return `${salt.toString('hex')}:${(await scrypt(secret, salt, 32, COST)).toString('hex')}`; }
async function opens(secret, kept) { const [salt, hash] = kept.split(':'); return crypto.timingSafeEqual(await scrypt(secret, Buffer.from(salt, 'hex'), 32, COST), Buffer.from(hash, 'hex')); }
// Checked when a name does not exist, so the wait does not give that away.
const NOBODY = lock('nobody');
/** Twenty letters and digits that are hard to mix up, 100 bits. */
const newCode = () => Array.from(crypto.randomBytes(20), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b & 31]).join('').replace(/(.{5})(?=.)/g, '$1-');
const plainCode = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const nameOf = (v) => { const name = typeof v === 'string' ? v.normalize('NFKC').trim() : ''; if (!/^[\p{L}\p{M}\p{N}._-]{3,40}$/u.test(name)) throw new Refused(422, 'Use 3 to 40 letters, digits, dots or dashes for the user name, without spaces.'); return name; };
const passOf = (v, name) => {
  if (typeof v !== 'string' || v.length < 10 || v.length > 200) throw new Refused(422, 'Use a password of at least 10 characters.');
  if (v.toLowerCase().includes(name.toLowerCase()) || new Set(v).size < 5) throw new Refused(422, 'That password is too easy to guess. Try a few unrelated words.');
  return v;
};

module.exports = function accounts(ask, { strict = true } = {}) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // Changes are only taken from this app's own pages.
    if (req.method !== 'GET') {
      const site = req.get('sec-fetch-site'), origin = req.get('origin');
      let host = null;
      try { host = origin && new URL(origin).host; } catch { host = 'unknown'; }
      if ((site && site !== 'same-origin') || (host && host !== req.get('host')) || !req.is('application/json')) throw new Refused(403, 'This request did not come from the app.');
    }
    next();
  });
  router.use(express.json({ limit: '1mb' }));

  const slow = (minutes, limit, more = {}) => rateLimit({ windowMs: minutes * 60_000, limit: strict ? limit : 100000, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many tries. Wait a while, then try again.' }, ...more });
  const byName = slow(15, 10, { skipSuccessfulRequests: true, keyGenerator: (req) => `name:${String(req.body?.name ?? '').normalize('NFKC').trim().toLowerCase().slice(0, 60)}` });
  const byPlace = slow(15, 30, { skipSuccessfulRequests: true, keyGenerator: (req) => ipKeyGenerator(req.ip) });
  const steady = slow(1, 120);

  const cookie = (req, res, value, days) => res.cookie('sid', value, { httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/', maxAge: days * 864e5 });
  async function begin(req, res, person) {
    const token = crypto.randomBytes(32).toString('base64url');
    await ask('delete from sessions where until < now()');
    await ask(`insert into sessions values ($1, $2, now() + interval '${DAYS} days')`, [sha(token), person]);
    cookie(req, res, token, DAYS);
  }
  const token = (req) => /(?:^|;\s*)sid=([\w-]{43})(?:;|$)/.exec(req.get('cookie') ?? '')?.[1];
  async function who(req) {
    const t = token(req);
    return t ? (await ask('select p.id, p.name, p.pass from sessions s join people p on p.id = s.person where s.token = $1 and s.until > now()', [sha(t)]))[0] ?? null : null;
  }
  const signedIn = async (req, res, next) => { req.person = await who(req); if (!req.person) throw new Refused(401, 'Sign in first.'); next(); };
  const sure = async (req) => { if (!(await opens(String(req.body?.password ?? '').slice(0, 200), req.person.pass))) throw new Refused(403, 'That password is not right.'); };

  // ---- Accounts --------------------------------------------------------------------
  router.get('/account', async (req, res) => { const p = await who(req); res.json({ name: p?.name ?? null }); });
  router.post('/account', slow(60, 20), async (req, res) => {
    const name = nameOf(req.body?.name), pass = passOf(req.body?.password, name), code = newCode();
    const [made] = await ask('insert into people (name, key, pass, rescue) values ($1, $2, $3, $4) on conflict (key) do nothing returning id', [name, name.toLowerCase(), await lock(pass), await lock(plainCode(code))]);
    if (!made) throw new Refused(409, 'That user name is taken. Try another.');
    await begin(req, res, made.id);
    res.status(201).json({ name, code });
  });
  router.post('/account/sign-in', byPlace, byName, async (req, res) => {
    const [p] = await ask('select id, name, pass from people where key = $1', [String(req.body?.name ?? '').normalize('NFKC').trim().toLowerCase()]);
    if (!(await opens(String(req.body?.password ?? '').slice(0, 200), p?.pass ?? await NOBODY)) || !p) throw new Refused(401, 'That user name and password do not match.');
    await begin(req, res, p.id);
    res.json({ name: p.name });
  });
  router.post('/account/recover', byPlace, byName, async (req, res) => {
    const [p] = await ask('select id, name, rescue from people where key = $1', [String(req.body?.name ?? '').normalize('NFKC').trim().toLowerCase()]);
    if (!(await opens(plainCode(req.body?.code).slice(0, 60), p?.rescue ?? await NOBODY)) || !p) throw new Refused(401, 'That user name and recovery code do not match.');
    const pass = await lock(passOf(req.body?.password, p.name)), code = newCode();
    await ask('update people set pass = $2, rescue = $3 where id = $1', [p.id, pass, await lock(plainCode(code))]);
    await ask('delete from sessions where person = $1', [p.id]);
    await begin(req, res, p.id);
    res.json({ name: p.name, code });
  });
  router.post('/account/sign-out', async (req, res) => { const t = token(req); if (t) await ask('delete from sessions where token = $1', [sha(t)]); cookie(req, res, '', 0); res.json({}); });
  router.post('/account/password', byPlace, signedIn, async (req, res) => {
    await sure(req);
    await ask('update people set pass = $2 where id = $1', [req.person.id, await lock(passOf(req.body?.next, req.person.name))]);
    await ask('delete from sessions where person = $1', [req.person.id]);
    await begin(req, res, req.person.id);
    res.json({});
  });
  router.get('/account/data', steady, signedIn, async (req, res) => {
    const list = await ask('select s.id, s.name, s.body, m.role, s.changed from members m join shared s on s.id = m.project where m.person = $1', [req.person.id]);
    const [me] = await ask('select name, made from people where id = $1', [req.person.id]);
    res.set('Content-Disposition', 'attachment; filename="civilite-account.json"').json({ app: 'CiviLITE account', ...me, projects: list });
  });
  router.post('/account/delete', byPlace, signedIn, async (req, res) => {
    await sure(req);
    await ask("delete from shared where id in (select project from members where person = $1 and role = 'owner')", [req.person.id]);
    await ask('delete from people where id = $1', [req.person.id]);
    cookie(req, res, '', 0);
    res.json({});
  });

  // ---- Shared projects -------------------------------------------------------------
  const idOf = (req) => { if (!UUID.test(req.params.id)) throw new Refused(404, 'That shared project is gone, or you are no longer in it.'); return req.params.id; };
  const bodyOf = (req) => {
    const { name, body } = req.body ?? {};
    if (typeof name !== 'string' || !body || typeof body !== 'object' || Array.isArray(body) || !body.project || !Array.isArray(body.saved)) throw new Refused(422, 'The project could not be read.');
    return [name.trim().slice(0, 80) || 'Project', JSON.stringify(body).replaceAll('\\u0000', '')];
  };
  const mine = async (req, roles = ['owner', 'editor', 'viewer']) => {
    const [m] = await ask('select role from members where project = $1 and person = $2', [idOf(req), req.person.id]);
    if (!m) throw new Refused(404, 'That shared project is gone, or you are no longer in it.');
    if (!roles.includes(m.role)) throw new Refused(403, roles.length === 1 ? 'Only the owner can do that.' : 'You can look at this project but not change it.');
    return m.role;
  };
  const SELECT = 'select s.id, s.name, s.body, s.version, s.changed, s.changed_by as by, m.role from shared s join members m on m.project = s.id';
  router.use('/shared', steady, signedIn);
  router.get('/shared', async (req, res) => res.json(await ask('select s.id, s.version, m.role from shared s join members m on m.project = s.id where m.person = $1 order by s.changed desc', [req.person.id])));
  router.post('/shared', async (req, res) => {
    const [name, body] = bodyOf(req), id = crypto.randomUUID();
    const [{ n }] = await ask("select count(*)::int as n from members where person = $1 and role = 'owner'", [req.person.id]);
    if (n >= MOST) throw new Refused(422, `An account can hold ${MOST} projects. Stop sharing one first.`);
    // One statement, so a project can never be left without an owner.
    await ask("with s as (insert into shared (id, name, body, changed_by) values ($1, $2, $3, $4) returning id) insert into members select id, $5, 'owner' from s", [id, name, body, req.person.name, req.person.id]);
    res.status(201).json({ id, version: 1, role: 'owner' });
  });
  router.post('/shared/join', byPlace, async (req, res) => {
    const [i] = await ask('select project, role from invites where code = $1 and until > now()', [sha(plainCode(req.body?.code))]);
    if (!i) throw new Refused(404, 'That invitation has ended or was mistyped. Ask for a new one.');
    await ask('insert into members values ($1, $2, $3) on conflict (project, person) do nothing', [i.project, req.person.id, i.role]);
    res.json({ id: i.project });
  });
  router.get('/shared/:id', async (req, res) => { await mine(req); res.json((await ask(`${SELECT} where s.id = $1 and m.person = $2`, [req.params.id, req.person.id]))[0]); });
  router.put('/shared/:id', async (req, res) => {
    await mine(req, ['owner', 'editor']);
    const [name, body] = bodyOf(req), version = Number.isSafeInteger(req.body.version) ? req.body.version : -1;
    const [done] = await ask('update shared set name = $3, body = $4, version = version + 1, changed = now(), changed_by = $5 where id = $1 and version = $2 returning version', [req.params.id, version, name, body, req.person.name]);
    if (!done) throw new Refused(409, 'Someone else changed this project first.');
    res.json(done);
  });
  router.delete('/shared/:id', async (req, res) => { await mine(req, ['owner']); await ask('delete from shared where id = $1', [req.params.id]); res.json({}); });
  router.post('/shared/:id/leave', async (req, res) => {
    if (await mine(req) === 'owner') throw new Refused(422, 'The owner cannot leave. Stop sharing instead.');
    await ask('delete from members where project = $1 and person = $2', [req.params.id, req.person.id]);
    res.json({});
  });
  router.get('/shared/:id/people', async (req, res) => { await mine(req); res.json(await ask('select p.name, m.role from members m join people p on p.id = m.person where m.project = $1 order by m.role = \'owner\' desc, p.name', [req.params.id])); });
  router.post('/shared/:id/remove', async (req, res) => {
    await mine(req, ['owner']);
    // Links already sent out would let the person straight back in.
    await ask("delete from members where project = $1 and role <> 'owner' and person = (select id from people where key = $2)", [req.params.id, String(req.body?.name ?? '').toLowerCase()]);
    await ask('delete from invites where project = $1', [req.params.id]);
    res.json({});
  });
  router.post('/shared/:id/invite', async (req, res) => {
    await mine(req, ['owner']);
    const role = req.body?.role === 'viewer' ? 'viewer' : 'editor', code = newCode();
    await ask('delete from invites where until < now()');
    await ask(`insert into invites values ($1, $2, $3, now() + interval '${INVITE_DAYS} days')`, [sha(plainCode(code)), req.params.id, role]);
    res.status(201).json({ code, days: INVITE_DAYS });
  });
  router.post('/shared/:id/end-invites', async (req, res) => { await mine(req, ['owner']); await ask('delete from invites where project = $1', [req.params.id]); res.json({}); });

  // eslint-disable-next-line no-unused-vars
  router.use((err, req, res, next) => {
    if (err instanceof Refused) return res.status(err.refused).json({ error: err.message });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That project is too large to share. Remove some calculations.' });
    if (err.status === 413) return res.status(413).json({ error: 'This project is too large to share. Move some drawings to another project.' });
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'The request could not be read. Send JSON.' });
    console.error('Accounts:', err.message);
    res.status(503).json({ error: 'Accounts are not available just now. Your work in this browser is safe. Try again soon.' });
  });
  return router;
};
