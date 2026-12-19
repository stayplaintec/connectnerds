import { ApiError } from '@/lib/api/errors';
import { decodeCursor, encodeCursor } from '@/lib/api/pagination';
import { adminClient, avatarUrl } from '@/lib/supabase/admin';

export interface FreelancerQuery { q?: string; country?: string; skill?: string; limit: number; cursor?: string }

const SELECT =
  'user_id,title,bio,timezone,experience_level,is_available,' +
  'profile:profiles!inner(full_name,country_code,avatar_path,verification_status,account_status),skills:freelancer_skills(skill)';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Public shape. Never includes email, verification files, balances or internal status fields. */
function shapeBase(row: any) {
  return {
    id: row.user_id as string,
    full_name: row.profile.full_name as string | null,
    country_code: row.profile.country_code as string | null,
    avatar_url: avatarUrl(row.profile.avatar_path),
    title: row.title as string | null,
    timezone: row.timezone as string | null,
    experience_level: row.experience_level as string | null,
    is_available: row.is_available as boolean,
    verified: true as const,
    skills: ((row.skills ?? []) as { skill: string }[]).map((s) => s.skill).sort()
  };
}
function shape(row: any) { return { ...shapeBase(row), bio_excerpt: String(row.bio ?? '').slice(0, 200) }; }
function shapeFull(row: any) { return { ...shapeBase(row), bio: row.bio as string | null }; }

const clean = (s: string) => s.replace(/[,()%*\\:'"&|!<>]/g, ' ').replace(/\s+/g, ' ').trim();

export async function listFreelancers(q: FreelancerQuery) {
  const db = adminClient();
  const offset = q.cursor ? Number(decodeCursor(q.cursor).o) : 0;
  if (!Number.isInteger(offset) || offset < 0 || offset > 100_000) throw new ApiError('validation_error', 'Invalid cursor.');

  let query = db.from('freelancer_profiles').select(SELECT)
    .eq('profile.verification_status', 'approved').eq('profile.account_status', 'active');
  if (q.country) query = query.eq('profile.country_code', q.country);
  if (q.skill) {
    const { data } = await db.from('freelancer_skills').select('user_id').ilike('skill', clean(q.skill));
    const ids = (data ?? []).map((r) => r.user_id);
    if (!ids.length) return { items: [], next_cursor: null };
    query = query.in('user_id', ids);
  }
  if (q.q && clean(q.q)) { const t = clean(q.q); query = query.or(`title.ilike.%${t}%,bio.ilike.%${t}%`); }
  const { data, error } = await query.order('created_at', { ascending: false }).order('user_id').range(offset, offset + q.limit);
  if (error) throw new ApiError('internal_error', 'Could not load freelancers.');
  const rows = (data ?? []) as any[];
  return { items: rows.slice(0, q.limit).map((r) => shape(r)), next_cursor: rows.length > q.limit ? encodeCursor({ o: offset + q.limit }) : null };
}

export async function getFreelancer(id: string) {
  const { data, error } = await adminClient().from('freelancer_profiles').select(SELECT).eq('user_id', id)
    .eq('profile.verification_status', 'approved').eq('profile.account_status', 'active').maybeSingle();
  if (error) throw new ApiError('internal_error', 'Could not load the profile.');
  if (!data) throw new ApiError('not_found', 'This profile does not exist.');
  return shapeFull(data);
}
