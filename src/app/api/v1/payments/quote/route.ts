import { ok } from '@/lib/api/envelope';
import { parseQuery } from '@/lib/api/body';
import { route } from '@/lib/api/handler';
import { quote } from '@/lib/services/payments';
import { quoteQuery } from '@/lib/validators/payments';

export const dynamic = 'force-dynamic';
export const GET = route({ roles: ['employer', 'freelancer'] }, async ({ req, principal }) => ok(await quote(principal, parseQuery(req, quoteQuery).purpose)));
