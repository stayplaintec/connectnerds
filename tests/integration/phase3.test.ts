/**
 * Phase 3 end-to-end: activation payments, webhooks, local currency, video verification, review, Bytes, concurrency.
 * Runs against the production build + real Postgres/PostgREST; Paystack, FX, GoTrue and Storage are stand-ins (docs/TESTING.md).
 */
import { createClient } from '@supabase/supabase-js';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, chargeEvent, cookieFor, fx, mkStaff, mkUser, page, paystack, resetDb, sign, sql, sqlAll, sqlAsync, stack, STACK, token, webhook } from './util';

const ON = process.env.IT_HTTP === '1';
const fixture = (n: string) => new Uint8Array(readFileSync(path.resolve(__dirname, '../fixtures/video', n)));
const stored = (p: string) => existsSync(`/tmp/pgrest/objects/verification-videos/${p}`);

interface U { id: string; tok: string; email: string }
let n = 0;
const user = (type: 'employer' | 'freelancer', country: string, name = `User ${++n}`): U => {
  const email = `u${Date.now()}${n}@x.com`; const id = mkUser(email, { account_type: type, full_name: name, country_code: country });
  return { id, email, tok: token(id, {}, email) };
};
const status = (u: U) => sql(`select verification_status from profiles where id='${u.id}'`);
const wallet = async (u: U) => (await api(u.tok, 'GET', '/bytes/wallet')).json.data;

async function checkout(u: U, purpose: 'activation' | 'bytes_purchase' = 'activation', rate_cached_at?: string) {
  const r = await api(u.tok, 'POST', '/paystack/initialize', { purpose, ...(rate_cached_at ? { rate_cached_at } : {}) });
  return r;
}
async function paid(reference: string) { await paystack.set(reference, { status: 'success' }); return webhook(chargeEvent(reference)); }
async function activate(u: U) {
  const c = await checkout(u); expect(c.status).toBe(201);
  const w = await paid(c.json.data.reference); expect(w.json.data.outcome).toBe('completed'); return c.json.data.reference as string;
}
const sb = () => createClient(STACK, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'anon', { auth: { persistSession: false } });
async function upload(u: U, bytes: Uint8Array, type = 'video/webm') {
  const t = await api(u.tok, 'POST', '/verification/upload-url', { content_type: type, size: bytes.length });
  if (t.status !== 201) return { t, path: '' };
  const { error } = await sb().storage.from(t.json.data.bucket).uploadToSignedUrl(t.json.data.path, t.json.data.token, bytes, { contentType: type });
  expect(error).toBeNull();
  return { t, path: t.json.data.path as string };
}
const submit = (u: U, p: string, consent = true) => api(u.tok, 'POST', '/verification/submit', { path: p, consent });
async function verified(u: U, reviewerTok: string, file = 'live-8s.webm') {
  if (sql(`select activation_paid_at is null from profiles where id='${u.id}'`) === 't') await activate(u);
  const { path: p } = await upload(u, fixture(file), file.endsWith('mp4') ? 'video/mp4' : 'video/webm');
  const s = await submit(u, p); expect(s.status).toBe(201);
  const vid = sql(`select id from user_verifications where user_id='${u.id}' and superseded_at is null order by created_at desc limit 1`);
  const d = await api(reviewerTok, 'POST', `/staff/verifications/${vid}/decision`, { decision: 'approve' }); expect(d.status).toBe(200); return vid;
}

describe.skipIf(!ON)('Phase 3', () => {
  let reviewer: string, R: string, R1: string, suspenderTok: string, nopermTok: string, adminTok: string;
  let free: U, emp: U, free2: U, emp2: U;
  let freeActRef: string, freeVid: string;

  beforeAll(async () => {
    resetDb(); await paystack.reset(); await fx.set({ fail: false, rates: { GHS: 15.5, NGN: 1500, UGX: 3700 } });
    reviewer = mkStaff('rev@x.com', ['review_verification']);
    R = token(reviewer, { aal: 'aal2' }); R1 = token(reviewer, { aal: 'aal1' });
    suspenderTok = token(mkStaff('sus@x.com', ['review_verification', 'suspend_users']), { aal: 'aal2' });
    nopermTok = token(mkStaff('np@x.com', ['view_users']), { aal: 'aal2' });
    adminTok = token(mkStaff('adm@x.com', [], 'admin'), { aal: 'aal2' });
    free = user('freelancer', 'GH', 'Ama Mensah'); emp = user('employer', 'US', 'Emma Stone'); free2 = user('freelancer', 'NG', 'Tunde Bello'); emp2 = user('employer', 'GB', 'Gary Oak');
  });

  describe('activation checkout and webhook', () => {
    it('blocks the video step until activation is paid', async () => {
      expect((await api(free.tok, 'POST', '/verification/upload-url', { content_type: 'video/webm', size: 1000 })).status).toBe(403);
      expect((await api(null, 'GET', '/payments/quote?purpose=activation')).status).toBe(401);
      expect((await api(R, 'GET', '/payments/quote?purpose=activation')).status).toBe(403);   // staff do not pay
    });
    it('quotes USD when only USD is enabled and starts a checkout', async () => {
      const q = await api(free.tok, 'GET', '/payments/quote?purpose=activation');
      expect(q.json.data).toMatchObject({ usd_cents: 1000, currency: 'USD', amount_minor: 1000, bytes_quantity: null });
      const c = await checkout(free); expect(c.status).toBe(201);
      freeActRef = c.json.data.reference;
      expect(freeActRef).toMatch(/^cn_act_[0-9a-f]{32}$/); expect(c.json.data.authorization_url).toContain('checkout.paystack.test');
      expect(await paystack.get(freeActRef)).toMatchObject({ amount: 1000, currency: 'USD', email: free.email });
      expect(status(free)).toBe('pending_payment');
      expect((await api(free.tok, 'GET', '/payments/quote?purpose=bytes_purchase')).status).toBe(403);   // not verified yet
    });
    it('the browser redirect alone never activates the account', async () => {
      await paystack.set(freeActRef, { status: 'success' });             // customer paid at Paystack...
      const s = await api(free.tok, 'GET', `/paystack/verify/${freeActRef}`);   // ...and lands back on our page, but no webhook yet
      expect(s.json.data).toMatchObject({ status: 'initiated', is_final: false });
      expect(status(free)).toBe('pending_payment');
      expect(sql(`select activation_paid_at is null from profiles where id='${free.id}'`)).toBe('t');
      expect((await api(emp.tok, 'GET', `/paystack/verify/${freeActRef}`)).status).toBe(404);   // other users cannot see it
      await paystack.set(freeActRef, { status: 'abandoned' });
    });
    it('rejects webhooks with missing, wrong or tampered signatures and changes nothing', async () => {
      const raw = chargeEvent(freeActRef);
      expect((await webhook(raw, null)).status).toBe(401);
      expect((await webhook(raw, sign(raw, 'wrong-secret'))).status).toBe(401);
      expect((await webhook(raw.replace('success', 'failed'), sign(raw))).status).toBe(401);
      expect((await webhook(raw, 'nonsense')).status).toBe(401);
      expect((await webhook('not json', sign('not json'))).status).toBe(400);
      expect(sql(`select count(*) from payment_events`)).toBe('0');
      expect(status(free)).toBe('pending_payment');
    });
    it('a correctly signed event is still not enough: the provider API must confirm payment', async () => {
      const w = await webhook(chargeEvent(freeActRef));      // Paystack API says "abandoned"
      expect(w.status).toBe(200); expect(w.json.data.outcome).toBe('provider_abandoned');
      expect(status(free)).toBe('pending_payment');
    });
    it('activates exactly once on a confirmed payment, books a balanced ledger and notifies', async () => {
      await paystack.set(freeActRef, { status: 'success' });
      const raw = chargeEvent(freeActRef, 777001);
      const w = await webhook(raw); expect(w.json.data.outcome).toBe('completed');
      expect(status(free)).toBe('awaiting_verification');
      expect(sql(`select status from payments where reference='${freeActRef}'`)).toBe('succeeded');
      expect(sqlAll(`select direction||':'||account_code||':'||amount_usd_cents from financial_transactions where idempotency_key='payment:${freeActRef}' order by id`)).toBe('debit:paystack_clearing:1000\ncredit:activation_revenue:1000');
      expect(sql(`select count(*) from notifications where user_id='${free.id}' and type='activation_paid'`)).toBe('1');
      expect((await api(free.tok, 'GET', `/paystack/verify/${freeActRef}`)).json.data).toMatchObject({ status: 'succeeded', is_final: true });
      freeActRef = freeActRef + ''; sql(`select 1`);
      // replay of the same event, and a different event for the same payment, change nothing
      expect((await webhook(raw)).json.data.duplicate).toBe(true);
      expect((await webhook(chargeEvent(freeActRef, 777002))).json.data.outcome).toBe('already_completed');
      expect(sql(`select count(*) from financial_transactions where idempotency_key='payment:${freeActRef}'`)).toBe('2');
      expect(sql(`select count(*) from notifications where user_id='${free.id}' and type='activation_paid'`)).toBe('1');
    });
    it('flags a payment whose amount differs from what we asked for', async () => {
      const c = await checkout(emp); const ref = c.json.data.reference;
      await paystack.set(ref, { status: 'success', amount: 500 });
      expect((await webhook(chargeEvent(ref))).json.data.outcome).toBe('flagged_mismatch');
      expect(sql(`select status from payments where reference='${ref}'`)).toBe('flagged');
      expect(status(emp)).toBe('pending_payment');
      expect(sql(`select count(*) from financial_transactions where idempotency_key='payment:${ref}'`)).toBe('0');
      await paystack.set(ref, { status: 'success', amount: 1000, currency: 'NGN' });   // wrong currency, right number
      const c2 = await checkout(emp); await paystack.set(c2.json.data.reference, { status: 'success', currency: 'GHS' });
      expect((await webhook(chargeEvent(c2.json.data.reference))).json.data.outcome).toBe('flagged_mismatch');
      expect(status(emp)).toBe('pending_payment');
    });
    it('survives a provider outage: the event stays unprocessed so a retry completes it', async () => {
      const c = await checkout(free2); const ref = c.json.data.reference; await paystack.set(ref, { status: 'success' });
      const raw = chargeEvent(ref, 888001);
      await paystack.fail(true);
      const down = await webhook(raw); expect(down.status).toBeGreaterThanOrEqual(500);
      expect(sql(`select outcome is null from payment_events where event_id='charge.success:888001'`)).toBe('t');
      expect(status(free2)).toBe('pending_payment');
      await paystack.fail(false);
      const retry = await webhook(raw); expect(retry.status).toBe(200); expect(retry.json.data.outcome).toBe('completed');
      expect(status(free2)).toBe('awaiting_verification');
    });
    it('ignores unknown references and other event types', async () => {
      expect((await webhook(chargeEvent('cn_act_' + 'f'.repeat(32)))).json.data.outcome).toBe('unknown_reference');
      const other = JSON.stringify({ event: 'transfer.success', data: { id: 5, reference: 'x' } });
      expect((await webhook(other)).json.data.received).toBe(true);
      expect(sql(`select outcome from payment_events where event_id='transfer.success:5'`)).toBe('ignored');
    });
    it('a second activation payment (old checkout page) is flagged for refund, not double-booked', async () => {
      const a = await checkout(emp2), b = await checkout(emp2);
      expect((await paid(a.json.data.reference)).json.data.outcome).toBe('completed');
      expect((await paid(b.json.data.reference)).json.data.outcome).toBe('flagged_duplicate_activation');
      expect(sql(`select count(*) from financial_transactions where idempotency_key='payment:${b.json.data.reference}'`)).toBe('0');
      expect((await checkout(emp2)).status).toBe(409);   // and a new checkout is refused
    });
    it('USD checkout accepts the timestamp from its own quote (regression: UI always sends it)', async () => {
      const u = user('employer', 'US'); const q = (await api(u.tok, 'GET', '/payments/quote?purpose=activation')).json.data;
      await new Promise((r) => setTimeout(r, 30));
      expect((await checkout(u, 'activation', q.fx_rate_cached_at)).status).toBe(201);
    });
    it('supports idempotency keys: retries and double clicks never create a second payment', async () => {
      const u = user('freelancer', 'GH'); const k = 'key-' + Math.random().toString(36).slice(2, 12);
      const post = (key: string | null, body: object = { purpose: 'activation' }) => api(u.tok, 'POST', '/paystack/initialize', body, undefined, key ? { 'idempotency-key': key } : {});
      const first = await post(k); expect(first.status).toBe(201);
      const again = await post(k); expect(again.status).toBe(200); expect(again.headers.get('idempotent-replayed')).toBe('true');
      expect(again.json.data.reference).toBe(first.json.data.reference);
      expect(sql(`select count(*) from payments where user_id='${u.id}'`)).toBe('1');
      expect((await post(k, { purpose: 'bytes_purchase' })).status).toBe(409);          // same key, different request
      expect((await post('bad key!')).status).toBe(422);
      const k2 = 'par-' + Math.random().toString(36).slice(2, 12);
      const [a, b] = await Promise.all([post(k2), post(k2)]);
      expect([a.status, b.status].filter((x) => x === 201)).toHaveLength(1);              // exactly one creates
      expect([a.status, b.status].every((x) => [200, 201, 409].includes(x))).toBe(true);
      expect(sql(`select count(*) from payments where user_id='${u.id}'`)).toBe('2');
      const k3 = 'fail-' + Math.random().toString(36).slice(2, 12);
      await paystack.fail(true); expect((await post(k3)).status).toBe(503); await paystack.fail(false);
      expect((await post(k3)).status).toBe(201);                                          // a failed attempt does not burn the key
    });
    it('reports the currencies that are really enabled', async () => {
      expect((await api(null, 'GET', '/app-config')).json.data.supported_currencies).toEqual(['USD']);
    });
    it('limits checkout attempts per user', async () => {
      const u = user('employer', 'US'); let last = 0;
      for (let i = 0; i < 11; i++) last = (await checkout(u)).status;
      expect(last).toBe(429);
    });
  });

  describe('local currency and exchange rates', () => {
    const setCurrencies = (list: string[], extra = '') => sql(`update cms_settings set value = '{"charge_currencies": ${JSON.stringify(list)}${extra}}'::jsonb where key='payment_currencies' returning key`);
    it('charges Ghanaians in cedis at the cached rate and shows the rate and its time', async () => {
      setCurrencies(['USD', 'GHS']);
      const r = await api(null, 'GET', '/rates'); expect(r.json.data.rates[0]).toMatchObject({ currency: 'GHS', available: true, is_fallback: false });
      expect(Number(r.json.data.rates[0].rate)).toBeCloseTo(15.5, 4);
      const gh = user('freelancer', 'GH'); const q = (await api(gh.tok, 'GET', '/payments/quote?purpose=activation')).json.data;
      expect(q).toMatchObject({ currency: 'GHS', amount_minor: 15500, usd_cents: 1000, exponent: 2, fx_is_fallback: false });
      expect(new Date(q.fx_rate_cached_at).getTime()).toBeGreaterThan(Date.now() - 60_000);
      expect((await checkout(gh, 'activation', '2020-01-01T00:00:00.000Z')).status).toBe(409);   // quote the user saw is stale
      const c = await checkout(gh, 'activation', q.fx_rate_cached_at); expect(c.status).toBe(201);
      expect(await paystack.get(c.json.data.reference)).toMatchObject({ currency: 'GHS', amount: 15500 });
      expect((await paid(c.json.data.reference)).json.data.outcome).toBe('completed');
      expect(sql(`select usd_cents||':'||charge_currency||':'||charge_amount_minor||':'||fx_rate from payments where reference='${c.json.data.reference}'`)).toBe('1000:GHS:15500:15.50000000');
      expect(sql(`select amount_usd_cents from financial_transactions where idempotency_key='payment:${c.json.data.reference}' and direction='credit'`)).toBe('1000');   // revenue stays in USD
      expect((await api(user('employer', 'US').tok, 'GET', '/payments/quote?purpose=activation')).json.data.currency).toBe('USD');
      expect((await api(user('freelancer', 'KE').tok, 'GET', '/payments/quote?purpose=activation')).json.data.currency).toBe('USD');   // KES not enabled
    });
    it('falls back to the last valid rate for up to 72 h, then blocks payment; never accepts a wild rate', async () => {
      setCurrencies(['USD', 'GHS']);
      sql(`update exchange_rates set expires_at = now() - interval '1 hour' where target_currency='GHS' returning id`);
      await fx.set({ fail: true });
      const a = user('freelancer', 'GH'); const q1 = (await api(a.tok, 'GET', '/payments/quote?purpose=activation')).json.data;
      expect(q1).toMatchObject({ currency: 'GHS', fx_is_fallback: true, amount_minor: 15500 });
      sql(`update exchange_rates set cached_at = now() - interval '80 hours', expires_at = now() - interval '56 hours' where target_currency='GHS' returning id`);
      const blocked = await api(a.tok, 'GET', '/payments/quote?purpose=activation'); expect(blocked.status).toBe(503);
      expect((await checkout(a)).status).toBe(503);
      expect(sql(`select count(*) from payments where user_id='${a.id}'`)).toBe('0');      // nothing was created
      await fx.set({ fail: false, rates: { GHS: 500 } });                                     // implausible
      sql(`update exchange_rates set cached_at = now() - interval '30 hours', expires_at = now() - interval '6 hours' where target_currency='GHS' returning id`);
      const q2 = (await api(a.tok, 'GET', '/payments/quote?purpose=activation')).json.data;
      expect(q2.fx_is_fallback).toBe(true); expect(q2.amount_minor).toBe(15500);              // wild rate rejected, last valid used
      await fx.set({ rates: { GHS: 16 } });
      const q3 = (await api(a.tok, 'GET', '/payments/quote?purpose=activation')).json.data;
      expect(q3).toMatchObject({ fx_is_fallback: false, amount_minor: 16000 });               // plausible refresh accepted
      expect(sql(`select count(*) from exchange_rates where target_currency='GHS' and exchange_rate = 500`)).toBe('0');
      await fx.set({ rates: { GHS: 15.5 } });
    });
    it('refuses currencies whose minor-unit handling is not configured', async () => {
      setCurrencies(['UGX']);
      const ug = user('freelancer', 'UG'); const r = await api(ug.tok, 'GET', '/payments/quote?purpose=activation');
      expect(r.status).toBe(503); expect(r.json.error.message).toMatch(/not configured/);
      setCurrencies(['GHS']);
      expect((await api(user('employer', 'US').tok, 'GET', '/payments/quote?purpose=activation')).status).toBe(503);   // no way to charge a US user
      setCurrencies(['USD']);
    });
  });

  describe('verification video', () => {
    it('validates upload requests', async () => {
      expect((await api(free.tok, 'POST', '/verification/upload-url', { content_type: 'text/html', size: 100 })).status).toBe(422);
      expect((await api(free.tok, 'POST', '/verification/upload-url', { content_type: 'video/webm', size: 26 * 1024 * 1024 })).status).toBe(422);
      expect((await api(null, 'POST', '/verification/upload-url', { content_type: 'video/webm', size: 10 })).status).toBe(401);
      expect((await api(free.tok, 'POST', '/verification/upload-url', { content_type: 'video/webm', size: 10, extra: 1 })).status).toBe(422);
    });
    it('rejects bad submissions on the SERVER and deletes the file', async () => {
      const long = await upload(free, fixture('live-30s.webm')); const r1 = await submit(free, long.path);
      expect(r1.status).toBe(422); expect(r1.json.error.message).toMatch(/20 seconds/); expect(stored(long.path)).toBe(false);
      const mp4long = await upload(free, fixture('frag-30s.mp4'), 'video/mp4'); expect((await submit(free, mp4long.path)).status).toBe(422); expect(stored(mp4long.path)).toBe(false);
      const short = await upload(free, fixture('live-2s.webm')); expect((await submit(free, short.path)).json.error.message).toMatch(/too short/);
      const fake = await upload(free, new TextEncoder().encode('<?php system($_GET["c"]); ?> pretend this is a webm'));
      const r2 = await submit(free, fake.path); expect(r2.status).toBe(422); expect(r2.json.error.message).toMatch(/WebM or MP4/); expect(stored(fake.path)).toBe(false);
      const ok = await upload(free, fixture('live-8s.webm'));
      expect((await submit(free, ok.path, false)).status).toBe(422);                                  // no consent
      expect((await submit(free, `${emp.id}/${ok.path.split('/')[1]}`)).status).toBe(422);            // someone else's folder
      expect((await submit(free, `${free.id}/../${emp.id}/x.webm`)).status).toBe(422);                // traversal
      expect((await submit(free, `${free.id}/${'0'.repeat(8)}-0000-4000-8000-000000000000.webm`)).status).toBe(422);   // never uploaded
      expect(sql(`select count(*) from user_verifications where user_id='${free.id}'`)).toBe('0');
      expect(status(free)).toBe('awaiting_verification');
    });
    it('users cannot write verification rows directly through the database API', async () => {
      const r = await fetch(`${STACK}/rest/v1/user_verifications`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${free.tok}` }, body: JSON.stringify({ user_id: free.id, video_path: 'x/y.webm', video_duration_ms: 5000, status: 'approved' }) });
      expect(r.status).toBeGreaterThanOrEqual(400);
      expect(sql(`select count(*) from user_verifications`)).toBe('0');
    });
    it('accepts a valid recording and moves the user to pending review', async () => {
      const ok = await upload(free, fixture('live-8s.webm')); const s = await submit(free, ok.path);
      expect(s.status).toBe(201); expect(s.json.data.duration_ms).toBeGreaterThan(7_700); expect(s.json.data.duration_ms).toBeLessThan(8_400);
      expect(status(free)).toBe('pending_verification');
      expect(sql(`select video_mime||':'||(video_size_bytes > 100000)||':'||(consent_given_at is not null) from user_verifications where user_id='${free.id}'`)).toBe('video/webm:true:true');
      expect(stored(ok.path)).toBe(true);
      expect((await api(free.tok, 'GET', '/verification/status')).json.data).toMatchObject({ status: 'pending_verification', activated: true, can_submit: false });
      expect((await api(free.tok, 'POST', '/verification/upload-url', { content_type: 'video/webm', size: 1000 })).status).toBe(409);
      freeVid = sql(`select id from user_verifications where user_id='${free.id}'`);
    });
  });

  describe('reviewing', () => {
    it('requires staff, the permission and a second factor', async () => {
      expect((await api(null, 'GET', '/staff/verifications')).status).toBe(401);
      expect((await api(free.tok, 'GET', '/staff/verifications')).status).toBe(403);
      expect((await api(nopermTok, 'GET', '/staff/verifications')).status).toBe(403);
      const noMfa = await api(R1, 'GET', '/staff/verifications'); expect(noMfa.status).toBe(403); expect(noMfa.json.error.code).toBe('mfa_required');
      expect((await api(R1, 'POST', `/staff/verifications/${freeVid}/video-url`)).json.error.code).toBe('mfa_required');
      expect((await api(R1, 'POST', `/staff/verifications/${freeVid}/decision`, { decision: 'approve' })).status).toBe(403);
      expect(status(free)).toBe('pending_verification');
    });
    it('lists the queue and shows details without exposing storage paths', async () => {
      const q = await api(R, 'GET', '/staff/verifications'); expect(q.status).toBe(200);
      expect(q.json.data.map((v: any) => v.id)).toContain(freeVid); expect(JSON.stringify(q.json)).not.toContain('video_path');
      const d = await api(R, 'GET', `/staff/verifications/${freeVid}`); expect(d.json.data.user).toMatchObject({ full_name: 'Ama Mensah', country_code: 'GH' });
      expect(JSON.stringify(d.json)).not.toContain(free.id + '/'); expect((await api(R, 'GET', '/staff/verifications/not-a-uuid')).status).toBe(404);
    });
    it('issues a short-lived video link and logs every view', async () => {
      const v = await api(R, 'POST', `/staff/verifications/${freeVid}/video-url`); expect(v.status).toBe(200); expect(v.json.data.expires_in_seconds).toBe(60);
      const res = await fetch(v.json.data.url); expect(res.status).toBe(200);
      expect(Buffer.from(await res.arrayBuffer()).equals(Buffer.from(fixture('live-8s.webm')))).toBe(true);
      expect((await fetch(v.json.data.url.replace(/token=[^&]+/, 'token=forged'))).status).toBe(400);
      expect(sql(`select count(*) from audit_logs where action='verification.video_view' and actor_id='${reviewer}' and target_id='${freeVid}'`)).toBe('1');
      expect((await api(free.tok, 'POST', `/staff/verifications/${freeVid}/video-url`)).status).toBe(403);
    });
    it('approval verifies the user and grants the 10 free Bytes once', async () => {
      expect((await api(R, 'POST', `/staff/verifications/${freeVid}/decision`, { decision: 'nonsense' })).status).toBe(422);
      expect((await api(R, 'POST', `/staff/verifications/${freeVid}/decision`, { decision: 'approve', note: 'Clear, matches profile' })).status).toBe(200);
      expect(status(free)).toBe('approved');
      expect(await wallet(free)).toMatchObject({ balance: 10, free_received: 10, purchased: 0, used: 0 });
      expect((await api(R, 'POST', `/staff/verifications/${freeVid}/decision`, { decision: 'approve' })).status).toBe(409);
      expect(sql(`select count(*) from bytes_transactions where user_id='${free.id}' and type='FREE_SIGNUP_GRANT'`)).toBe('1');
      expect(sql(`select count(*) from notifications where user_id='${free.id}' and type='verification_approved'`)).toBe('1');
      expect((await api(free.tok, 'GET', '/verification/status')).json.data).toMatchObject({ status: 'approved' });
      expect((await api(free.tok, 'GET', '/freelancers')).json.data.map((f: any) => f.id)).toContain(free.id);   // now publicly listed
    });
    it('rejections and resubmission requests need a note; the user can record again', async () => {
      const first = await upload(free2, fixture('live-8s.webm')); expect((await submit(free2, first.path)).status).toBe(201);
      const v1 = sql(`select id from user_verifications where user_id='${free2.id}'`);
      expect((await api(R, 'POST', `/staff/verifications/${v1}/decision`, { decision: 'request_resubmission' })).status).toBe(422);
      expect((await api(R, 'POST', `/staff/verifications/${v1}/decision`, { decision: 'request_resubmission', note: 'Please say your country' })).status).toBe(200);
      expect((await api(free2.tok, 'GET', '/verification/status')).json.data).toMatchObject({ status: 'resubmission_requested', can_submit: true, latest: { note: 'Please say your country' } });
      const second = await upload(free2, fixture('normal-8s.webm')); expect((await submit(free2, second.path)).status).toBe(201);
      expect(sql(`select count(*) from user_verifications where user_id='${free2.id}' and superseded_at is not null`)).toBe('1');
      const v2 = sql(`select id from user_verifications where user_id='${free2.id}' and superseded_at is null`);
      expect((await api(R, 'POST', `/staff/verifications/${v1}/decision`, { decision: 'approve' })).status).toBe(409);   // old submission is dead
      expect((await api(R, 'POST', `/staff/verifications/${v2}/decision`, { decision: 'approve' })).status).toBe(200);
      expect(await wallet(free2)).toMatchObject({ balance: 10 });
    });
    it('rejected users cannot resubmit; suspend and reinstate need the suspend permission', async () => {
      await activate(emp); const up = await upload(emp, fixture('normal-9s.mp4'), 'video/mp4'); expect((await submit(emp, up.path)).status).toBe(201);
      const v = sql(`select id from user_verifications where user_id='${emp.id}'`);
      expect((await api(R, 'POST', `/staff/verifications/${v}/decision`, { decision: 'reject' })).status).toBe(422);
      expect((await api(R, 'POST', `/staff/verifications/${v}/decision`, { decision: 'reject', note: 'Name does not match' })).status).toBe(200);
      expect(status(emp)).toBe('rejected');
      expect((await api(emp.tok, 'POST', '/verification/upload-url', { content_type: 'video/webm', size: 10 })).status).toBe(409);
      expect((await api(R, 'POST', `/staff/verifications/${v}/decision`, { decision: 'suspend', note: 'x' })).status).toBe(403);
      expect((await api(suspenderTok, 'POST', `/staff/verifications/${v}/decision`, { decision: 'suspend', note: 'Fraud report' })).status).toBe(200);
      expect((await api(emp.tok, 'GET', '/me')).status).toBe(403);
      expect((await api(adminTok, 'POST', `/staff/verifications/${v}/decision`, { decision: 'reinstate' })).status).toBe(200);
      expect((await api(emp.tok, 'GET', '/me')).status).toBe(200);
      expect(sql(`select count(*) from audit_logs where action in ('verification.reject','verification.suspend','verification.reinstate') and target_id='${v}'`)).toBe('3');
    });
    it('employers get the same free Bytes on approval', async () => {
      await verified(emp2, R, 'normal-9s.mp4');
      expect(await wallet(emp2)).toMatchObject({ balance: 10, free_received: 10 });
    });
  });

  describe('Bytes wallet and purchases', () => {
    it('shows history with cursor paging', async () => {
      const t = await api(free.tok, 'GET', '/bytes/transactions?limit=1'); expect(t.json.data).toHaveLength(1);
      expect(t.json.data[0]).toMatchObject({ type: 'FREE_SIGNUP_GRANT', amount: 10, balance_after: 10 });
      expect((await api(free.tok, 'GET', '/bytes/transactions?limit=1&cursor=%%%')).status).toBe(422);
      expect((await api(null, 'GET', '/bytes/wallet')).status).toBe(401);
    });
    it('unverified users cannot buy Bytes; verified users can, once per confirmed payment', async () => {
      expect((await api(emp.tok, 'POST', '/bytes/purchase')).status).toBe(403);
      const c = await api(free.tok, 'POST', '/bytes/purchase'); expect(c.status).toBe(201);
      expect(c.json.data).toMatchObject({ usd_cents: 1000, bytes_quantity: 50, currency: 'USD' });
      const ref = c.json.data.reference; expect(ref).toMatch(/^cn_byt_/);
      expect((await paid(ref)).json.data.outcome).toBe('completed');
      expect(await wallet(free)).toMatchObject({ balance: 60, purchased: 50, free_received: 10 });
      const raw = chargeEvent(ref, 999001); expect((await webhook(raw)).json.data.outcome).toBe('already_completed'); expect((await webhook(raw)).json.data.duplicate).toBe(true);
      expect((await wallet(free)).balance).toBe(60);
      expect(sql(`select count(*) from financial_transactions where idempotency_key='payment:${ref}' and account_code='bytes_revenue'`)).toBe('1');
    });
    it('spendBytes is idempotent, refuses overdraft, and refunds', async () => {
      process.env.SUPABASE_SERVICE_ROLE_KEY ||= ''; const svc = await import('@/lib/services/bytes');
      await svc.spendBytes(free.id, 2, 'proposal:p1', 'proposal', 'p1'); await svc.spendBytes(free.id, 2, 'proposal:p1', 'proposal', 'p1');
      expect((await wallet(free)).balance).toBe(58);
      await expect(svc.spendBytes(free.id, 1000, 'proposal:big', 'proposal', 'big')).rejects.toMatchObject({ code: 'insufficient_bytes' });
      await svc.refundBytes(free.id, 2, 'refund:p1', 'proposal', 'p1', 'Proposal failed'); expect((await wallet(free)).balance).toBe(60);
      expect(await wallet(free)).toMatchObject({ used: 2 });
    });
  });

  describe('concurrency on the real database', () => {
    it('parallel spends can never overdraw: 12 spends of 7 from 60 => exactly 8 succeed', async () => {
      const before = (await wallet(free)).balance;   // 60
      const rs = await Promise.all(Array.from({ length: 12 }, (_, i) => sqlAsync(`select apply_bytes_transaction('${free.id}','SPEND',-7,'race-${i}')`)));
      const okCount = rs.filter((r) => r.ok).length;
      expect(okCount).toBe(Math.floor(before / 7));
      expect(rs.filter((r) => !r.ok).every((r) => /insufficient_bytes/.test(r.out))).toBe(true);
      const bal = (await wallet(free)).balance; expect(bal).toBe(before - 7 * okCount); expect(bal).toBeGreaterThanOrEqual(0);
      expect(sql(`select sum(amount) from bytes_transactions where user_id='${free.id}'`)).toBe(String(bal));
    });
    it('the same idempotency key used in parallel applies once', async () => {
      const before = (await wallet(emp2)).balance;
      await Promise.all(Array.from({ length: 6 }, () => sqlAsync(`select apply_bytes_transaction('${emp2.id}','SPEND',-3,'same-key')`)));
      expect((await wallet(emp2)).balance).toBe(before - 3); expect(sql(`select count(*) from bytes_transactions where idempotency_key='same-key'`)).toBe('1');
    });
    it('parallel completion of one payment credits once', async () => {
      const c = await api(emp2.tok, 'POST', '/bytes/purchase'); const ref = c.json.data.reference; const before = (await wallet(emp2)).balance;
      const rs = await Promise.all(Array.from({ length: 8 }, () => sqlAsync(`select complete_payment('${ref}','tx1',1000,'USD')`)));
      expect(rs.every((r) => r.ok)).toBe(true);
      expect(rs.filter((r) => r.out.includes('"completed"')).length).toBe(1);
      expect((await wallet(emp2)).balance).toBe(before + 50); expect(sql(`select count(*) from financial_transactions where idempotency_key='payment:${ref}'`)).toBe('2');
    });
  });

  describe('request size limits (memory-exhaustion protection)', () => {
    // A server that refuses a huge body early may reset the connection before the client finishes sending it, so a refusal is
    // either an HTTP 413 or a dropped connection. What matters is that nothing was processed.
    const retry = async <T,>(f: () => Promise<T>): Promise<T> => { try { return await f(); } catch { return await f(); } };   // a connection the server just closed may be reused once
    const refused = async (p: Promise<{ status: number }>) => { try { return (await p).status === 413; } catch { return true; } };
    it('rejects oversized JSON, webhook and avatar bodies before processing them', async () => {
      const jobsBefore = sql(`select count(*) from jobs`); const avatarBefore = sql(`select coalesce(avatar_path,'none') from profiles where id='${free.id}'`);
      const big = JSON.stringify({ title: 'x'.repeat(300 * 1024) });
      expect(await refused(api(emp2.tok, 'POST', '/jobs', undefined, big, { 'content-type': 'application/json' }))).toBe(true);
      expect(await refused(api(free.tok, 'PATCH', '/users/profile', undefined, JSON.stringify({ skills: Array.from({ length: 200_000 }, () => 'a') }), { 'content-type': 'application/json' }))).toBe(true);
      expect(await refused(fetch(`${BASE_URL}/api/v1/paystack/webhook`, { method: 'POST', headers: { 'x-paystack-signature': 'abc' }, body: 'x'.repeat(2 * 1024 * 1024) }))).toBe(true);
      const stream = new ReadableStream({ start(c) { for (let i = 0; i < 40; i++) c.enqueue(new TextEncoder().encode('y'.repeat(16 * 1024))); c.close(); } });   // no content-length: chunked
      expect(await refused(fetch(`${BASE_URL}/api/v1/jobs`, { method: 'POST', headers: { authorization: `Bearer ${emp2.tok}`, 'content-type': 'application/json' }, body: stream, duplex: 'half' } as RequestInit))).toBe(true);
      const form = new FormData(); form.append('file', new File([new Uint8Array(7 * 1024 * 1024)], 'a.png', { type: 'image/png' }));
      expect(await refused(api(free.tok, 'POST', '/users/avatar', undefined, form))).toBe(true);
      expect(sql(`select count(*) from jobs`)).toBe(jobsBefore);
      expect(sql(`select coalesce(avatar_path,'none') from profiles where id='${free.id}'`)).toBe(avatarBefore);
      expect(sql(`select count(*) from payment_events where event_id like '%unknown%'`)).toBe('0');
    });
    it('a body just under the limit is accepted and an oversized one that arrives fully gets a clear 413', async () => {
      const ok = await retry(() => api(emp2.tok, 'POST', '/jobs', undefined, JSON.stringify({ title: 'x'.repeat(200 * 1024) }), { 'content-type': 'application/json' })); expect(ok.status).toBe(422);   // parsed, then rejected by validation
      const r = await fetch(`${BASE_URL}/api/v1/jobs`, { method: 'POST', headers: { authorization: `Bearer ${emp2.tok}`, 'content-type': 'application/json', 'content-length': String(300 * 1024) }, body: JSON.stringify({ title: 'x'.repeat(300 * 1024) }) }).catch(() => null);
      if (r) { expect(r.status).toBe(413); expect((await r.json()).error.code).toBe('payload_too_large'); }
    });
    it('normal-sized requests still work', async () => {
      // the server closes a connection after refusing an oversized upload without reading it; clients reconnect, so retry once
      const patch = () => api(free.tok, 'PATCH', '/users/profile', { title: 'WordPress developer', bio: 'b'.repeat(1800) });
      const r = await retry(patch);
      expect(r.status).toBe(200);
    });
  });

  describe('database API cannot be used to bypass the rules', () => {
    const rest = (tok: string, method: string, p: string, body?: unknown) => fetch(`${STACK}/rest/v1/${p}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${tok}`, Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
    it('browsers cannot call money functions or write money tables', async () => {
      const before = (await wallet(free)).balance;
      for (const [fn, args] of [['apply_bytes_transaction', { p_user: free.id, p_type: 'ADMIN_CREDIT', p_amount: 999, p_key: 'hack' }], ['complete_payment', { p_reference: freeActRef, p_provider_tx_id: 'x', p_amount_minor: 1000, p_currency: 'USD' }], ['review_verification', { p_verification: freeVid, p_reviewer: free.id, p_decision: 'approve' }], ['submit_verification', { p_user: free.id, p_path: 'x', p_duration_ms: 5000, p_size: 1, p_mime: 'video/webm', p_consent: true }]] as const) {
        const r = await rest(free.tok, 'POST', `rpc/${fn}`, args); expect(r.status, fn).toBeGreaterThanOrEqual(400);
        expect((await rest('', 'POST', `rpc/${fn}`, args)).status, fn + ' anon').toBeGreaterThanOrEqual(400);
      }
      for (const [t, body] of [['bytes_wallets', { balance: 9999 }], ['payments', { status: 'succeeded' }], ['bytes_transactions', { amount: 1 }], ['exchange_rates', { exchange_rate: 1 }]] as const) {
        const r = await rest(free.tok, 'PATCH', `${t}?user_id=eq.${free.id}`.replace('user_id', t === 'exchange_rates' ? 'id' : 'user_id'), body); expect(r.status, t).toBeGreaterThanOrEqual(400);
      }
      expect((await rest(free.tok, 'POST', 'bytes_transactions', { user_id: free.id, type: 'ADMIN_CREDIT', amount: 100, balance_after: 100, idempotency_key: 'h' })).status).toBeGreaterThanOrEqual(400);
      expect((await wallet(free)).balance).toBe(before);
    });
    it('users only see their own money rows; ledger and webhook events are invisible', async () => {
      const mine = await (await rest(free.tok, 'GET', 'payments?select=user_id')).json(); expect(mine.length).toBeGreaterThan(0); expect(mine.every((p: any) => p.user_id === free.id)).toBe(true);
      expect(await (await rest(free.tok, 'GET', 'financial_transactions?select=id')).json()).toEqual([]);
      expect(await (await rest(free.tok, 'GET', 'payment_events?select=id')).json()).toEqual([]);
      expect(await (await rest(free.tok, 'GET', 'audit_logs?select=id')).json()).toEqual([]);
      const tx = await (await rest(free.tok, 'GET', 'bytes_transactions?select=user_id')).json(); expect(tx.every((t: any) => t.user_id === free.id)).toBe(true);
      expect(await (await rest(free.tok, 'GET', `user_verifications?select=id&user_id=eq.${free2.id}`)).json()).toEqual([]);
    });
    it('the private bucket cannot be read with a user token or without a signed link', async () => {
      const p = sql(`select video_path from user_verifications where id='${freeVid}'`);
      expect((await fetch(`${STACK}/storage/v1/object/verification-videos/${p}`, { headers: { authorization: `Bearer ${free.tok}` } })).status).toBeGreaterThanOrEqual(400);
      expect((await fetch(`${STACK}/storage/v1/object/public/verification-videos/${p}`)).status).toBeGreaterThanOrEqual(400);
      expect(sql(`select public from storage.buckets where id='verification-videos'`)).toBe('f');
    });
  });

  describe('pages', () => {
    it('activation, wallet, payment-return and verification pages behave per state', async () => {
      const fresh = user('freelancer', 'GH', 'Kofi Annan'); const fc = cookieFor(fresh.tok, fresh.id);
      const a = await page('/dashboard/activate', fc); expect(a.status).toBe(200); expect(await a.text()).toContain('Activate your account');
      await activate(fresh);
      expect(await (await page('/dashboard/activate', fc)).headers.get('location')).toContain('/dashboard/verification');
      const v = await page('/dashboard/verification', fc); const html = await v.text();
      expect(v.status).toBe(200); expect(html).toContain('Hello, my name is Kofi Annan'); expect(html).toContain('Open camera'); expect(html).toContain('Up to 20 seconds');
      const w = await page('/dashboard/bytes', cookieFor(free.tok, free.id)); const wh = await w.text();
      expect(w.status).toBe(200); expect(wh).toContain('Bytes wallet'); expect(wh).toContain('Welcome Bytes');
      const rc = cookieFor(fresh.tok, fresh.id); const ref = sql(`select reference from payments where user_id='${fresh.id}'`);
      expect((await page(`/payments/return?reference=${ref}`, rc)).status).toBe(200);
      expect(await (await page('/payments/return?reference=bad', rc)).text()).toContain('could not find');
      expect((await page(`/payments/return?reference=${ref}`)).status).toBe(307);
      expect(await (await page('/dashboard/freelancer', rc)).text()).toContain('Payment received');   // banner + recent updates
    });
    it('staff pages need staff, permission and two-factor', async () => {
      expect((await page('/staff/verifications')).headers.get('location')).toContain('/staff/login');
      expect((await page('/staff/login')).status).toBe(200);
      expect((await page('/staff/verifications', cookieFor(free.tok, free.id))).headers.get('location')).toContain('/staff/login?error=forbidden');
      expect((await page('/staff/verifications', cookieFor(R1, reviewer))).headers.get('location')).toContain('/staff/security');
      const q = await page('/staff/verifications?status=approved', cookieFor(R, reviewer)); const qh = await q.text();
      expect(q.status).toBe(200); expect(qh).toContain('Ama Mensah');
      const d = await page(`/staff/verifications/${freeVid}`, cookieFor(R, reviewer)); const dh = await d.text();
      expect(d.status).toBe(200); expect(dh).toContain('Watch video'); expect(dh).not.toContain(free.id + '/');
      expect((await page('/staff/security', cookieFor(R, reviewer))).headers.get('location')).toContain('/staff/verifications');
      expect((await page('/staff/security', cookieFor(R1, reviewer))).status).toBe(200);
      expect((await page('/staff/verifications', cookieFor(nopermTok, reviewer))).status).toBe(307);
    });
    it('the OpenAPI document lists the new endpoints', async () => {
      const doc = await (await fetch(`${BASE_URL}/api/v1/openapi.json`)).json();
      for (const p of ['/api/v1/paystack/webhook', '/api/v1/verification/submit', '/api/v1/bytes/wallet', '/api/v1/staff/verifications/{id}/decision', '/api/v1/rates']) expect(doc.paths).toHaveProperty([p]);
    });
  });
});
const BASE_URL = process.env.IT_BASE ?? 'http://localhost:3111';
void stack;
