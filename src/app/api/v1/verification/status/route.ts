import { ok } from '@/lib/api/envelope';
import { route } from '@/lib/api/handler';
import { getVerificationStatus } from '@/lib/services/verification';

export const dynamic = 'force-dynamic';
export const GET = route({ roles: ['employer', 'freelancer'] }, async ({ principal }) => ok(await getVerificationStatus(principal.id)));
