import { ok } from '@/lib/api/envelope';
import { readJson } from '@/lib/api/body';
import { route } from '@/lib/api/handler';
import { submitVideo } from '@/lib/services/verification';
import { submitInput } from '@/lib/validators/payments';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export const POST = route({ roles: ['employer', 'freelancer'] }, async ({ req, principal }) =>
  ok(await submitVideo(principal, await readJson(req, submitInput)), undefined, { status: 201 }));
