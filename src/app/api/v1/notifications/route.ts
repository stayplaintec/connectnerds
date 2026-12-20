import { ok } from '@/lib/api/envelope';
import { route } from '@/lib/api/handler';
import { listNotifications } from '@/lib/services/notifications';

export const dynamic = 'force-dynamic';
export const GET = route('authenticated', async ({ principal }) => ok(await listNotifications(principal.id)));
