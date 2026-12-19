import { ok } from '@/lib/api/envelope';
import { parseQuery, readJson } from '@/lib/api/body';
import { route } from '@/lib/api/handler';
import { createJob, listPublishedJobs } from '@/lib/services/jobs';
import { jobInput, jobListQuery } from '@/lib/validators/job';

export const dynamic = 'force-dynamic';

export const GET = route('public', async ({ req }) => {
  const { items, next_cursor } = await listPublishedJobs(parseQuery(req, jobListQuery));
  return ok(items, { next_cursor });
});

export const POST = route({ roles: ['employer'] }, async ({ req, principal }) =>
  ok(await createJob(principal, await readJson(req, jobInput)), undefined, { status: 201 }));
