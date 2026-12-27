'use strict';
// Accounts and shared projects need a PostgreSQL database. Without one the app runs as before, with everything kept in the browser.
//   DATABASE_URL=postgres://...   the real thing
//   ACCOUNTS=memory               a throwaway database inside the app, for tests and for trying it out
const TABLES = `
create table if not exists people (id bigserial primary key, name text not null, key text not null unique, pass text not null, rescue text not null, made timestamptz not null default now());
create table if not exists sessions (token text primary key, person bigint not null references people on delete cascade, until timestamptz not null);
create index if not exists sessions_person on sessions (person);
create table if not exists shared (id uuid primary key, name text not null, body jsonb not null, version int not null default 1, changed timestamptz not null default now(), changed_by text not null);
create table if not exists members (project uuid not null references shared on delete cascade, person bigint not null references people on delete cascade, role text not null check (role in ('owner', 'editor', 'viewer')), primary key (project, person));
create index if not exists members_person on members (person);
create table if not exists invites (code text primary key, project uuid not null references shared on delete cascade, role text not null check (role in ('editor', 'viewer')), until timestamptz not null);
`;

function open() {
  if (process.env.DATABASE_URL) {
    const { Pool } = require('pg');
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 8000 });
    pool.on('error', (e) => console.error('Database:', e.message));
    return wrap((text, values) => pool.query(text, values), () => pool.query(TABLES));
  }
  if (process.env.ACCOUNTS === 'memory') {
    const { PGlite } = require('@electric-sql/pglite');
    const lite = new PGlite();
    return wrap((text, values) => lite.query(text, values), () => lite.exec(TABLES));
  }
  return null;
}
/** Makes the tables before the first question, and tries again if the database was not up yet. */
function wrap(query, prepare) {
  let ready = null;
  return async (text, values = []) => {
    ready ??= prepare().catch((e) => { ready = null; throw e; });
    await ready;
    return (await query(text, values)).rows;
  };
}
module.exports = { open };
