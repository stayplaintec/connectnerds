import { ok } from '@/lib/api/envelope';
import { route } from '@/lib/api/handler';
import { adminClient } from '@/lib/supabase/admin';
import { getRate } from '@/lib/services/rates';

export const dynamic = 'force-dynamic';

/** Rates for the currencies enabled for payment. Never invented: a currency whose rate cannot be confirmed is reported unavailable. */
export const GET = route('public', async () => {
  const { data } = await adminClient().from('cms_settings').select('value').eq('key', 'payment_currencies').maybeSingle();
  const enabled = ((data?.value as { charge_currencies?: string[] } | null)?.charge_currencies ?? ['USD']).filter((c) => c !== 'USD');
  const rates = await Promise.all(enabled.map(async (currency) => {
    try { const r = await getRate(currency); return { currency, available: true, rate: r.rate, cached_at: r.cachedAt, expires_at: r.expiresAt, is_fallback: r.isFallback }; }
    catch { return { currency, available: false, rate: null, cached_at: null, expires_at: null, is_fallback: false }; }
  }));
  return ok({ base: 'USD', rates });
});
