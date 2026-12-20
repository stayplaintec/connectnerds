/** Shared helpers for the integration suites (see docs/TESTING.md). */
import { createHmac } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';

export const BASE = process.env.IT_BASE ?? 'http://localhost:3111';
export const STACK = process.env.IT_STACK ?? 'http://localhost:3333';        // PostgREST + stand-ins
export const SECRET = process.env.IT_JWT_SECRET ?? 'super-secret-jwt-token-with-at-least-32-characters-long';
export const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY ?? 'sk_test_it';
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
export const jwt = (claims: object) => { const h = b64({ alg: 'HS256', typ: 'JWT' }), p = b64({ ...claims, exp: Math.floor(Date.now() / 1000) + 3600 }); return `${h}.${p}.${createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url')}`; };
const pgEnv = { ...process.env, PGHOST: '/tmp/pgrest/data', PGUSER: 'postgres' };
export const sql = (q: string) => execFileSync(process.env.IT_PSQL ?? 'psql', ['-X', '-q', '-t', '-A', '-d', 'cn', '-c', q], { env: pgEnv }).toString().trim().split('\n')[0]!;
export const sqlAll = (q: string) => execFileSync(process.env.IT_PSQL ?? 'psql', ['-X', '-q', '-t', '-A', '-d', 'cn', '-c', q], { env: pgEnv }).toString().trim();
/** Runs a statement in its own database session. Used to prove concurrent spends cannot overdraw. */
export const sqlAsync = (q: string) => new Promise<{ ok: boolean; out: string }>((resolve) => {
  const p = spawn(process.env.IT_PSQL ?? 'psql', ['-X', '-q', '-t', '-A', '-d', 'cn', '-c', q], { env: pgEnv }); let out = '';
  p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d)); p.on('close', (c) => resolve({ ok: c === 0, out: out.trim() }));
});
/** Clears all user data, then restores seed settings (truncate cascades into cms_settings). */
export function resetDb() {
  sql('truncate auth.users cascade');
  sql('truncate payment_events, exchange_rates, rate_limit_events, financial_transactions, idempotency_keys');
  execFileSync('rm', ['-rf', '/tmp/pgrest/objects/verification-videos']);
  execFileSync(process.env.IT_PSQL ?? 'psql', ['-X', '-q', '-d', 'cn', '-f', path.resolve(__dirname, '../../supabase/seed.sql')], { env: pgEnv });
}
export const mkUser = (email: string, meta: object) => sql(`insert into auth.users (email, raw_user_meta_data) values ('${email}', '${JSON.stringify(meta)}'::jsonb) returning id`);
export const mkStaff = (email: string, perms: string[], role: 'staff' | 'admin' = 'staff') => {
  const id = mkUser(email, {});
  sql(`insert into user_roles (user_id, role) values ('${id}', '${role}') returning user_id`);
  if (role === 'staff') sql(`insert into staff_profiles (user_id, display_name, permissions) values ('${id}','${email}', array[${perms.map((p) => `'${p}'`).join(',')}]::text[]) returning user_id`);
  return id;
};
export const token = (sub: string, extra: object = {}, email?: string) => jwt({ sub, role: 'authenticated', ...(email ? { email } : {}), ...extra });
export const cookieFor = (tok: string, sub: string) => `sb-localhost-auth-token=base64-${Buffer.from(JSON.stringify({ access_token: tok, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: sub, aud: 'authenticated' } })).toString('base64url')}`;

export async function api(tok: string | null, method: string, p: string, body?: unknown, raw?: BodyInit, headers: Record<string, string> = {}) {
  const res = await fetch(`${BASE}/api/v1${p}`, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(tok ? { authorization: `Bearer ${tok}` } : {}), ...headers }, body: raw ?? (body ? JSON.stringify(body) : undefined) });
  return { status: res.status, headers: res.headers, json: (await res.json().catch(() => null)) as any };
}
export const page = (p: string, cookie?: string) => fetch(`${BASE}${p}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });
export const stack = (p: string, body?: unknown) => fetch(`${STACK}${p}`, { method: body === undefined ? 'GET' : 'POST', body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => r.json().catch(() => null));

/** Fake Paystack controls (stand-in server). */
export const paystack = {
  set: (reference: string, patch: object) => stack('/__paystack/set', { reference, patch }),
  get: (reference: string) => stack(`/__paystack/get/${reference}`),
  fail: (on: boolean) => stack('/__paystack/fail', { on }),
  reset: () => stack('/__paystack/reset', {})
};
export const fx = { set: (b: object) => stack('/__fx/set', b) };
export const sign = (raw: string, secret = PAYSTACK_SECRET) => createHmac('sha512', secret).update(raw).digest('hex');
export const chargeEvent = (reference: string, id = Math.floor(Math.random() * 1e9), extra: object = {}) =>
  JSON.stringify({ event: 'charge.success', data: { id, reference, status: 'success', ...extra } });
export function webhook(raw: string, signature: string | null = sign(raw)) {
  return fetch(`${BASE}/api/v1/paystack/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', ...(signature ? { 'x-paystack-signature': signature } : {}) }, body: raw }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) as any }));
}
