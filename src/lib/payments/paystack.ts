import { createHmac, timingSafeEqual } from 'node:crypto';
import { ApiError } from '@/lib/api/errors';
import type { InitializeInput, InitializeResult, PaymentProvider, VerifiedTransaction, WebhookEvent } from './provider';

export function paystackSignature(rawBody: string, secret: string): string {
  return createHmac('sha512', secret).update(rawBody).digest('hex');
}

export class PaystackProvider implements PaymentProvider {
  readonly name = 'paystack';
  constructor(private secret: string, private baseUrl = 'https://api.paystack.co') {}

  private async call<T>(path: string, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}${path}`, {
        ...init, cache: 'no-store', signal: AbortSignal.timeout(15_000),
        headers: { Authorization: `Bearer ${this.secret}`, 'Content-Type': 'application/json', ...(init?.headers ?? {}) }
      });
    } catch {
      throw new ApiError('service_unavailable', 'The payment service is not responding. Try again in a moment.');
    }
    const body = await res.json().catch(() => null);
    if (!res.ok || !body?.status) {
      console.error('[paystack] request failed', path, res.status, body?.message);
      throw new ApiError('service_unavailable', 'The payment service could not complete the request. Try again.');
    }
    return body.data as T;
  }

  async initialize(i: InitializeInput): Promise<InitializeResult> {
    const d = await this.call<{ authorization_url: string; access_code: string; reference: string }>('/transaction/initialize', {
      method: 'POST',
      body: JSON.stringify({ email: i.email, amount: i.amountMinor, currency: i.currency, reference: i.reference, callback_url: i.callbackUrl, metadata: i.metadata, ...(i.channels?.length ? { channels: i.channels } : {}) })
    });
    if (!isSafeCheckoutUrl(d.authorization_url)) { console.error('[paystack] unsafe authorization_url rejected'); throw new ApiError('service_unavailable', 'The payment service returned an invalid checkout link. Try again.'); }
    return { authorizationUrl: d.authorization_url, accessCode: d.access_code, reference: d.reference };
  }

  async verifyTransaction(reference: string): Promise<VerifiedTransaction> {
    const d = await this.call<{ status: string; reference: string; amount: number; currency: string; id: number; paid_at?: string | null }>(`/transaction/verify/${encodeURIComponent(reference)}`);
    const status = d.status === 'success' ? 'success' : d.status === 'failed' ? 'failed' : d.status === 'abandoned' ? 'abandoned' : 'pending';
    return { reference: d.reference, status, amountMinor: d.amount, currency: String(d.currency).toUpperCase(), providerTxId: String(d.id), paidAt: d.paid_at ?? null };
  }

  verifyWebhookSignature(rawBody: string, signature: string | null): boolean {
    if (!signature) return false;
    const expected = Buffer.from(paystackSignature(rawBody, this.secret), 'hex');
    let given: Buffer;
    try { given = Buffer.from(signature, 'hex'); } catch { return false; }
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  parseWebhook(rawBody: string): WebhookEvent {
    const j = JSON.parse(rawBody) as { event?: string; data?: { id?: number | string; reference?: string } };
    if (!j || typeof j.event !== 'string') throw new ApiError('validation_error', 'Unrecognised webhook payload.');
    const ref = j.data?.reference ?? null;
    return { eventId: `${j.event}:${j.data?.id ?? ref ?? 'unknown'}`, type: j.event, reference: ref };
  }
}

export function getPaymentProvider(): PaymentProvider {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) throw new ApiError('service_unavailable', 'Payments are not configured yet.');
  return new PaystackProvider(secret, process.env.PAYSTACK_BASE_URL || undefined);
}

/**
 * Customers are redirected to the URL the provider returns. Refuse anything that is not HTTPS, and (against the real
 * Paystack API) anything that is not on paystack.com, so a compromised response cannot send people to a phishing page.
 */
export function isSafeCheckoutUrl(url: string, usingCustomBaseUrl = !!process.env.PAYSTACK_BASE_URL): boolean {
  let u: URL; try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  return usingCustomBaseUrl || /(^|\.)paystack\.com$/.test(u.hostname);
}
