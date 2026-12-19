import { z } from 'zod';
import { ok } from '@/lib/api/envelope';
import { parseQuery } from '@/lib/api/body';
import { route } from '@/lib/api/handler';
import { listFreelancers } from '@/lib/services/freelancers';

export const dynamic = 'force-dynamic';

const query = z.object({
  q: z.string().trim().max(100).optional(), country: z.string().length(2).toUpperCase().optional(),
  skill: z.string().trim().max(60).optional(), limit: z.coerce.number().int().min(1).max(50).default(20), cursor: z.string().max(200).optional()
});

export const GET = route('public', async ({ req }) => {
  const { items, next_cursor } = await listFreelancers(parseQuery(req, query));
  return ok(items, { next_cursor });
});
