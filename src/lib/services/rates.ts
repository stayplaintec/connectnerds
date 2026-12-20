import { ApiError } from '@/lib/api/errors';
import { adminClient } from '@/lib/supabase/admin';
import { MAX_RATE_JUMP, RATE_BOUNDS, RATE_FALLBACK_MS, RATE_TTL_MS } from '@/lib/payments/currency';

export interface Rate { currency: string; rate: string; cachedAt: string; expiresAt: string; isFallback: boolean }

const PROVIDER_URL = () => process.env.FX_PROVIDER_URL || 'https://open.er-api.com/v6/latest/USD';

async function lastRate(currency: string) {
  const { data } = await adminClient().from('exchange_rates').select('exchange_rate,cached_at,expires_at,provider')
    .eq('base_currency', 'USD').eq('target_currency', currency).order('cached_at', { ascending: false }).limit(1).maybeSingle();
  return data;
}

/** Validates a freshly fetched rate: positive, inside absolute bounds, and not a wild jump from the last valid rate. */
export function isSaneRate(currency: string, value: number, previous?: number): boolean {
  if (!Number.isFinite(value) || value <= 0) return false;
  const b = RATE_BOUNDS[currency]; if (!b || value < b[0] || value > b[1]) return false;
  if (previous && Math.abs(value - previous) / previous > MAX_RATE_JUMP) return false;
  return true;
}

async function fetchFresh(currency: string): Promise<{ rate: number; provider: string } | null> {
  try {
    const res = await fetch(PROVIDER_URL(), { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const j = await res.json() as { rates?: Record<string, number> };
    const v = j.rates?.[currency];
    return typeof v === 'number' ? { rate: v, provider: new URL(PROVIDER_URL()).hostname } : null;
  } catch { return null; }
}

/** Cached for 24h in Postgres. On provider failure, the last valid rate is used for up to 72h and flagged; beyond that, payments are blocked. */
export async function getRate(currency: string): Promise<Rate> {
  const cur = currency.toUpperCase();
  const now = new Date();
  if (cur === 'USD') return { currency: 'USD', rate: '1', cachedAt: now.toISOString(), expiresAt: new Date(now.getTime() + RATE_TTL_MS).toISOString(), isFallback: false };
  if (!RATE_BOUNDS[cur]) throw new ApiError('service_unavailable', `Payments in ${cur} are not available.`);

  const last = await lastRate(cur);
  if (last && new Date(last.expires_at) > now) {
    return { currency: cur, rate: String(last.exchange_rate), cachedAt: last.cached_at, expiresAt: last.expires_at, isFallback: false };
  }
  const fresh = await fetchFresh(cur);
  const previous = last ? Number(last.exchange_rate) : undefined;
  if (fresh && isSaneRate(cur, fresh.rate, previous)) {
    const expires = new Date(now.getTime() + RATE_TTL_MS).toISOString();
    const rate = fresh.rate.toFixed(8);
    const { data } = await adminClient().from('exchange_rates').insert({ base_currency: 'USD', target_currency: cur, exchange_rate: rate, provider: fresh.provider, cached_at: now.toISOString(), expires_at: expires }).select('cached_at').single();
    return { currency: cur, rate, cachedAt: data?.cached_at ?? now.toISOString(), expiresAt: expires, isFallback: false };
  }
  if (fresh) console.error('[rates] rejected implausible rate', cur, fresh.rate, 'previous', previous);
  if (last && now.getTime() - new Date(last.cached_at).getTime() <= RATE_FALLBACK_MS) {
    return { currency: cur, rate: String(last.exchange_rate), cachedAt: last.cached_at, expiresAt: last.expires_at, isFallback: true };
  }
  throw new ApiError('service_unavailable', `Payments in ${cur} are temporarily unavailable because the exchange rate could not be confirmed. Try again later.`);
}
