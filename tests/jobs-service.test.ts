import { beforeEach, describe, expect, it, vi } from 'vitest';

// Minimal chainable fake for the supabase-js calls used by the jobs service.
const tables: Record<string, any> = {};
const calls: { table: string; op: string; payload?: unknown }[] = [];
function builder(table: string) {
  const state = { op: 'select' };
  const b: any = new Proxy({}, {
    get(_t, prop: string) {
      if (prop === 'then') return (res: (v: unknown) => void) => res({ data: tables[table] ?? null, error: null });
      return (...args: unknown[]) => {
        if (['insert', 'update', 'delete'].includes(prop)) { state.op = prop; calls.push({ table, op: prop, payload: args[0] }); }
        return b;
      };
    }
  });
  return b;
}
vi.mock('@/lib/supabase/admin', () => ({ adminClient: () => ({ from: (t: string) => builder(t) }), avatarUrl: () => null }));
import { createJob, updateJob } from '@/lib/services/jobs';

const owner = { id: 'owner-1', email: null, roles: ['employer' as const], staffPermissions: [] };
const input = {
  title: 'Build a company website', description: 'x'.repeat(60), category_id: 'cat', skills: ['SEO'], budget_usd_cents: 25000,
  experience_level: 'intermediate' as const, positions: 1, publish: false
};

beforeEach(() => { for (const k of Object.keys(tables)) delete tables[k]; calls.length = 0; });

describe('createJob', () => {
  it('blocks publishing for unverified employers but explains drafts are allowed', async () => {
    tables.categories = { id: 'cat' };
    tables.profiles = { verification_status: 'unpaid' };
    await expect(createJob(owner, { ...input, publish: true })).rejects.toMatchObject({ code: 'verification_required' });
    expect(calls.find((c) => c.table === 'jobs' && c.op === 'insert')).toBeUndefined();
  });
  it('rejects unknown categories and past deadlines', async () => {
    tables.categories = null;
    await expect(createJob(owner, input)).rejects.toMatchObject({ code: 'validation_error' });
    tables.categories = { id: 'cat' };
    await expect(createJob(owner, { ...input, deadline: '2000-01-01' })).rejects.toMatchObject({ code: 'validation_error' });
  });
});

describe('updateJob', () => {
  it("hides other employers' jobs as not found", async () => {
    tables.jobs = { id: 'j1', employer_id: 'someone-else', status: 'draft' };
    await expect(updateJob(owner, 'j1', { title: 'New title for the job' })).rejects.toMatchObject({ code: 'not_found' });
  });
  it('blocks moderated and closed jobs and invalid transitions', async () => {
    tables.jobs = { id: 'j1', employer_id: 'owner-1', status: 'removed' };
    await expect(updateJob(owner, 'j1', { title: 'New title for the job' })).rejects.toMatchObject({ code: 'forbidden' });
    tables.jobs = { id: 'j1', employer_id: 'owner-1', status: 'closed' };
    await expect(updateJob(owner, 'j1', { status: 'published' })).rejects.toMatchObject({ code: 'conflict' });
    tables.jobs = { id: 'j1', employer_id: 'owner-1', status: 'draft' };
    await expect(updateJob(owner, 'j1', { status: 'paused' })).rejects.toMatchObject({ code: 'conflict' });
  });
  it('requires verification to publish a draft', async () => {
    tables.jobs = { id: 'j1', employer_id: 'owner-1', status: 'draft' };
    tables.profiles = { verification_status: 'pending_verification' };
    await expect(updateJob(owner, 'j1', { status: 'published' })).rejects.toMatchObject({ code: 'verification_required' });
  });
});
