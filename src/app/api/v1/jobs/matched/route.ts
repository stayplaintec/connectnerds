import { ok } from '@/lib/api/envelope';
import { parseQuery } from '@/lib/api/body';
import { route } from '@/lib/api/handler';
import { listMatchedJobs } from '@/lib/services/jobs';
import { jobListQuery } from '@/lib/validators/job';

export const dynamic = 'force-dynamic';

export const GET = route({ roles: ['freelancer'] }, async ({ req, principal }) => {
  const { items, next_cursor, has_skills } = await listMatchedJobs(principal.id, parseQuery(req, jobListQuery));
  return ok(items, { next_cursor, has_skills });
});
