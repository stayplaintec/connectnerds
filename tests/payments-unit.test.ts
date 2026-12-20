import { describe, expect, it } from 'vitest';
import { PaystackProvider, isSafeCheckoutUrl, paystackSignature } from '@/lib/payments/paystack';
import { chargeCurrencyFor, usdCentsToMinor } from '@/lib/payments/currency';
import { isSaneRate } from '@/lib/services/rates';
import { aalFromToken } from '@/lib/api/auth';
import { assertReviewer } from '@/lib/services/verification';

const SECRET = 'sk_test_unit_secret';
const p = new PaystackProvider(SECRET);
const body = JSON.stringify({ event: 'charge.success', data: { id: 4099260516, reference: 'cn_act_' + 'a'.repeat(32), amount: 1000, currency: 'USD' } });

describe('Paystack webhook signature (HMAC SHA-512 over the raw body)', () => {
  it('accepts the correct signature', () => expect(p.verifyWebhookSignature(body, paystackSignature(body, SECRET))).toBe(true));
  it('rejects wrong secret, tampered body, missing, empty and malformed signatures', () => {
    expect(p.verifyWebhookSignature(body, paystackSignature(body, 'other-secret'))).toBe(false);
    expect(p.verifyWebhookSignature(body.replace('1000', '1'), paystackSignature(body, SECRET))).toBe(false);
    expect(p.verifyWebhookSignature(body, null)).toBe(false);
    expect(p.verifyWebhookSignature(body, '')).toBe(false);
    expect(p.verifyWebhookSignature(body, 'zzzz')).toBe(false);
    expect(p.verifyWebhookSignature(body, paystackSignature(body, SECRET).slice(0, 60))).toBe(false);
  });
  it('signature depends on exact bytes: re-serialised JSON no longer matches', () => {
    const sig = paystackSignature(body, SECRET);
    expect(p.verifyWebhookSignature(JSON.stringify(JSON.parse(body), null, 2), sig)).toBe(false);
  });
  it('parses an event id that is stable across retries', () => {
    expect(p.parseWebhook(body)).toEqual({ eventId: 'charge.success:4099260516', type: 'charge.success', reference: 'cn_act_' + 'a'.repeat(32) });
    expect(() => p.parseWebhook('{"nope":1}')).toThrow();
  });
});

describe('currency maths (exact, integer, no floats)', () => {
  it('converts USD cents to minor units with correct rounding', () => {
    expect(usdCentsToMinor(1000, '1')).toBe(1000);
    expect(usdCentsToMinor(1000, '15.5')).toBe(15500);            // $10 at 15.5 => 155.00 => 15500 pesewas
    expect(usdCentsToMinor(1000, '1550.25')).toBe(1550250);       // NGN
    expect(usdCentsToMinor(1, '15.5')).toBe(16);                  // 0.155 => rounds half up
    expect(usdCentsToMinor(999, '12.12345678')).toBe(12111);      // 9.99 * 12.12345678 = 121.1133 => 12111 minor units
  });
  it('matches an independent integer calculation (minor = round(cents * rate))', () => {
    for (const [c, r] of [[1000, '14.87654321'], [12345, '1520.5'], [5, '3.00000001'], [10_000_000, '5999.99999999']] as const) {
      const [w, f = ''] = r.split('.'); const scaled = BigInt(w + f.padEnd(8, '0'));
      const expected = (BigInt(c) * scaled + 50_000_000n) / 100_000_000n;
      expect(usdCentsToMinor(c, r)).toBe(Number(expected));
    }
  });
  it('rejects invalid input', () => {
    expect(() => usdCentsToMinor(0, '1')).toThrow(); expect(() => usdCentsToMinor(10.5, '1')).toThrow();
    expect(() => usdCentsToMinor(100, '-1')).toThrow(); expect(() => usdCentsToMinor(100, 'abc')).toThrow(); expect(() => usdCentsToMinor(100, '1e5')).toThrow();
  });
  it('supports zero-decimal currencies through the exponent', () => expect(usdCentsToMinor(1000, '3700', 0)).toBe(37000));
});

describe('charge currency selection', () => {
  it('uses the local currency only when enabled, else USD, else nothing', () => {
    expect(chargeCurrencyFor('GH', ['USD'])).toBe('USD');
    expect(chargeCurrencyFor('GH', ['USD', 'GHS'])).toBe('GHS');
    expect(chargeCurrencyFor('GH', ['GHS'])).toBe('GHS');
    expect(chargeCurrencyFor('NG', ['GHS'])).toBeNull();
    expect(chargeCurrencyFor('US', ['GHS', 'USD'])).toBe('USD');
    expect(chargeCurrencyFor(null, ['USD'])).toBe('USD');
  });
});

describe('exchange-rate sanity (never trust a wild rate)', () => {
  it('accepts plausible rates, rejects zero/NaN/out-of-bounds/large jumps', () => {
    expect(isSaneRate('GHS', 12)).toBe(true);
    for (const bad of [0, -1, NaN, Infinity, 1, 500]) expect(isSaneRate('GHS', bad)).toBe(false);
    expect(isSaneRate('GHS', 15, 12)).toBe(true);
    expect(isSaneRate('GHS', 20, 12)).toBe(false);      // +66%
    expect(isSaneRate('XXX', 12)).toBe(false);
  });
});

describe('reviewer guard', () => {
  const base = { id: 'u', email: null, roles: ['staff' as const], staffPermissions: ['review_verification' as const] };
  it('requires permission AND a second factor', () => {
    expect(() => assertReviewer({ ...base, aal: 'aal2' }, 'review_verification')).not.toThrow();
    expect(() => assertReviewer({ ...base, aal: 'aal1' }, 'review_verification')).toThrow(/Two-factor/);
    expect(() => assertReviewer({ ...base, aal: undefined }, 'review_verification')).toThrow(/Two-factor/);
    expect(() => assertReviewer({ ...base, aal: 'aal2' }, 'suspend_users')).toThrow(/permission/);
    expect(() => assertReviewer({ ...base, roles: ['freelancer' as never], aal: 'aal2' }, 'review_verification')).toThrow(/permission/);
  });
  it('admins have every permission but still need a second factor', () => {
    const admin = { id: 'a', email: null, roles: ['admin' as const], staffPermissions: [] };
    expect(() => assertReviewer({ ...admin, aal: 'aal2' }, 'suspend_users')).not.toThrow();
    expect(() => assertReviewer({ ...admin, aal: 'aal1' }, 'suspend_users')).toThrow(/Two-factor/);
  });
  it('reads aal from the token payload and defaults to aal1', () => {
    const t = (o: object) => `h.${Buffer.from(JSON.stringify(o)).toString('base64url')}.s`;
    expect(aalFromToken(t({ aal: 'aal2' }))).toBe('aal2'); expect(aalFromToken(t({}))).toBe('aal1'); expect(aalFromToken('garbage')).toBe('aal1');
  });
});

describe('checkout redirect safety', () => {
  it('accepts only https paystack.com links against the real API', () => {
    expect(isSafeCheckoutUrl('https://checkout.paystack.com/abc123', false)).toBe(true);
    for (const bad of ['http://checkout.paystack.com/abc', 'https://paystack.com.evil.example/abc', 'https://evilpaystack.com/x', 'javascript:alert(1)', 'https://user:pw@checkout.paystack.com/x', 'not a url', '//checkout.paystack.com/x'])
      expect(isSafeCheckoutUrl(bad, false), bad).toBe(false);
  });
  it('still requires https when a custom provider URL is configured (staging/test)', () => {
    expect(isSafeCheckoutUrl('https://checkout.paystack.test/ref', true)).toBe(true);
    expect(isSafeCheckoutUrl('http://localhost/x', true)).toBe(false);
  });
});
