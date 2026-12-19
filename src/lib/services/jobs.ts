import { ApiError } from '@/lib/api/errors';
import { decodeCursor, encodeCursor } from '@/lib/api/pagination';
import type { Principal } from '@/lib/api/permissions';
import { hasStaffPermission } from '@/lib/api/permissions';
import { adminClient } from '@/lib/supabase/admin';
import type { z } from 'zod';
import type { jobInput, jobListQuery, jobUpdateInput } from '@/lib/validators/job';

type JobInput = z.infer<typeof jobInput>;
type JobUpdate = z.infer<typeof jobUpdateInput>;
export type JobListQuery = z.infer<typeof jobListQuery>;

const SELECT =
  'id,employer_id,title,description,budget_usd_cents,experience_level,country_preference,deadline,positions,status,published_at,created_at,' +
  'category:categories(id,slug,name),skills:job_skills(skill),employer:profiles(country_code,verification_status)';

/* eslint-disable @typescript-eslint/no-explicit-any */
export function shapeJob(row: any): ReturnType<typeof shapeBase>;
export function shapeJob(row: any, withDescription: true): ReturnType<typeof shapeBase> & { description: string };
export function shapeJob(row: any, withDescription = false) {
  const base = shapeBase(row);
  return withDescription ? { ...base, description: row.description as string } : base;
}

export type JobSummary = ReturnType<typeof shapeBase>;
function shapeBase(row: any) {
  return {
    id: row.id as string,
    title: row.title as string,
    summary: String(row.description).slice(0, 280),
    budget_usd_cents: row.budget_usd_cents as number,
    experience_level: row.experience_level,
    country_preference: row.country_preference ?? null,
    deadline: row.deadline ?? null,
    positions: row.positions as number,
    status: row.status,
    published_at: row.published_at ?? null,
    created_at: row.created_at as string,
    category: row.category ?? null,
    skills: ((row.skills ?? []) as { skill: string }[]).map((s) => s.skill).sort(),
    // Public pages never show the employer's identity, only country and verified status.
    employer: row.employer ? { country_code: row.employer.country_code ?? null, verified: row.employer.verification_status === 'approved' } : null
  };
}

/** Strip characters that have meaning inside PostgREST filter grammar / tsquery. */
const clean = (s: string) => s.replace(/[,()%*\\:'"&|!<>]/g, ' ').replace(/\s+/g, ' ').trim();

function offsetFrom(cursor?: string) {
  if (!cursor) return 0;
  const n = Number(decodeCursor(cursor).o);
  if (!Number.isInteger(n) || n < 0 || n > 100_000) throw new ApiError('validation_error', 'Invalid cursor.');
  return n;
}

export async function listPublishedJobs(q: JobListQuery, opts?: { skills?: string[] }) {
  const db = adminClient();
  const offset = offsetFrom(q.cursor);

  let jobIds: string[] | null = null;
  const skillFilter = q.skill ? [clean(q.skill)] : opts?.skills;
  if (skillFilter && skillFilter.length) {
    const { data } = await db.from('job_skills').select('job_id,skill');
    const wanted = new Set(skillFilter.map((s) => s.toLowerCase()));
    jobIds = [...new Set((data ?? []).filter((r) => wanted.has(r.skill.toLowerCase())).map((r) => r.job_id))];
    if (jobIds.length === 0) return { items: [], next_cursor: null };
  }

  let query = db.from('jobs').select(SELECT).eq('status', 'published');
  if (jobIds) query = query.in('id', jobIds);
  if (q.q && clean(q.q)) query = query.textSearch('search', clean(q.q), { type: 'websearch', config: 'english' });
  if (q.level) query = query.eq('experience_level', q.level);
  if (q.country) query = query.eq('country_preference', q.country);
  if (q.category) {
    const { data: cat } = await db.from('categories').select('id').eq('slug', q.category).maybeSingle();
    const { data: kids } = cat ? await db.from('categories').select('id').eq('parent_id', cat.id) : { data: [] };
    if (!cat) return { items: [], next_cursor: null };
    query = query.in('category_id', [cat.id, ...(kids ?? []).map((k) => k.id)]);
  }
  switch (q.sort) {
    case 'budget_desc': query = query.order('budget_usd_cents', { ascending: false }); break;
    case 'budget_asc': query = query.order('budget_usd_cents', { ascending: true }); break;
    case 'deadline': query = query.order('deadline', { ascending: true, nullsFirst: false }); break;
    default: query = query.order('published_at', { ascending: false });
  }
  query = query.order('id').range(offset, offset + q.limit); // fetch limit+1 to detect another page

  const { data, error } = await query;
  if (error) throw new ApiError('internal_error', 'Could not load jobs.');
  const rows = data ?? [];
  const hasMore = rows.length > q.limit;
  return { items: rows.slice(0, q.limit).map((r) => shapeJob(r)), next_cursor: hasMore ? encodeCursor({ o: offset + q.limit }) : null };
}

export async function getJob(id: string, viewer: Principal | null) {
  const { data, error } = await adminClient().from('jobs').select(SELECT).eq('id', id).maybeSingle();
  if (error) throw new ApiError('internal_error', 'Could not load the job.');
  const row = data as any;
  if (!row) throw new ApiError('not_found', 'This job does not exist.');
  const canSeePrivate = viewer && (viewer.id === row.employer_id || hasStaffPermission(viewer, 'moderate_jobs'));
  if (row.status !== 'published' && !canSeePrivate) throw new ApiError('not_found', 'This job does not exist.');
  return { ...shapeJob(row, true), is_owner: viewer?.id === row.employer_id };
}

export async function listEmployerJobs(employerId: string) {
  const { data, error } = await adminClient().from('jobs').select(SELECT).eq('employer_id', employerId).order('created_at', { ascending: false }).limit(100);
  if (error) throw new ApiError('internal_error', 'Could not load your jobs.');
  return (data ?? []).map((r) => shapeJob(r));
}

async function assertCategory(id: string) {
  const { data } = await adminClient().from('categories').select('id').eq('id', id).eq('is_active', true).maybeSingle();
  if (!data) throw new ApiError('validation_error', 'Choose a valid category.', [{ path: 'category_id', message: 'Unknown category.' }]);
}

async function assertCanPublish(employerId: string) {
  const { data } = await adminClient().from('profiles').select('verification_status').eq('id', employerId).maybeSingle();
  if (data?.verification_status !== 'approved')
    throw new ApiError('verification_required', 'Your account must be verified before you can publish jobs. You can save this job as a draft now.');
}

function assertDeadline(deadline?: string | null) {
  if (deadline && deadline < new Date().toISOString().slice(0, 10))
    throw new ApiError('validation_error', 'The deadline must be today or later.', [{ path: 'deadline', message: 'Pick a future date.' }]);
}

export async function createJob(p: Principal, input: JobInput) {
  assertDeadline(input.deadline);
  await assertCategory(input.category_id);
  if (input.publish) await assertCanPublish(p.id);
  const db = adminClient();
  const { data, error } = await db.from('jobs').insert({
    employer_id: p.id, title: input.title, description: input.description, category_id: input.category_id,
    budget_usd_cents: input.budget_usd_cents, experience_level: input.experience_level,
    country_preference: input.country_preference ?? null, deadline: input.deadline ?? null, positions: input.positions,
    status: input.publish ? 'published' : 'draft', published_at: input.publish ? new Date().toISOString() : null
  }).select('id').single();
  if (error || !data) throw new ApiError('internal_error', 'Could not save the job.');
  const { error: sErr } = await db.from('job_skills').insert(input.skills.map((skill) => ({ job_id: data.id, skill })));
  if (sErr) { await db.from('jobs').delete().eq('id', data.id); throw new ApiError('internal_error', 'Could not save the job skills.'); }
  await db.from('audit_logs').insert({ actor_id: p.id, action: 'job.create', target_type: 'job', target_id: data.id, metadata: { status: input.publish ? 'published' : 'draft' } });
  return getJob(data.id, p);
}

const TRANSITIONS: Record<string, string[]> = {
  draft: ['published', 'closed'], published: ['paused', 'closed'], paused: ['published', 'closed'], closed: []
};

export async function updateJob(p: Principal, id: string, patch: JobUpdate) {
  const db = adminClient();
  const { data: current } = await db.from('jobs').select('id,employer_id,status').eq('id', id).maybeSingle();
  if (!current || current.employer_id !== p.id) throw new ApiError('not_found', 'This job does not exist.');
  if (current.status === 'under_review' || current.status === 'removed')
    throw new ApiError('forbidden', 'This job is under moderation. Contact support.');

  const { status, skills, publish: _publish, ...fields } = patch;
  if (status && status !== current.status) {
    if (!(TRANSITIONS[current.status] ?? []).includes(status))
      throw new ApiError('conflict', `A ${current.status} job cannot become ${status}.`);
    if (status === 'published') await assertCanPublish(p.id);
  }
  if (fields.category_id) await assertCategory(fields.category_id);
  if (fields.deadline !== undefined) assertDeadline(fields.deadline);
  if (current.status === 'closed') throw new ApiError('conflict', 'A closed job cannot be edited.');

  const update: Record<string, unknown> = { ...fields };
  if (status) { update.status = status; if (status === 'published') update.published_at = new Date().toISOString(); }
  if (Object.keys(update).length) {
    const { error } = await db.from('jobs').update(update).eq('id', id);
    if (error) throw new ApiError('internal_error', 'Could not update the job.');
  }
  if (skills) {
    await db.from('job_skills').delete().eq('job_id', id);
    const { error } = await db.from('job_skills').insert(skills.map((skill) => ({ job_id: id, skill })));
    if (error) throw new ApiError('internal_error', 'Could not update the job skills.');
  }
  await db.from('audit_logs').insert({ actor_id: p.id, action: 'job.update', target_type: 'job', target_id: id, metadata: { status: status ?? null } });
  return getJob(id, p);
}

/** Matched feed: published jobs sharing at least one skill with the freelancer's profile. */
export async function listMatchedJobs(freelancerId: string, q: JobListQuery) {
  const { data } = await adminClient().from('freelancer_skills').select('skill').eq('user_id', freelancerId);
  const skills = (data ?? []).map((r) => r.skill);
  if (!skills.length) return { items: [], next_cursor: null, has_skills: false };
  const res = await listPublishedJobs({ ...q, skill: undefined }, { skills });
  return { ...res, has_skills: true };
}
