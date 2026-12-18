import { ok } from '@/lib/api/envelope';

export const dynamic = 'force-dynamic';
export const GET = async () => ok({ status: 'ok' as const, time: new Date().toISOString() });
