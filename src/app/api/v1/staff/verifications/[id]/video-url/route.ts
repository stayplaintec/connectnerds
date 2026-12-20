import { ok } from '@/lib/api/envelope';
import { ApiError } from '@/lib/api/errors';
import { route } from '@/lib/api/handler';
import { createViewUrl } from '@/lib/services/verification';
import { uuid } from '@/lib/validators/common';

export const dynamic = 'force-dynamic';
export const POST = route({ roles: ['staff', 'admin'] }, async ({ principal, params }) => {
  const id = uuid.safeParse(params.id); if (!id.success) throw new ApiError('not_found', 'Verification not found.');
  return ok(await createViewUrl(principal, id.data));
});
