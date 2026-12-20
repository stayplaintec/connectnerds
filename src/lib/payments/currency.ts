/** Currency helpers. USD is the source of truth (Rule 1); local amounts are integer minor units computed without floats. */
export const COUNTRY_CURRENCY: Record<string, string> = { GH: 'GHS', NG: 'NGN', KE: 'KES', ZA: 'ZAR', UG: 'UGX', RW: 'RWF' };
export const LOCAL_CURRENCIES = ['GHS', 'NGN', 'KES', 'ZAR', 'UGX', 'RWF'] as const;

/** Absolute sanity bounds (local units per 1 USD). A fetched rate outside these is rejected, never invented. */
export const RATE_BOUNDS: Record<string, [number, number]> = {
  GHS: [3, 80], NGN: [300, 6000], KES: [80, 300], ZAR: [10, 40], UGX: [2000, 6500], RWF: [800, 2500]
};
export const MAX_RATE_JUMP = 0.3;           // reject a new rate that differs >30% from the last valid one
export const RATE_TTL_MS = 24 * 3600_000;   // C10: expires_at = cached_at + 24h
export const RATE_FALLBACK_MS = 72 * 3600_000;

/** Which currency a user pays in: their country's currency if it is enabled, otherwise USD if enabled, otherwise null. */
export function chargeCurrencyFor(country: string | null | undefined, enabled: string[]): string | null {
  const local = country ? COUNTRY_CURRENCY[country.toUpperCase()] : undefined;
  if (local && enabled.includes(local)) return local;
  return enabled.includes('USD') ? 'USD' : null;
}

/** minor = round(usdCents * rate) using exact decimal arithmetic. `rate` is local units per 1 USD as a decimal string. */
export function usdCentsToMinor(usdCents: number, rate: string, exponent = 2): number {
  if (!Number.isSafeInteger(usdCents) || usdCents <= 0) throw new RangeError('usdCents must be a positive integer');
  const m = /^(\d+)(?:\.(\d{1,8}))?$/.exec(rate);
  if (!m) throw new RangeError(`Invalid rate: ${rate}`);
  const scaled = BigInt(m[1]! + (m[2] ?? '').padEnd(8, '0'));          // rate * 1e8
  // usdCents is cents (1e-2 USD); local major = (usdCents/100) * rate; minor = major * 10^exponent
  const num = BigInt(usdCents) * scaled * 10n ** BigInt(exponent);
  const den = 100n * 10n ** 8n;
  return Number((num + den / 2n) / den);
}
