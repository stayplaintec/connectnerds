import { ok } from '@/lib/api/envelope';
import { parseQuery } from '@/lib/api/body';
import { route } from '@/lib/api/handler';
import { listTransactions } from '@/lib/services/bytes';
import { txQuery } from '@/lib/validators/payments';

export const dynamic = 'force-dynamic';
export const GET = route({ roles: ['employer', 'freelancer'] }, async ({ req, principal }) => {
  const q = parseQuery(req, txQuery);
  const { items, next_cursor } = await listTransactions(principal.id, q.limit, q.cursor);
  return ok(items, { next_cursor });
});
