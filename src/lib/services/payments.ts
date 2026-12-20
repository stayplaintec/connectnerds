import { createHash, randomUUID } from 'node:crypto';
import { ApiError } from '@/lib/api/errors';
import { rateLimit } from '@/lib/api/rate-limit';
import type { Principal } from '@/lib/api/permissions';
import { chargeCurrencyFor, usdCentsToMinor } from '@/lib/payments/currency';
import { getPaymentProvider } from '@/lib/payments/paystack';
import type { PaymentProvider, VerifiedTransaction } from '@/lib/payments/provider';
import { serverEnv } from '@/lib/env';
import { adminClient } from '@/lib/supabase/admin';
import { getRate } from './rates';
import { getPublicSettings } from './settings';

export type Purpose = 'activation' | 'bytes_purchase';

export interface Quote {
  purpose: Purpose; usd_cents: number; currency: string; amount_minor: number; exponent: number;
  fx_rate: string; fx_rate_cached_at: string; fx_is_fallback: boolean; bytes_quantity: number | null; channels: string[];
}

async function paymentConfig() {
  const { data } = await adminClient().from('cms_settings').select('value').eq('key', 'payment_currencies').maybeSingle();
  const v = (data?.value ?? {}) as { charge_currencies?: string[]; channels?: Record<string, string[]>; minor_exponent?: Record<string, number> };
  return { enabled: (v.charge_currencies?.length ? v.charge_currencies : ['USD']).map((c) => c.toUpperCase()), channels: v.channels ?? {}, exponents: v.minor_exponent ?? {} };
}

export async function quote(p: Principal, purpose: Purpose): Promise<Quote> {
  const db = adminClient();
  const { data: profile } = await db.from('profiles').select('country_code,account_status,verification_status,activation_paid_at').eq('id', p.id).maybeSingle();
  if (!profile) throw new ApiError('not_found', 'No profile found for this account.');
  if (profile.account_status !== 'active') throw new ApiError('forbidden', 'This account cannot make payments.');
  const s = await getPublicSettings();

  let usd: number, qty: number | null = null;
  if (purpose === 'activation') {
    if (profile.activation_paid_at) throw new ApiError('conflict', 'Your account is already activated.');
    usd = s.activationFeeUsdCents;
  } else {
    if (profile.verification_status !== 'approved') throw new ApiError('verification_required', 'Verify your account before buying Bytes.');
    usd = s.bytesPackPriceUsdCents; qty = s.bytesPackBytes;
  }
  const cfg = await paymentConfig();
  const currency = chargeCurrencyFor(profile.country_code, cfg.enabled);
  if (!currency) throw new ApiError('service_unavailable', 'Payments for your country are not available yet.');
  const exponent = cfg.exponents[currency] ?? (['UGX', 'RWF'].includes(currency) ? NaN : 2);
  if (Number.isNaN(exponent)) throw new ApiError('service_unavailable', `Payments in ${currency} are not configured yet.`);
  const rate = await getRate(currency);
  return {
    purpose, usd_cents: usd, currency, amount_minor: usdCentsToMinor(usd, rate.rate, exponent), exponent,
    fx_rate: rate.rate, fx_rate_cached_at: rate.cachedAt, fx_is_fallback: rate.isFallback, bytes_quantity: qty, channels: cfg.channels[currency] ?? []
  };
}

export async function createCheckout(p: Principal, purpose: Purpose, expectedRateCachedAt?: string, provider: PaymentProvider = getPaymentProvider()) {
  await rateLimit('checkout', p.id, 10, 3600);
  if (!p.email) throw new ApiError('validation_error', 'Your account has no email address.');
  const q = await quote(p, purpose);
  // The customer must pay the amount they were shown. If the rate moved since the quote, show the new amount first.
  // USD has no exchange rate to go stale (its timestamp is simply 'now'), so only foreign currencies are compared.
  if (q.currency !== 'USD' && expectedRateCachedAt && new Date(expectedRateCachedAt).getTime() !== new Date(q.fx_rate_cached_at).getTime()) {
    throw new ApiError('conflict', 'The exchange rate was updated. Please review the new amount.', q);
  }
  const db = adminClient();
  const reference = `cn_${purpose === 'activation' ? 'act' : 'byt'}_${randomUUID().replace(/-/g, '')}`;
  const { data: row, error } = await db.from('payments').insert({
    user_id: p.id, purpose, provider: provider.name, reference, usd_cents: q.usd_cents, charge_currency: q.currency,
    charge_amount_minor: q.amount_minor, fx_rate: q.fx_rate, fx_rate_cached_at: q.fx_rate_cached_at, fx_rate_is_fallback: q.fx_is_fallback, bytes_quantity: q.bytes_quantity
  }).select('id').single();
  if (error || !row) throw new ApiError('internal_error', 'Could not start the payment.');
  if (purpose === 'activation') await db.from('profiles').update({ verification_status: 'pending_payment' }).eq('id', p.id).eq('verification_status', 'unpaid');

  try {
    const init = await provider.initialize({
      email: p.email, amountMinor: q.amount_minor, currency: q.currency, reference,
      callbackUrl: `${serverEnv().NEXT_PUBLIC_APP_URL}/payments/return?reference=${reference}`,
      metadata: { purpose, user_id: p.id, usd_cents: q.usd_cents }, channels: q.channels
    });
    await db.from('payments').update({ authorization_url: init.authorizationUrl }).eq('id', row.id);
    await db.from('audit_logs').insert({ actor_id: p.id, action: 'payment.initiated', target_type: 'payment', target_id: row.id, metadata: { reference, purpose, currency: q.currency } });
    return { reference, authorization_url: init.authorizationUrl, access_code: init.accessCode, ...q };
  } catch (e) {
    await db.from('payments').update({ status: 'failed', flagged_reason: 'provider initialize failed' }).eq('id', row.id);
    throw e;
  }
}

/** Status shown to the user comes from OUR database, which only the verified webhook (or reconciliation) can move to 'succeeded'. */
export async function getPaymentStatus(userId: string, reference: string) {
  const { data } = await adminClient().from('payments').select('reference,purpose,status,usd_cents,charge_currency,charge_amount_minor,bytes_quantity,paid_at,created_at')
    .eq('reference', reference).eq('user_id', userId).maybeSingle();
  if (!data) throw new ApiError('not_found', 'Payment not found.');
  return { ...data, is_final: data.status !== 'initiated' };
}

type Outcome = { outcome: string; [k: string]: unknown };

async function completeFromProvider(reference: string, v: VerifiedTransaction): Promise<Outcome> {
  if (v.reference !== reference) return { outcome: 'reference_mismatch' };
  const { data, error } = await adminClient().rpc('complete_payment', {
    p_reference: reference, p_provider_tx_id: v.providerTxId, p_amount_minor: v.amountMinor, p_currency: v.currency, p_paid_at: v.paidAt ?? new Date().toISOString()
  });
  if (error) throw new ApiError('internal_error', `Could not complete payment: ${error.message}`);
  return data as Outcome;
}

/** Asks the provider what really happened and applies it. Used by the webhook and by operators/reconciliation jobs. */
export async function reconcilePayment(reference: string, provider: PaymentProvider = getPaymentProvider()): Promise<Outcome> {
  const db = adminClient();
  const { data: pay } = await db.from('payments').select('status').eq('reference', reference).maybeSingle();
  if (!pay) return { outcome: 'unknown_reference' };
  const v = await provider.verifyTransaction(reference);
  if (v.status === 'success') return completeFromProvider(reference, v);
  if (v.status === 'failed') await db.from('payments').update({ status: 'failed' }).eq('reference', reference).eq('status', 'initiated');
  return { outcome: `provider_${v.status}` };
}

/**
 * Webhook entry point. Order matters: signature on the RAW body first, then idempotency, then an independent API
 * confirmation of amount/currency/status. The webhook body itself is never trusted for money values.
 */
export async function handleWebhook(rawBody: string, signature: string | null, provider: PaymentProvider = getPaymentProvider()): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!provider.verifyWebhookSignature(rawBody, signature)) return { status: 401, body: { error: 'invalid_signature' } };
  let ev; try { ev = provider.parseWebhook(rawBody); } catch { return { status: 400, body: { error: 'invalid_payload' } }; }

  const db = adminClient();
  const { data: existing } = await db.from('payment_events').select('id,outcome').eq('provider', provider.name).eq('event_id', ev.eventId).maybeSingle();
  if (existing?.outcome) return { status: 200, body: { received: true, duplicate: true } };   // already fully processed: replays do nothing
  if (!existing) {
    const { error } = await db.from('payment_events').insert({ provider: provider.name, event_id: ev.eventId, event_type: ev.type, reference: ev.reference, payload: JSON.parse(rawBody), signature_valid: true });
    if (error && error.code !== '23505') throw new ApiError('internal_error', 'Could not record the event.');
  }
  const setOutcome = (outcome: string) => db.from('payment_events').update({ outcome }).eq('provider', provider.name).eq('event_id', ev.eventId);

  if (ev.type !== 'charge.success' || !ev.reference) { await setOutcome('ignored'); return { status: 200, body: { received: true } }; }
  const result = await reconcilePayment(ev.reference, provider);   // throws on provider/API errors: event stays unprocessed, so Paystack retries
  await setOutcome(result.outcome);
  return { status: 200, body: { received: true, outcome: result.outcome } };
}

export const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * Safe retries for checkout (C18: idempotency keys on financial endpoints). Same key + same request returns the SAME
 * checkout instead of creating a second payment; same key + different request is refused; two simultaneous requests
 * with one key cannot both proceed (the second gets a retry-later conflict).
 */
export async function createCheckoutIdempotent(p: Principal, purpose: Purpose, expectedRateCachedAt: string | undefined, key: string | null) {
  if (!key) return { replayed: false, data: await createCheckout(p, purpose, expectedRateCachedAt) };
  if (!IDEMPOTENCY_KEY.test(key)) throw new ApiError('validation_error', 'Idempotency-Key must be 8-64 letters, digits, dashes or underscores.');
  const db = adminClient();
  const scope = `checkout:${p.id}`;
  const hash = createHash('sha256').update(`${purpose}|${expectedRateCachedAt ?? ''}`).digest('hex');
  const { error } = await db.from('idempotency_keys').insert({ scope, key, request_hash: hash });
  if (error) {
    if (error.code !== '23505') throw new ApiError('internal_error', 'Could not start the payment.');
    const { data: prior } = await db.from('idempotency_keys').select('request_hash,response').eq('scope', scope).eq('key', key).maybeSingle();
    if (!prior || prior.request_hash !== hash) throw new ApiError('conflict', 'This Idempotency-Key was already used for a different request.');
    if (!prior.response) throw new ApiError('conflict', 'This request is still being processed. Retry in a few seconds.');
    return { replayed: true, data: prior.response as Awaited<ReturnType<typeof createCheckout>> };
  }
  try {
    const data = await createCheckout(p, purpose, expectedRateCachedAt);
    await db.from('idempotency_keys').update({ response: data }).eq('scope', scope).eq('key', key);
    return { replayed: false, data };
  } catch (e) {
    await db.from('idempotency_keys').delete().eq('scope', scope).eq('key', key);   // a failed attempt must not block a retry
    throw e;
  }
}
