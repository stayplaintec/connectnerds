import { ok } from '@/lib/api/envelope';
import { readJson } from '@/lib/api/body';
import { ApiError } from '@/lib/api/errors';
import { route } from '@/lib/api/handler';
import { decide } from '@/lib/services/verification';
import { uuid } from '@/lib/validators/common';
import { decisionInput } from '@/lib/validators/payments';

export const dynamic = 'force-dynamic';
export const POST = route({ roles: ['staff', 'admin'] }, async ({ req, principal, params }) => {
  const id = uuid.safeParse(params.id); if (!id.success) throw new ApiError('not_found', 'Verification not found.');
  const input = await readJson(req, decisionInput);
  return ok(await decide(principal, id.data, input.decision, input.note));
});
