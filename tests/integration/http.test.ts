/**
 * HTTP-level checks against a RUNNING production build (`next start`) wired to the real Postgres + PostgREST stack.
 * Runs only when IT_HTTP=1. Auth uses real signed JWTs; GoTrue and Storage are stand-ins (see docs/TESTING.md).
 */
import { createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { beforeAll, describe, expect, it } from 'vitest';

const ON = process.env.IT_HTTP === '1';
const BASE = process.env.IT_BASE ?? 'http://localhost:3111';
const SECRET = process.env.IT_JWT_SECRET ?? 'super-secret-jwt-token-with-at-least-32-characters-long';
const resetSeed = () => execFileSync(process.env.IT_PSQL ?? 'psql', ['-X', '-q', '-d', 'cn', '-f', new URL('../../supabase/seed.sql', import.meta.url).pathname], { env: { ...process.env, PGHOST: '/tmp/pgrest/data', PGUSER: 'postgres' } });
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (claims: object) => { const h = b64({ alg: 'HS256', typ: 'JWT' }), p = b64({ ...claims, exp: Math.floor(Date.now() / 1000) + 3600 }); return `${h}.${p}.${createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url')}`; };
const sql = (q: string) => execFileSync(process.env.IT_PSQL ?? 'psql', ['-X', '-q', '-t', '-A', '-d', 'cn', '-c', q], { env: { ...process.env, PGHOST: '/tmp/pgrest/data', PGUSER: 'postgres' } }).toString().trim().split('\n')[0]!;

async function api(token: string | null, method: string, path: string, body?: unknown, raw?: BodyInit) {
  const res = await fetch(`${BASE}/api/v1${path}`, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: raw ?? (body ? JSON.stringify(body) : undefined) });
  return { status: res.status, headers: res.headers, json: (await res.json().catch(() => null)) as any };
}
// Cookie session as @supabase/ssr stores it, so server-rendered pages see a signed-in user.
const cookieFor = (token: string, sub: string) => `sb-localhost-auth-token=base64-${Buffer.from(JSON.stringify({ access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: sub, aud: 'authenticated' } })).toString('base64url')}`;
const page = (path: string, cookie?: string) => fetch(`${BASE}${path}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const form = (name: string, bytes: Buffer, type: string) => { const f = new FormData(); f.append('file', new File([new Uint8Array(bytes)], name, { type })); return f; };

describe.skipIf(!ON)('HTTP API and pages on the production build', () => {
  let emp: string, emp2: string, free: string, free2: string, T: Record<string, string>, cat: string, jobId: string;
  const job = (o: object = {}) => ({ title: 'Build a company website', description: 'We need a clean five page website with a contact form. '.repeat(2), category_id: cat, skills: ['WordPress', 'SEO'], budget_usd_cents: 25000, experience_level: 'intermediate', ...o });

  beforeAll(() => {
    sql(`truncate auth.users cascade`); resetSeed();
    const mk = (email: string, meta: object) => sql(`insert into auth.users (email, raw_user_meta_data) values ('${email}', '${JSON.stringify(meta)}'::jsonb) returning id`);
    emp = mk('e1@x.com', { account_type: 'employer', full_name: 'Employer One', country_code: 'US' });
    emp2 = mk('e2@x.com', { account_type: 'employer', full_name: 'Employer Two', country_code: 'GB' });
    free = mk('f1@x.com', { account_type: 'freelancer', full_name: 'Ama Mensah', country_code: 'GH' });
    free2 = mk('f2@x.com', { account_type: 'freelancer', full_name: 'Tunde Bello', country_code: 'NG' });
    T = { emp: jwt({ sub: emp, email: 'e1@x.com', role: 'authenticated' }), emp2: jwt({ sub: emp2, role: 'authenticated' }), free: jwt({ sub: free, role: 'authenticated' }), free2: jwt({ sub: free2, role: 'authenticated' }) };
    cat = sql(`select id from categories where slug='website-development'`);
  });

  describe('authentication and roles', () => {
    it('rejects missing, malformed and forged tokens', async () => {
      expect((await api(null, 'GET', '/me')).status).toBe(401);
      expect((await api('garbage', 'GET', '/me')).status).toBe(401);
      const forged = jwt({ sub: emp }).replace(/\.[^.]+$/, '.AAAA');
      expect((await api(forged, 'GET', '/me')).status).toBe(401);
    });
    it('/me returns DB roles, not anything the client claims', async () => {
      const r = await api(jwt({ sub: free, role: 'authenticated', app_role: 'admin', roles: ['admin'] }), 'GET', '/me');
      expect(r.status).toBe(200);
      expect(r.json.data).toMatchObject({ id: free, roles: ['freelancer'], profile: { account_type: 'freelancer', verification_status: 'unpaid' } });
      expect(r.headers.get('x-api-version')).toBe('1');
    });
    it('blocks suspended accounts', async () => {
      sql(`update profiles set account_status='suspended' where id='${free2}'`);
      expect((await api(T.free2!, 'GET', '/me')).status).toBe(403);
      sql(`update profiles set account_status='active' where id='${free2}'`);
    });
    it('role gates: freelancers cannot post jobs or list employer jobs; employers have no matched feed', async () => {
      expect((await api(T.free!, 'POST', '/jobs', job())).status).toBe(403);
      expect((await api(T.free!, 'GET', '/employers/jobs')).status).toBe(403);
      expect((await api(T.emp!, 'GET', '/jobs/matched')).status).toBe(403);
      expect((await api(null, 'GET', '/jobs/matched')).status).toBe(401);
    });
  });

  describe('profile API', () => {
    it('rejects protected/unknown fields with 422 and changes nothing', async () => {
      for (const bad of [{ verification_status: 'approved' }, { roles: ['admin'] }, { account_type: 'employer' }, { avatar_path: 'x/y.png' }]) {
        const r = await api(T.free!, 'PATCH', '/users/profile', bad);
        expect(r.status).toBe(422);
      }
      expect(sql(`select verification_status from profiles where id='${free}'`)).toBe('unpaid');
    });
    it('updates own profile; freelancer/employer-only fields are enforced', async () => {
      const r = await api(T.free!, 'PATCH', '/users/profile', { title: 'WordPress developer', bio: 'I build fast sites.', skills: ['WordPress', 'SEO', 'seo'] });
      expect(r.status).toBe(200);
      expect(r.json.data.freelancer.skills).toEqual(['SEO', 'WordPress']);
      expect((await api(T.free!, 'PATCH', '/users/profile', { company_name: 'x' })).status).toBe(403);
      expect((await api(T.emp!, 'PATCH', '/users/profile', { website: 'javascript:alert(1)' })).status).toBe(422);
      expect((await api(T.emp!, 'PATCH', '/users/profile', { company_name: 'Acme', website: 'https://acme.example' })).status).toBe(200);
    });
    it('avatar upload validates by content, not by name or declared type', async () => {
      expect((await api(T.free!, 'POST', '/users/avatar')).status).toBe(422);
      expect((await api(T.free!, 'POST', '/users/avatar', undefined, form('me.png', Buffer.from('<?php echo 1;'), 'image/png'))).status).toBe(422);
      expect((await api(T.free!, 'POST', '/users/avatar', undefined, form('me.svg', Buffer.from('<svg onload=alert(1)>'), 'image/svg+xml'))).status).toBe(422);
      expect((await api(T.free!, 'POST', '/users/avatar', undefined, form('big.png', Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]), 'image/png'))).status).toBe(422);
      expect((await api(null, 'POST', '/users/avatar', undefined, form('me.png', PNG, 'image/png'))).status).toBe(401);
      const ok = await api(T.free!, 'POST', '/users/avatar', undefined, form('renamed.txt', PNG, 'text/plain'));
      expect(ok.status).toBe(200);
      expect(ok.json.data.avatar_url).toMatch(new RegExp(`/storage/v1/object/public/avatars/${free}/[0-9a-f-]+\\.png$`));
      expect(sql(`select avatar_path from profiles where id='${free}'`)).toMatch(new RegExp(`^${free}/`));
    });
  });

  describe('jobs API', () => {
    it('validates input with field-level errors', async () => {
      const r = await api(T.emp!, 'POST', '/jobs', job({ budget_usd_cents: 10.5, title: 'short' }));
      expect(r.status).toBe(422);
      expect([...new Set(r.json.error.details.map((d: any) => d.path))].sort()).toEqual(['budget_usd_cents', 'title']);
      expect((await api(T.emp!, 'POST', '/jobs', job({ category_id: '00000000-0000-4000-8000-000000000000' }))).json.error.code).toBe('validation_error');
      expect((await api(T.emp!, 'POST', '/jobs', undefined, 'not json')).status).toBe(422);
    });
    it('unverified employer: draft OK, publish blocked with a clear code', async () => {
      const blocked = await api(T.emp!, 'POST', '/jobs', job({ publish: true }));
      expect(blocked.status).toBe(403);
      expect(blocked.json.error.code).toBe('verification_required');
      const draft = await api(T.emp!, 'POST', '/jobs', job());
      expect(draft.status).toBe(201);
      jobId = draft.json.data.id;
      expect(draft.json.data).toMatchObject({ status: 'draft', budget_usd_cents: 25000 });
      expect((await api(null, 'GET', `/jobs/${jobId}`)).status).toBe(404);
      expect((await api(T.emp2!, 'GET', `/jobs/${jobId}`)).status).toBe(404);
      expect((await api(T.emp!, 'GET', `/jobs/${jobId}`)).json.data.is_owner).toBe(true);
      expect((await api(null, 'GET', '/jobs')).json.data).toHaveLength(0);
    });
    it('after verification: publish, public listing, privacy, search and paging', async () => {
      sql(`update profiles set verification_status='approved' where id='${emp}'`);
      expect((await api(T.emp!, 'PATCH', `/jobs/${jobId}`, { status: 'published' })).status).toBe(200);
      const second = await api(T.emp!, 'POST', '/jobs', job({ title: 'Design a logo for our bakery', description: 'Need a logo and a colour palette for a new bakery brand. '.repeat(2), skills: ['Logo design'], budget_usd_cents: 9000, publish: true }));
      expect(second.status).toBe(201);
      const list = await api(null, 'GET', '/jobs');
      expect(list.json.data).toHaveLength(2);
      expect(JSON.stringify(list.json)).not.toMatch(/Employer One|e1@x\.com/);
      expect(list.json.data[0].employer).toEqual({ country_code: 'US', verified: true });
      expect((await api(null, 'GET', '/jobs?q=logo')).json.data).toHaveLength(1);
      expect((await api(null, 'GET', '/jobs?sort=budget_desc')).json.data[0].budget_usd_cents).toBe(25000);
      const p1 = await api(null, 'GET', '/jobs?limit=1');
      expect(p1.json.meta.next_cursor).toBeTruthy();
      expect((await api(null, 'GET', `/jobs?limit=1&cursor=${p1.json.meta.next_cursor}`)).json.meta.next_cursor).toBeNull();
      expect((await api(null, 'GET', '/jobs?cursor=%%%')).status).toBe(422);
      expect((await api(null, 'GET', '/jobs?limit=999')).status).toBe(422);
      expect((await api(null, 'GET', '/jobs?sort=hourly')).status).toBe(422);
    });
    it('only the owner edits; transitions enforced; partial edit keeps other fields', async () => {
      expect((await api(T.emp2!, 'PATCH', `/jobs/${jobId}`, { title: 'Hijack attempt title' })).status).toBe(404); // another employer's job is hidden, not 'forbidden'
      const edit = await api(T.emp!, 'PATCH', `/jobs/${jobId}`, { title: 'Build a five page company site' });
      expect(edit.json.data).toMatchObject({ title: 'Build a five page company site', positions: 1, budget_usd_cents: 25000, status: 'published' });
      expect((await api(T.emp!, 'PATCH', `/jobs/${jobId}`, { status: 'removed' })).status).toBe(422); // moderation states are not settable
      expect((await api(T.emp!, 'PATCH', `/jobs/${jobId}`, { status: 'closed' })).status).toBe(200);
      expect((await api(T.emp!, 'PATCH', `/jobs/${jobId}`, { status: 'published' })).status).toBe(409);
    });
    it('matched feed follows freelancer skills', async () => {
      const m = await api(T.free!, 'GET', '/jobs/matched');
      expect(m.status).toBe(200);
      expect(m.json.meta.has_skills).toBe(true);
      expect(m.json.data).toHaveLength(0); // the SEO/WordPress job was closed; the logo job does not match
      expect((await api(T.free2!, 'GET', '/jobs/matched')).json.meta.has_skills).toBe(false);
    });
    it('employer job list contains only own jobs', async () => {
      expect((await api(T.emp!, 'GET', '/employers/jobs')).json.data).toHaveLength(2);
      expect((await api(T.emp2!, 'GET', '/employers/jobs')).json.data).toHaveLength(0);
    });
  });

  describe('freelancer directory API', () => {
    it('lists only verified freelancers and exposes no private fields', async () => {
      expect((await api(null, 'GET', '/freelancers')).json.data).toHaveLength(0);
      sql(`update profiles set verification_status='approved' where id='${free}'`);
      const r = await api(null, 'GET', '/freelancers');
      expect(r.json.data).toHaveLength(1);
      expect(Object.keys(r.json.data[0])).not.toEqual(expect.arrayContaining(['email']));
      expect(JSON.stringify(r.json)).not.toContain('f1@x.com');
      expect((await api(null, 'GET', `/freelancers/${free}`)).status).toBe(200);
      expect((await api(null, 'GET', `/freelancers/${free2}`)).status).toBe(404);
      expect((await api(null, 'GET', '/freelancers/not-a-uuid')).status).toBe(404);
      expect((await api(null, 'GET', '/freelancers?country=GH')).json.data).toHaveLength(1);
      expect((await api(null, 'GET', '/freelancers?country=NG')).json.data).toHaveLength(0);
    });
  });

  describe('registration validation (before any auth call)', () => {
    const base = { full_name: 'Ama M', email: 'a@b.co', password: 'long-password-1', country_code: 'GH', account_type: 'freelancer' };
    it('rejects non-African freelancers, admin/staff signup, weak passwords, bad JSON', async () => {
      expect((await api(null, 'POST', '/auth/register', { ...base, country_code: 'US' })).status).toBe(422);
      expect((await api(null, 'POST', '/auth/register', { ...base, account_type: 'admin' })).status).toBe(422);
      expect((await api(null, 'POST', '/auth/register', { ...base, password: 'short' })).status).toBe(422);
      expect((await api(null, 'POST', '/auth/register', undefined, 'nope')).status).toBe(422);
      expect((await api(null, 'POST', '/auth/login', { email: 'bad' })).status).toBe(422);
    });
  });

  describe('pages and links', () => {
    it('public pages render', async () => {
      for (const p of ['/', '/jobs', '/freelancers', '/about', '/how-it-works', '/pricing', '/safety', '/faqs', '/design-system', '/login', '/register', '/register?type=freelancer']) {
        const r = await page(p); expect(r.status, p).toBe(200);
      }
      const home = await (await page('/')).text();
      expect(home).toContain('Design a logo for our bakery'); // real DB data on the homepage
      expect((await page('/jobs?q=logo')).status).toBe(200);
      expect(await (await page(`/jobs/${jobId}`)).text()).not.toContain('Build a five page company site'); // closed job is not public
      expect((await page(`/freelancers/${free}`)).status).toBe(200);
      expect((await page('/nope')).status).toBe(404);
      expect((await page('/jobs/not-a-uuid')).status).toBe(404);
    });
    it('every internal link on every public page resolves (no broken links)', async () => {
      const seen = new Set<string>(), broken: string[] = [], queue = ['/', '/jobs', '/freelancers', '/pricing'];
      while (queue.length) {
        const p = queue.shift()!; if (seen.has(p)) continue; seen.add(p);
        const res = await page(p); const html = await res.text();
        if (res.status !== 200) { broken.push(`${p} -> ${res.status}`); continue; }
        for (const m of html.matchAll(/href="(\/[^"#?]*(?:\?[^"#]*)?)"/g)) {
          const href = m[1]!.replace(/&amp;/g, '&');
          if (/^\/(_next|favicon)/.test(href) || seen.has(href) || queue.includes(href)) continue;
          queue.push(href);
        }
        expect(html, `${p} has an empty link`).not.toMatch(/href="#"|href=""/);
      }
      expect(broken).toEqual([]);
      expect(seen.size).toBeGreaterThan(10);
    });
    it('anonymous users are redirected from the dashboard; signed-in users are redirected away from login', async () => {
      for (const p of ['/dashboard', '/dashboard/employer', '/dashboard/freelancer', '/dashboard/profile', '/dashboard/jobs/new']) {
        const r = await page(p); expect(r.status, p).toBe(307); expect(r.headers.get('location')).toContain('/login');
      }
      const r = await page('/login', cookieFor(T.emp!, emp)); expect(r.status).toBe(307); expect(r.headers.get('location')).toContain('/dashboard/employer');
    });
    it('dashboards render real data for the right role and bounce the wrong role', async () => {
      const ec = cookieFor(T.emp!, emp), fc = cookieFor(T.free!, free);
      const e = await page('/dashboard/employer', ec); expect(e.status).toBe(200);
      const eh = await e.text(); expect(eh).toContain('Design a logo for our bakery'); expect(eh).toContain('Build a five page company site');
      const f = await page('/dashboard/freelancer?feed=all', fc); expect(f.status).toBe(200);
      expect(await f.text()).toContain('Design a logo for our bakery');
      expect((await page('/dashboard/freelancer', ec)).headers.get('location')).toContain('/dashboard');
      expect((await page('/dashboard/employer', fc)).status).toBe(307);
      expect((await page('/dashboard/jobs/new', fc)).status).toBe(307);
      for (const [p, c] of [['/dashboard/profile', ec], ['/dashboard/profile', fc], ['/dashboard/jobs/new', ec], [`/dashboard/jobs/${jobId}/edit`, ec]] as const) expect((await page(p, c)).status, p).toBe(200);
      expect((await page(`/dashboard/jobs/${jobId}/edit`, cookieFor(T.emp2!, emp2))).status).toBe(404); // not the owner
    });
    it('sets security headers and does not leak server secrets into pages', async () => {
      const r = await page('/'); const html = await r.text();
      expect(r.headers.get('x-frame-options')).toBe('DENY');
      expect(r.headers.get('x-content-type-options')).toBe('nosniff');
      expect(r.headers.get('strict-transport-security')).toContain('max-age');
      expect(r.headers.get('x-powered-by')).toBeNull();
      expect(html).not.toContain(process.env.SUPABASE_SERVICE_ROLE_KEY ?? 'no-key-set');
      expect(html).not.toMatch(/service_role|SERVICE_ROLE/);
    });
  });
});
