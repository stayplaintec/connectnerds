import { ok } from '@/lib/api/envelope';
import { readJson } from '@/lib/api/body';
import { route } from '@/lib/api/handler';
import { createCheckoutIdempotent } from '@/lib/services/payments';
import { initializeInput } from '@/lib/validators/payments';

export const dynamic = 'force-dynamic';
export const POST = route({ roles: ['employer', 'freelancer'] }, async ({ req, principal }) => {
  const input = await readJson(req, initializeInput);
  const { data, replayed } = await createCheckoutIdempotent(principal, input.purpose, input.rate_cached_at, req.headers.get('idempotency-key'));
  return ok(data, undefined, { status: replayed ? 200 : 201, headers: replayed ? { 'Idempotent-Replayed': 'true' } : undefined });
});
