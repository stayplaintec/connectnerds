import { ok } from '@/lib/api/envelope';
import { readJson } from '@/lib/api/body';
import { route } from '@/lib/api/handler';
import { createUploadUrl } from '@/lib/services/verification';
import { uploadUrlInput } from '@/lib/validators/payments';

export const dynamic = 'force-dynamic';
export const POST = route({ roles: ['employer', 'freelancer'] }, async ({ req, principal }) =>
  ok(await createUploadUrl(principal, await readJson(req, uploadUrlInput)), undefined, { status: 201 }));
