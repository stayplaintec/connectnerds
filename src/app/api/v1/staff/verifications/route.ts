import { ok } from '@/lib/api/envelope';
import { parseQuery } from '@/lib/api/body';
import { route } from '@/lib/api/handler';
import { listQueue } from '@/lib/services/verification';
import { queueQuery } from '@/lib/validators/payments';

export const dynamic = 'force-dynamic';
export const GET = route({ roles: ['staff', 'admin'] }, async ({ req, principal }) => {
  const { items, next_cursor } = await listQueue(principal, parseQuery(req, queueQuery));
  return ok(items, { next_cursor });
});
