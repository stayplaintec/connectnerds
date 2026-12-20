import { readTextLimited, MAX_JSON_BYTES } from '@/lib/api/body';
import { ApiError } from '@/lib/api/errors';
import { ok } from '@/lib/api/envelope';
import { route } from '@/lib/api/handler';
import { createCheckoutIdempotent } from '@/lib/services/payments';

export const dynamic = 'force-dynamic';
export const POST = route({ roles: ['employer', 'freelancer'] }, async ({ req, principal }) => {
  const body = await readTextLimited(req, MAX_JSON_BYTES).then((t) => (t ? JSON.parse(t) : {})).catch((e) => { if (e instanceof ApiError) throw e; return {}; });
  const { data, replayed } = await createCheckoutIdempotent(principal, 'bytes_purchase', typeof body?.rate_cached_at === 'string' ? body.rate_cached_at : undefined, req.headers.get('idempotency-key'));
  return ok(data, undefined, { status: replayed ? 200 : 201, headers: replayed ? { 'Idempotent-Replayed': 'true' } : undefined });
});
