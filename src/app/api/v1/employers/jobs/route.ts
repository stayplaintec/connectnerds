import { ok } from '@/lib/api/envelope';
import { route } from '@/lib/api/handler';
import { listEmployerJobs } from '@/lib/services/jobs';

export const dynamic = 'force-dynamic';
export const GET = route({ roles: ['employer'] }, async ({ principal }) => ok(await listEmployerJobs(principal.id)));
