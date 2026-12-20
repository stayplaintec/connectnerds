import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../../supabase');

/** Minimal Supabase shim: auth schema, roles, storage.buckets. Lets us run the REAL migrations and RLS locally. */
const SHIM = `
create schema auth; create schema storage;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema public, auth to anon, authenticated, service_role;
-- Supabase default privileges: new tables/sequences are open to the API roles (RLS then decides). Functions stay PUBLIC-executable unless revoked.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

export async function freshDb() {
  const db = new PGlite();
  await db.exec(SHIM);
  const files = readdirSync(path.join(root, 'migrations')).sort();
  for (const f of files) {
    const sql = readFileSync(path.join(root, 'migrations', f), 'utf8').replace(/create extension if not exists "(pgcrypto|citext)";/g, '');
    await db.exec(sql);
  }
  await db.exec(readFileSync(path.join(root, 'seed.sql'), 'utf8'));
  return db;
}

export async function signUp(db: PGlite, email: string, meta: Record<string, string>) {
  const r = await db.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2::jsonb) returning id`, [email, JSON.stringify(meta)]);
  return r.rows[0]!.id;
}

/** Run a callback as a given role/user, mirroring PostgREST: SET ROLE + jwt claim. */
export async function as<T>(db: PGlite, who: { role: 'anon' | 'authenticated' | 'service_role'; uid?: string }, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role ${who.role}; select set_config('request.jwt.claim.sub', '${who.uid ?? ''}', false);`);
  try { return await fn(); }
  finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
}

export const approve = (db: PGlite, id: string) => db.query(`update public.profiles set verification_status='approved' where id=$1`, [id]);
