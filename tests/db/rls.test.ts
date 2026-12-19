import { beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { approve, as, freshDb, signUp } from './harness';

let db: PGlite;
let emp: string, emp2: string, free: string, rogue: string;
let categoryId: string;

const jobInsert = (employer: string, status = 'draft') => db.query(
  `insert into public.jobs (employer_id,title,description,category_id,budget_usd_cents,experience_level,status)
   values ($1,'Build a small shop website','${'x'.repeat(60)}',$2,12000,'intermediate',$3) returning id`, [employer, categoryId, status]);

beforeAll(async () => {
  db = await freshDb();
  emp = await signUp(db, 'e1@x.com', { account_type: 'employer', full_name: 'Emp One', country_code: 'us' });
  emp2 = await signUp(db, 'e2@x.com', { account_type: 'employer', full_name: 'Emp Two', country_code: 'GB' });
  free = await signUp(db, 'f@x.com', { account_type: 'freelancer', full_name: 'Free Lancer', country_code: 'GH' });
  rogue = await signUp(db, 'r@x.com', { account_type: 'admin', full_name: 'Rogue' });
  categoryId = (await db.query<{ id: string }>(`select id from public.categories where slug='website-development'`)).rows[0]!.id;
}, 60_000);

describe('signup trigger', () => {
  it('creates profile, role and country uppercased', async () => {
    const p = (await db.query<any>(`select account_type, country_code, verification_status from public.profiles where id=$1`, [emp])).rows[0];
    expect(p).toMatchObject({ account_type: 'employer', country_code: 'US', verification_status: 'unpaid' });
    expect((await db.query<any>(`select role from public.user_roles where user_id=$1`, [free])).rows).toEqual([{ role: 'freelancer' }]);
  });
  it('never grants admin/staff via signup metadata', async () => {
    expect((await db.query(`select 1 from public.profiles where id=$1`, [rogue])).rows).toHaveLength(0);
    expect((await db.query(`select 1 from public.user_roles where user_id=$1`, [rogue])).rows).toHaveLength(0);
  });
});

describe('profiles RLS and protected columns', () => {
  it('user cannot self-approve verification', async () => {
    await expect(as(db, { role: 'authenticated', uid: free }, () =>
      db.query(`update public.profiles set verification_status='approved' where id=$1`, [free]))).rejects.toThrow(/Protected profile fields/);
  });
  it('user can edit own name but not see others', async () => {
    await as(db, { role: 'authenticated', uid: free }, async () => {
      await db.query(`update public.profiles set full_name='Renamed' where id=$1`, [free]);
      expect((await db.query(`select id from public.profiles`)).rows).toEqual([{ id: free }]);
    });
  });
  it('user cannot write roles', async () => {
    await expect(as(db, { role: 'authenticated', uid: free }, () =>
      db.query(`insert into public.user_roles (user_id, role) values ($1,'admin')`, [free]))).rejects.toThrow();
  });
});

describe('jobs RLS and guards', () => {
  it('employer can create drafts but cannot publish while unverified', async () => {
    await as(db, { role: 'authenticated', uid: emp }, async () => {
      await jobInsert(emp, 'draft');
      await expect(jobInsert(emp, 'published')).rejects.toThrow(/must be verified/);
    });
  });
  it('verified employer can publish; public sees only published', async () => {
    await approve(db, emp);
    let id = '';
    await as(db, { role: 'authenticated', uid: emp }, async () => { id = ((await jobInsert(emp, 'published')).rows[0] as { id: string }).id; });
    await db.query(`insert into public.job_skills values ($1,'WordPress')`, [id]);
    await as(db, { role: 'anon' }, async () => {
      const rows = (await db.query<any>(`select status from public.jobs`)).rows;
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r: any) => r.status === 'published')).toBe(true);
      expect((await db.query(`select * from public.job_skills`)).rows).toHaveLength(1);
    });
  });
  it('freelancers cannot post jobs; employers cannot post as someone else', async () => {
    await expect(as(db, { role: 'authenticated', uid: free }, () => jobInsert(free))).rejects.toThrow();
    await expect(as(db, { role: 'authenticated', uid: emp }, () => jobInsert(emp2))).rejects.toThrow();
  });
  it('owners cannot set moderation statuses or touch others\' jobs', async () => {
    const id = (await db.query<any>(`select id from public.jobs where employer_id=$1 and status='published' limit 1`, [emp])).rows[0].id;
    await as(db, { role: 'authenticated', uid: emp }, async () => {
      await expect(db.query(`update public.jobs set status='removed' where id=$1`, [id])).rejects.toThrow(/moderators/);
      await db.query(`update public.jobs set status='paused' where id=$1`, [id]);
    });
    await as(db, { role: 'authenticated', uid: emp2 }, async () => {
      const r = await db.query(`update public.jobs set title='Hijacked title here' where id=$1 returning id`, [id]);
      expect(r.rows).toHaveLength(0);
    });
  });
  it('rejects float-like or out-of-range budgets', async () => {
    await expect(db.query(`insert into public.jobs (employer_id,title,description,category_id,budget_usd_cents,experience_level)
      values ($1,'Valid title long','${'y'.repeat(60)}',$2,100,'entry')`, [emp, categoryId])).rejects.toThrow();
  });
});

describe('public data', () => {
  it('anon reads active categories but not audit logs or settings', async () => {
    await as(db, { role: 'anon' }, async () => {
      expect((await db.query(`select 1 from public.categories`)).rows.length).toBeGreaterThan(5);
      expect((await db.query(`select 1 from public.audit_logs`)).rows).toHaveLength(0);
      expect((await db.query(`select 1 from public.cms_settings`)).rows).toHaveLength(0);
    });
  });
  it('full-text search finds jobs', async () => {
    const r = await db.query(`select 1 from public.jobs where search @@ websearch_to_tsquery('english','website')`);
    expect(r.rows.length).toBeGreaterThan(0);
  });
  it('avatars bucket is public with 5MB limit and image types only', async () => {
    const b = (await db.query<any>(`select public, file_size_limit, allowed_mime_types from storage.buckets where id='avatars'`)).rows[0];
    expect(b).toMatchObject({ public: true, file_size_limit: 5242880 });
    expect(b.allowed_mime_types).toEqual(['image/jpeg', 'image/png', 'image/webp']);
  });
});
