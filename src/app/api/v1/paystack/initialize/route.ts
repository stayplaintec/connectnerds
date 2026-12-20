import { ok } from '@/lib/api/envelope';
import { readJson } from '@/lib/api/body';
import { route } from '@/lib/api/handler';
import { createCheckout } from '@/lib/services/payments';
import { initializeInput } from '@/lib/validators/payments';

export const dynamic = 'force-dynamic';
export const POST = route({ roles: ['employer', 'freelancer'] }, async ({ req, principal }) => {
  const input = await readJson(req, initializeInput);
  return ok(await createCheckout(principal, input.purpose, input.rate_cached_at), undefined, { status: 201 });
});
