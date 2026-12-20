/**
 * Full-stack integration: real Postgres + PostgREST (the same REST layer Supabase uses), real migrations, real RLS.
 * Runs only when IT_PGREST=1 (see docs/TESTING.md). Auth (GoTrue) and Storage are not part of this stack.
 */
import { createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { beforeAll, describe, expect, it } from 'vitest';

const ON = process.env.IT_PGREST === '1';
const SECRET = process.env.IT_JWT_SECRET ?? 'super-secret-jwt-token-with-at-least-32-characters-long';
const REST = process.env.IT_REST_URL ?? 'http://localhost:3333';
const PSQL = process.env.IT_PSQL ?? 'psql';
const resetSeed = () => execFileSync(process.env.IT_PSQL ?? 'psql', ['-X', '-q', '-d', 'cn', '-f', new URL('../../supabase/seed.sql', import.meta.url).pathname], { env: { ...process.env, PGHOST: '/tmp/pgrest/data', PGUSER: 'postgres' } });
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (claims: object) => { const h = b64({ alg: 'HS256', typ: 'JWT' }), p = b64({ ...claims, exp: Math.floor(Date.now() / 1000) + 3600 }); return `${h}.${p}.${createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url')}`; };
const sql = (q: string) => execFileSync(PSQL, ['-X', '-q', '-t', '-A', '-d', 'cn', '-c', q], { env: { ...process.env, PGHOST: '/tmp/pgrest/data', PGUSER: 'postgres' } }).toString().trim();

/** Calls PostgREST as a specific database user, exactly as supabase-js would with that user's JWT. */
async function rest(token: string | null, method: string, path: string, body?: unknown) {
  const res = await fetch(`${REST}/rest/v1/${path}`, { method, headers: { 'content-type': 'application/json', Prefer: 'return=representation', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

describe.skipIf(!ON)('full stack: services + RLS over PostgREST', () => {
  let svc: typeof import('@/lib/services/jobs');
  let fr: typeof import('@/lib/services/freelancers');
  let pr: typeof import('@/lib/services/profiles');
  let ids: { emp: string; emp2: string; free: string; free2: string };
  let employerP: any, freelancerP: any, categoryId: string, subCategoryId: string, designCategoryId: string;
  const principal = (id: string, role: 'employer' | 'freelancer') => ({ id, email: null, roles: [role], staffPermissions: [] as never[] });

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = REST;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = jwt({ role: 'anon' });
    process.env.SUPABASE_SERVICE_ROLE_KEY = jwt({ role: 'service_role' });
    svc = await import('@/lib/services/jobs'); fr = await import('@/lib/services/freelancers'); pr = await import('@/lib/services/profiles');
    sql(`truncate auth.users cascade`); resetSeed();
    const mk = (email: string, meta: object) => sql(`insert into auth.users (email, raw_user_meta_data) values ('${email}', '${JSON.stringify(meta)}'::jsonb) returning id`).split('\n')[0]!;
    ids = {
      emp: mk('e1@x.com', { account_type: 'employer', full_name: 'Employer One', country_code: 'US' }),
      emp2: mk('e2@x.com', { account_type: 'employer', full_name: 'Employer Two', country_code: 'GB' }),
      free: mk('f1@x.com', { account_type: 'freelancer', full_name: 'Ama Mensah', country_code: 'GH' }),
      free2: mk('f2@x.com', { account_type: 'freelancer', full_name: 'Tunde Bello', country_code: 'NG' })
    };
    employerP = principal(ids.emp, 'employer'); freelancerP = principal(ids.free, 'freelancer');
    categoryId = sql(`select id from categories where slug='web-and-software'`);
    designCategoryId = sql(`select id from categories where slug='design-and-creative'`);
    subCategoryId = sql(`select id from categories where slug='website-development'`);
  }, 60_000);

  const job = (o: object = {}) => ({ title: 'Build a company website', description: 'We need a clean five page website with a contact form. '.repeat(2), category_id: subCategoryId, skills: ['WordPress', 'SEO'], budget_usd_cents: 25000, experience_level: 'intermediate' as const, positions: 1, publish: false, ...o });

  it('signup trigger made profiles and roles; no one is verified yet', () => {
    expect(sql(`select count(*) from profiles where verification_status='unpaid'`)).toBe('4');
  });

  describe('freelancer directory (embedded filters through PostgREST)', () => {
    it('lists nobody until verification is approved', async () => {
      expect((await fr.listFreelancers({ limit: 20 })).items).toHaveLength(0);
      await expect(fr.getFreelancer(ids.free)).rejects.toMatchObject({ code: 'not_found' });
    });
    it('profiles can be completed by their owner, with role-specific rules', async () => {
      await pr.updateOwnProfile(freelancerP, { title: 'WordPress developer', bio: 'I build fast sites for small businesses.', skills: ['WordPress', 'SEO', 'wordpress'], experience_level: 'expert' });
      const me = await pr.getOwnProfile(freelancerP);
      expect(me.freelancer?.skills).toEqual(['SEO', 'WordPress']);
      await expect(pr.updateOwnProfile(freelancerP, { company_name: 'Nope' })).rejects.toMatchObject({ code: 'forbidden' });
      await expect(pr.updateOwnProfile(employerP, { skills: ['x'] })).rejects.toMatchObject({ code: 'forbidden' });
      await pr.updateOwnProfile(employerP, { company_name: 'Acme Ltd', website: 'https://acme.example' });
      expect((await pr.getOwnProfile(employerP)).employer?.company_name).toBe('Acme Ltd');
    });
    it('lists and filters verified freelancers; never exposes private fields', async () => {
      sql(`update profiles set verification_status='approved' where id in ('${ids.free}','${ids.free2}')`);
      sql(`update freelancer_profiles set title='Logo designer', bio='Brand identities' where user_id='${ids.free2}'`);
      const all = await fr.listFreelancers({ limit: 20 });
      expect(all.items.map((f) => f.full_name).sort()).toEqual(['Ama Mensah', 'Tunde Bello']);
      expect((await fr.listFreelancers({ limit: 20, country: 'GH' })).items.map((f) => f.full_name)).toEqual(['Ama Mensah']);
      expect((await fr.listFreelancers({ limit: 20, skill: 'seo' })).items.map((f) => f.full_name)).toEqual(['Ama Mensah']);
      expect((await fr.listFreelancers({ limit: 20, q: 'logo' })).items.map((f) => f.full_name)).toEqual(['Tunde Bello']);
      const keys = Object.keys(all.items[0]!);
      for (const forbidden of ['email', 'verification_status', 'account_status', 'avatar_path', 'roles']) expect(keys).not.toContain(forbidden);
      const p1 = await fr.listFreelancers({ limit: 1 });
      expect(p1.items).toHaveLength(1);
      const p2 = await fr.listFreelancers({ limit: 1, cursor: p1.next_cursor! });
      expect(p2.items[0]!.id).not.toBe(p1.items[0]!.id);
      expect(p2.next_cursor).toBeNull();
    });
    it('hides suspended freelancers', async () => {
      sql(`update profiles set account_status='suspended' where id='${ids.free2}'`);
      expect((await fr.listFreelancers({ limit: 20 })).items.map((f) => f.full_name)).toEqual(['Ama Mensah']);
      sql(`update profiles set account_status='active' where id='${ids.free2}'`);
    });
  });

  describe('jobs service', () => {
    let draftId: string, liveId: string, liveId2: string;
    it('unverified employers can draft but not publish', async () => {
      draftId = (await svc.createJob(employerP, job())).id;
      await expect(svc.createJob(employerP, job({ publish: true }))).rejects.toMatchObject({ code: 'verification_required' });
      expect(sql(`select count(*) from jobs where employer_id='${ids.emp}'`)).toBe('1');
      await expect(svc.updateJob(employerP, draftId, { status: 'published' })).rejects.toMatchObject({ code: 'verification_required' });
    });
    it('drafts are private to the owner', async () => {
      await expect(svc.getJob(draftId, null)).rejects.toMatchObject({ code: 'not_found' });
      await expect(svc.getJob(draftId, principal(ids.emp2, 'employer'))).rejects.toMatchObject({ code: 'not_found' });
      expect((await svc.getJob(draftId, employerP)).is_owner).toBe(true);
      expect((await svc.listPublishedJobs({ sort: 'newest', limit: 20 })).items).toHaveLength(0);
    });
    it('verified employers publish; public list, detail and privacy rules hold', async () => {
      sql(`update profiles set verification_status='approved' where id='${ids.emp}'`);
      liveId = (await svc.updateJob(employerP, draftId, { status: 'published' })).id;
      liveId2 = (await svc.createJob(employerP, job({ title: 'Design a logo and brand kit', description: 'Need a logo, colour palette and brand guide for a new bakery. '.repeat(2), category_id: designCategoryId, skills: ['Logo design'], budget_usd_cents: 9000, experience_level: 'entry', publish: true, country_preference: 'GH' }))).id;
      const list = await svc.listPublishedJobs({ sort: 'newest', limit: 20 });
      expect(list.items).toHaveLength(2);
      const item = list.items.find((j) => j.id === liveId)!;
      expect(item.employer).toEqual({ country_code: 'US', verified: true });
      expect(JSON.stringify(item)).not.toContain('Employer One');
      expect(item.skills).toEqual(['SEO', 'WordPress']);
      expect((await svc.getJob(liveId, null)).description.length).toBeGreaterThan(50);
    });
    it('searches, filters, sorts and paginates', async () => {
      const L = (o: object) => svc.listPublishedJobs({ sort: 'newest', limit: 20, ...o } as never);
      expect((await L({ q: 'logo' })).items.map((j) => j.id)).toEqual([liveId2]);
      expect((await L({ q: 'website' })).items.map((j) => j.id)).toEqual([liveId]);
      expect((await L({ q: "o'brien); drop table jobs;--" })).items).toHaveLength(0);
      expect((await L({ category: 'web-and-software' })).items.map((j) => j.id)).toEqual([liveId]); // via subcategory
      expect((await L({ category: 'design-and-creative' })).items.map((j) => j.id)).toEqual([liveId2]);
      expect((await L({ category: 'writing-and-translation' })).items).toHaveLength(0);
      expect((await L({ category: 'no-such-category' })).items).toHaveLength(0);
      expect((await L({ level: 'entry' })).items.map((j) => j.id)).toEqual([liveId2]);
      expect((await L({ country: 'GH' })).items.map((j) => j.id)).toEqual([liveId2]);
      expect((await L({ skill: 'seo' })).items.map((j) => j.id)).toEqual([liveId]);
      expect((await L({ sort: 'budget_desc' })).items.map((j) => j.budget_usd_cents)).toEqual([25000, 9000]);
      expect((await L({ sort: 'budget_asc' })).items.map((j) => j.budget_usd_cents)).toEqual([9000, 25000]);
      const p1 = await L({ limit: 1, sort: 'budget_desc' });
      const p2 = await L({ limit: 1, sort: 'budget_desc', cursor: p1.next_cursor });
      expect([p1.items[0]!.budget_usd_cents, p2.items[0]!.budget_usd_cents]).toEqual([25000, 9000]);
      expect(p2.next_cursor).toBeNull();
    });
    it('matched feed uses the freelancer skills', async () => {
      const m = await svc.listMatchedJobs(ids.free, { sort: 'newest', limit: 20 } as never);
      expect(m.has_skills).toBe(true);
      expect(m.items.map((j) => j.id)).toEqual([liveId]);
      const none = await svc.listMatchedJobs(ids.free2, { sort: 'newest', limit: 20 } as never);
      expect(none).toMatchObject({ has_skills: false, items: [] });
    });
    it('partial edits keep untouched fields; transitions are enforced', async () => {
      await svc.updateJob(employerP, liveId, { title: 'Build a five page company site' });
      const j = await svc.getJob(liveId, employerP);
      expect(j).toMatchObject({ title: 'Build a five page company site', positions: 1, budget_usd_cents: 25000, status: 'published' });
      expect(j.skills).toEqual(['SEO', 'WordPress']);
      await svc.updateJob(employerP, liveId, { skills: ['Figma'] });
      expect((await svc.getJob(liveId, employerP)).skills).toEqual(['Figma']);
      await svc.updateJob(employerP, liveId, { status: 'paused' });
      expect((await svc.listPublishedJobs({ sort: 'newest', limit: 20 })).items.map((x) => x.id)).toEqual([liveId2]);
      await svc.updateJob(employerP, liveId, { status: 'closed' });
      await expect(svc.updateJob(employerP, liveId, { status: 'published' })).rejects.toMatchObject({ code: 'conflict' });
      await expect(svc.updateJob(principal(ids.emp2, 'employer'), liveId2, { title: 'Hijack attempt title' })).rejects.toMatchObject({ code: 'not_found' });
    });
    it('writes audit entries', () => {
      expect(Number(sql(`select count(*) from audit_logs where action like 'job.%'`))).toBeGreaterThanOrEqual(4);
    });
  });

  describe('RLS as real database users (JWT through PostgREST)', () => {
    const asUser = (sub: string) => jwt({ role: 'authenticated', sub });
    it('a user cannot self-verify, change type, or write roles', async () => {
      const t = asUser(ids.emp2); // emp2 is NOT verified
      expect((await rest(t, 'PATCH', `profiles?id=eq.${ids.emp2}`, { verification_status: 'approved' })).status).toBeGreaterThanOrEqual(400);
      expect((await rest(t, 'PATCH', `profiles?id=eq.${ids.emp2}`, { account_type: 'freelancer' })).status).toBeGreaterThanOrEqual(400);
      expect((await rest(t, 'PATCH', `profiles?id=eq.${ids.emp2}`, { activation_paid_at: new Date().toISOString() })).status).toBeGreaterThanOrEqual(400);
      expect(sql(`select verification_status || ',' || account_type from profiles where id='${ids.emp2}'`)).toBe('unpaid,employer');
      expect((await rest(asUser(ids.free), 'PATCH', `profiles?id=eq.${ids.emp2}`, { full_name: 'Hijacked' })).body).toEqual([]);
      expect((await rest(t, 'POST', 'user_roles', { user_id: ids.emp2, role: 'admin' })).status).toBeGreaterThanOrEqual(400);
      expect((await rest(t, 'PATCH', `profiles?id=eq.${ids.emp2}`, { full_name: 'Employer Two Ltd' })).status).toBe(200);
    });
    it('users only see their own profile row', async () => {
      const r = await rest(asUser(ids.free), 'GET', 'profiles?select=id');
      expect(r.body).toEqual([{ id: ids.free }]);
      expect((await rest(null, 'GET', 'profiles?select=id')).body).toEqual([]);
    });
    it('anonymous clients read only published jobs and cannot read private tables', async () => {
      const jobs = (await rest(null, 'GET', 'jobs?select=status')).body as { status: string }[];
      expect(jobs.length).toBeGreaterThan(0);
      expect(jobs.every((j) => j.status === 'published')).toBe(true);
      for (const t of ['audit_logs', 'cms_settings', 'integration_settings', 'user_roles', 'user_verifications']) expect((await rest(null, 'GET', `${t}?select=*`)).body).not.toEqual(expect.arrayContaining([expect.anything()]));
      expect((await rest(null, 'POST', 'jobs', { title: 'x' })).status).toBeGreaterThanOrEqual(400);
    });
    it('employers cannot publish unverified, post as others, or set moderation statuses; freelancers cannot post', async () => {
      const base = { title: 'Another valid job title', description: 'd'.repeat(60), category_id: categoryId, budget_usd_cents: 5000, experience_level: 'entry' };
      const unverified = asUser(ids.emp2);
      expect((await rest(unverified, 'POST', 'jobs', { ...base, employer_id: ids.emp2, status: 'published' })).status).toBeGreaterThanOrEqual(400);
      expect((await rest(unverified, 'POST', 'jobs', { ...base, employer_id: ids.emp2, status: 'draft' })).status).toBe(201);
      expect((await rest(unverified, 'POST', 'jobs', { ...base, employer_id: ids.emp, status: 'draft' })).status).toBeGreaterThanOrEqual(400);
      expect((await rest(asUser(ids.emp), 'POST', 'jobs', { ...base, employer_id: ids.emp, status: 'removed' })).status).toBeGreaterThanOrEqual(400);
      expect((await rest(asUser(ids.free), 'POST', 'jobs', { ...base, employer_id: ids.free, status: 'draft' })).status).toBeGreaterThanOrEqual(400);
    });
    it('audit logs cannot be altered even by the service role', async () => {
      expect(() => sql(`update audit_logs set action='x'`)).toThrow();
      expect(() => sql(`delete from audit_logs`)).toThrow();
    });
  });
});
