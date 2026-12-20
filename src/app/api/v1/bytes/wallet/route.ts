import { ok } from '@/lib/api/envelope';
import { route } from '@/lib/api/handler';
import { getWallet } from '@/lib/services/bytes';

export const dynamic = 'force-dynamic';
export const GET = route({ roles: ['employer', 'freelancer'] }, async ({ principal }) => ok(await getWallet(principal.id)));
