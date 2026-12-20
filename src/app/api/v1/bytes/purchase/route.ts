import { ok } from '@/lib/api/envelope';
import { route } from '@/lib/api/handler';
import { createCheckout } from '@/lib/services/payments';

export const dynamic = 'force-dynamic';
export const POST = route({ roles: ['employer', 'freelancer'] }, async ({ req, principal }) => {
  const body = await req.json().catch(() => ({}));
  return ok(await createCheckout(principal, 'bytes_purchase', typeof body?.rate_cached_at === 'string' ? body.rate_cached_at : undefined), undefined, { status: 201 });
});
