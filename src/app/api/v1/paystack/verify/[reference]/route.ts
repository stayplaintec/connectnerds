import { ok } from '@/lib/api/envelope';
import { ApiError } from '@/lib/api/errors';
import { route } from '@/lib/api/handler';
import { getPaymentStatus } from '@/lib/services/payments';
import { referenceParam } from '@/lib/validators/payments';

export const dynamic = 'force-dynamic';

/** Reports the status held in our database. Only the verified webhook (or reconciliation) can mark a payment as paid. */
export const GET = route('authenticated', async ({ principal, params }) => {
  const ref = referenceParam.safeParse(params.reference);
  if (!ref.success) throw new ApiError('not_found', 'Payment not found.');
  return ok(await getPaymentStatus(principal.id, ref.data));
});
