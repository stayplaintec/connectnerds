import { ok } from '@/lib/api/envelope';
import { ApiError } from '@/lib/api/errors';
import { route } from '@/lib/api/handler';
import { getFreelancer } from '@/lib/services/freelancers';
import { uuid } from '@/lib/validators/common';

export const dynamic = 'force-dynamic';

export const GET = route('public', async ({ params }) => {
  const id = uuid.safeParse(params.id);
  if (!id.success) throw new ApiError('not_found', 'This profile does not exist.');
  return ok(await getFreelancer(id.data));
});
