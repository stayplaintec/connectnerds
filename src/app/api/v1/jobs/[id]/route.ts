import { ok } from '@/lib/api/envelope';
import { readJson } from '@/lib/api/body';
import { ApiError } from '@/lib/api/errors';
import { route } from '@/lib/api/handler';
import { getJob, updateJob } from '@/lib/services/jobs';
import { uuid } from '@/lib/validators/common';
import { jobUpdateInput } from '@/lib/validators/job';

export const dynamic = 'force-dynamic';

const id = (v?: string) => { const r = uuid.safeParse(v); if (!r.success) throw new ApiError('not_found', 'This job does not exist.'); return r.data; };

export const GET = route('optional', async ({ principal, params }) => ok(await getJob(id(params.id), principal)));
export const PATCH = route({ roles: ['employer'] }, async ({ req, principal, params }) =>
  ok(await updateJob(principal, id(params.id), await readJson(req, jobUpdateInput))));
