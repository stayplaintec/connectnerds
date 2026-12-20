import { ApiError } from './errors';
import { adminClient } from '@/lib/supabase/admin';

/**
 * Small DB-backed limiter for money and media endpoints (table from Phase 1). Broader limits and lockout arrive in Phase 8.
 * Slightly racy under parallel bursts (count then insert), which is acceptable for abuse control, not for money correctness.
 */
export async function rateLimit(bucket: string, subject: string, max: number, windowSeconds: number) {
  const db = adminClient();
  const since = new Date(Date.now() - windowSeconds * 1000).toISOString();
  const { count } = await db.from('rate_limit_events').select('id', { count: 'exact', head: true }).eq('bucket', bucket).eq('subject', subject).gte('created_at', since);
  if ((count ?? 0) >= max) throw new ApiError('rate_limited', 'Too many attempts. Wait a few minutes and try again.');
  await db.from('rate_limit_events').insert({ bucket, subject });
}
