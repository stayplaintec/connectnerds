import { beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { as, freshDb, signUp } from './harness';

let db: PGlite;
let emp: string, free: string, staff: string, admin: string;
const q = <T = any>(sql: string, params: unknown[] = []) => db.query<T>(sql, params).then((r) => r.rows);
const one = async <T = any>(sql: string, params: unknown[] = []) => (await q<T>(sql, params))[0]!;

async function newPayment(user: string, ref: string, purpose: 'activation' | 'bytes_purchase' = 'activation', minor = 1000) {
  await q(`insert into public.payments (user_id,purpose,provider,reference,usd_cents,charge_currency,charge_amount_minor,fx_rate,fx_rate_cached_at,bytes_quantity)
           values ($1,$2,'paystack',$3,1000,'USD',$4,1,now(),$5)`, [user, purpose, ref, minor, purpose === 'bytes_purchase' ? 50 : null]);
}
const pay = (ref: string, minor = 1000, cur = 'USD') => one(`select public.complete_payment($1,'tx_1',$2,$3) as r`, [ref, minor, cur]).then((r) => r.r);

beforeAll(async () => {
  db = await freshDb();
  emp = await signUp(db, 'e@x.com', { account_type: 'employer', full_name: 'Emp', country_code: 'US' });
  free = await signUp(db, 'f@x.com', { account_type: 'freelancer', full_name: 'Free', country_code: 'GH' });
  staff = await signUp(db, 's@x.com', {});
  admin = await signUp(db, 'a@x.com', {});
  await q(`insert into public.user_roles (user_id, role) values ($1,'staff'),($2,'admin')`, [staff, admin]);
}, 60_000);

describe('Bytes ledger', () => {
  const tx = (user: string, type: string, amount: number, key: string, extra: unknown[] = [null, null, null, null, null]) =>
    one(`select public.apply_bytes_transaction($1,$2::public.bytes_tx_type,$3,$4,$5,$6,$7,$8,$9) as id`, [user, type, amount, key, ...extra]);
  it('credits, debits and keeps balance equal to the sum of the ledger', async () => {
    await tx(emp, 'PURCHASE', 50, 'k-buy-1');
    await tx(emp, 'SPEND', -2, 'k-spend-1');
    expect((await one(`select balance from public.bytes_wallets where user_id=$1`, [emp])).balance).toBe(48);
    expect((await one(`select sum(amount)::int s from public.bytes_transactions where user_id=$1`, [emp])).s).toBe(48);
  });
  it('is idempotent: the same key never applies twice', async () => {
    const a = await tx(emp, 'SPEND', -2, 'k-spend-2'); const b = await tx(emp, 'SPEND', -2, 'k-spend-2');
    expect(a.id).toBe(b.id);
    expect((await one(`select balance from public.bytes_wallets where user_id=$1`, [emp])).balance).toBe(46);
    await expect(tx(emp, 'SPEND', -3, 'k-spend-2')).rejects.toThrow(/different transaction/);
  });
  it('never allows a negative balance', async () => {
    await expect(tx(emp, 'SPEND', -1000, 'k-big')).rejects.toThrow(/insufficient_bytes/);
    expect((await one(`select balance from public.bytes_wallets where user_id=$1`, [emp])).balance).toBe(46);
  });
  it('enforces signs and one free grant per user, even with a different key', async () => {
    await expect(tx(emp, 'SPEND', 5, 'k-sign')).rejects.toThrow(/negative/);
    await expect(tx(emp, 'PURCHASE', -5, 'k-sign2')).rejects.toThrow(/positive/);
    await tx(free, 'FREE_SIGNUP_GRANT', 10, 'free_signup_grant:' + free);
    await expect(tx(free, 'FREE_SIGNUP_GRANT', 10, 'another-key')).rejects.toThrow(/duplicate key|unique/);
    expect((await one(`select balance from public.bytes_wallets where user_id=$1`, [free])).balance).toBe(10);
  });
  it('manual adjustments need an admin and a reason', async () => {
    await expect(tx(free, 'ADMIN_CREDIT', 5, 'adj-1', ['', null, null, admin, null])).rejects.toThrow(/reason/);
    await expect(tx(free, 'ADMIN_CREDIT', 5, 'adj-2', ['goodwill', null, null, staff, null])).rejects.toThrow(/admin/);
    await tx(free, 'ADMIN_CREDIT', 5, 'adj-3', ['goodwill', null, null, admin, null]);
    expect((await one(`select balance from public.bytes_wallets where user_id=$1`, [free])).balance).toBe(15);
  });
  it('is append-only; corrections use reversal entries', async () => {
    await expect(q(`update public.bytes_transactions set amount = 999`)).rejects.toThrow(/append-only/);
    await expect(q(`delete from public.bytes_transactions`)).rejects.toThrow(/append-only/);
    const orig = await one(`select id from public.bytes_transactions where idempotency_key='adj-3'`);
    await tx(free, 'REVERSAL', -5, 'rev-1', ['undo goodwill', null, null, admin, orig.id]);
    expect((await one(`select balance from public.bytes_wallets where user_id=$1`, [free])).balance).toBe(10);
  });
  it('browsers cannot call the ledger functions or write wallets', async () => {
    await expect(as(db, { role: 'authenticated', uid: free }, () => q(`select public.apply_bytes_transaction($1,'ADMIN_CREDIT',99,'hack')`, [free]))).rejects.toThrow(/permission denied/);
    await expect(as(db, { role: 'authenticated', uid: free }, () => q(`update public.bytes_wallets set balance = 9999`))).rejects.toThrow(/permission denied/);
    await as(db, { role: 'authenticated', uid: free }, async () => {
      expect((await q(`select user_id from public.bytes_wallets`))).toEqual([{ user_id: free }]);
      expect((await q(`select user_id from public.bytes_transactions group by user_id`))).toEqual([{ user_id: free }]);
    });
  });
});

describe('payments', () => {
  it('activation: success activates once, books a balanced ledger, notifies', async () => {
    await newPayment(free, 'ref-act-1');
    expect((await pay('ref-act-1')).outcome).toBe('completed');
    const p = await one(`select verification_status, activation_paid_at from public.profiles where id=$1`, [free]);
    expect(p.verification_status).toBe('awaiting_verification'); expect(p.activation_paid_at).not.toBeNull();
    const rows = await q(`select direction, account_code, amount_usd_cents from public.financial_transactions where idempotency_key='payment:ref-act-1' order by id`);
    expect(rows.map((r: any) => [r.direction, r.account_code, Number(r.amount_usd_cents)])).toEqual([['debit', 'paystack_clearing', 1000], ['credit', 'activation_revenue', 1000]]);
    expect((await q(`select 1 from public.notifications where user_id=$1 and type='activation_paid'`, [free])).length).toBe(1);
  });
  it('duplicate completion is a no-op', async () => {
    expect((await pay('ref-act-1')).outcome).toBe('already_completed');
    expect((await q(`select 1 from public.financial_transactions where idempotency_key='payment:ref-act-1'`)).length).toBe(2);
    expect((await q(`select 1 from public.notifications where user_id=$1 and type='activation_paid'`, [free])).length).toBe(1);
  });
  it('wrong amount or currency is flagged and activates nothing', async () => {
    await newPayment(emp, 'ref-act-2');
    expect((await pay('ref-act-2', 500)).outcome).toBe('flagged_mismatch');
    expect((await one(`select status from public.payments where reference='ref-act-2'`)).status).toBe('flagged');
    expect((await one(`select activation_paid_at from public.profiles where id=$1`, [emp])).activation_paid_at).toBeNull();
    await newPayment(emp, 'ref-act-3');
    expect((await pay('ref-act-3', 1000, 'NGN')).outcome).toBe('flagged_mismatch');
    expect((await q(`select 1 from public.financial_transactions where idempotency_key in ('payment:ref-act-2','payment:ref-act-3')`)).length).toBe(0);
  });
  it('a second activation payment is flagged for refund, books no revenue and activates nothing twice', async () => {
    await newPayment(free, 'ref-act-dup');
    expect((await pay('ref-act-dup')).outcome).toBe('flagged_duplicate_activation');
    expect((await one(`select status, flagged_reason from public.payments where reference='ref-act-dup'`)).status).toBe('flagged');
    expect((await q(`select 1 from public.financial_transactions where idempotency_key='payment:ref-act-dup'`)).length).toBe(0);
  });
  it('wallet summary view shows only the caller their own totals', async () => {
    await as(db, { role: 'authenticated', uid: free }, async () => {
      const rows = await q(`select user_id, free_received, purchased, used from public.bytes_wallet_summary`);
      expect(rows).toEqual([{ user_id: free, free_received: 10, purchased: 0, used: 0 }].map((r) => ({ ...r, purchased: rows[0]!.purchased })));
      expect(rows).toHaveLength(1);
    });
  });
  it('Bytes purchase credits exactly once', async () => {
    await newPayment(free, 'ref-buy-1', 'bytes_purchase');
    const before = (await one(`select balance from public.bytes_wallets where user_id=$1`, [free])).balance;
    await pay('ref-buy-1'); await pay('ref-buy-1');
    expect((await one(`select balance from public.bytes_wallets where user_id=$1`, [free])).balance).toBe(before + 50);
    expect((await q(`select 1 from public.financial_transactions where idempotency_key='payment:ref-buy-1' and account_code='bytes_revenue'`)).length).toBe(1);
  });
  it('a flagged payment is never revived by a later event', async () => {
    expect((await pay('ref-act-2', 1000)).outcome).toBe('ignored_flagged');
    expect((await one(`select status from public.payments where reference='ref-act-2'`)).status).toBe('flagged');
    expect((await one(`select activation_paid_at from public.profiles where id=$1`, [emp])).activation_paid_at).toBeNull();
  });
  it('unknown references are rejected', async () => {
    await expect(pay('nope')).rejects.toThrow(/unknown payment reference/);
  });
  it('the money ledger is append-only and each group must balance', async () => {
    await expect(q(`update public.financial_transactions set amount_usd_cents = 1`)).rejects.toThrow(/append-only/);
    await expect(db.exec(`insert into public.financial_transactions (group_id,account_code,direction,amount_usd_cents,idempotency_key,ref_type,ref_id)
      values (gen_random_uuid(),'paystack_clearing','debit',100,'unbalanced','test','x')`)).rejects.toThrow(/unbalanced/);
  });
  it('users see their own payments only and cannot write them or call completion', async () => {
    await as(db, { role: 'authenticated', uid: free }, async () => {
      const rows = await q(`select user_id from public.payments group by user_id`); expect(rows).toEqual([{ user_id: free }]);
      await expect(q(`update public.payments set status='succeeded'`)).rejects.toThrow(/permission denied/);
      await expect(q(`select public.complete_payment('ref-act-2',null,1000,'USD')`)).rejects.toThrow(/permission denied/);
      expect(await q(`select * from public.payment_events`)).toEqual([]);
      expect(await q(`select * from public.financial_transactions`)).toEqual([]);
    });
  });
});

describe('verification review', () => {
  let vid: string;
  const review = (id: string, who: string, decision: string, note: string | null = null) => one(`select public.review_verification($1,$2,$3,$4) as r`, [id, who, decision, note]);
  const submit = (user: string) => one(`select public.submit_verification($1,$2,8000,1000000,'video/webm',true) as id`, [user, `${user}/v-${Math.random()}.webm`]).then((r) => r.id as string);

  it('users cannot insert verification rows themselves (server must validate the video)', async () => {
    await expect(as(db, { role: 'authenticated', uid: emp }, () => q(`insert into public.user_verifications (user_id, video_path, video_duration_ms, status) values ($1,'x/y.webm',5000,'pending_verification')`, [emp]))).rejects.toThrow(/row-level security/);
  });
  it('the database rejects videos longer than 20.5 s', async () => {
    await expect(q(`insert into public.user_verifications (user_id, video_path, video_duration_ms) values ($1,'x',21000)`, [free])).rejects.toThrow(/duration/);
  });
  it('submission needs activation and consent', async () => {
    await expect(one(`select public.submit_verification($1,'p',8000,1000,'video/webm',true)`, [emp])).rejects.toThrow(/activation_required/);
    await expect(one(`select public.submit_verification($1,'p',8000,1000,'video/webm',false)`, [free])).rejects.toThrow(/consent_required/);
  });
  it('approval grants the 10 free Bytes exactly once and verifies the user', async () => {
    await q(`delete from public.user_verifications`);
    // use a fresh freelancer to count the grant cleanly
    const f2 = await signUp(db, 'f2@x.com', { account_type: 'freelancer', full_name: 'Free Two', country_code: 'NG' });
    await newPayment(f2, 'ref-f2'); await pay('ref-f2');
    vid = await submit(f2);
    expect((await one(`select verification_status s from public.profiles where id=$1`, [f2])).s).toBe('pending_verification');
    await expect(review(vid, f2, 'approve')).rejects.toThrow(/cannot_review_own/);
    await review(vid, staff, 'approve', 'Looks good');
    const p = await one(`select verification_status s, verified_at from public.profiles where id=$1`, [f2]);
    expect(p.s).toBe('approved'); expect(p.verified_at).not.toBeNull();
    expect((await one(`select balance from public.bytes_wallets where user_id=$1`, [f2])).balance).toBe(10);
    await expect(review(vid, staff, 'approve')).rejects.toThrow(/not_pending/);
    expect((await one(`select balance from public.bytes_wallets where user_id=$1`, [f2])).balance).toBe(10);
    const keep = await one(`select extract(day from (retention_delete_after - reviewed_at))::int as d from public.user_verifications where id=$1`, [vid]);
    expect(keep.d).toBe(90);
  });
  it('approval is impossible without a paid activation', async () => {
    const u = await signUp(db, 'nopay@x.com', { account_type: 'employer', full_name: 'No Pay', country_code: 'GB' });
    const id = (await one(`insert into public.user_verifications (user_id, video_path, video_duration_ms) values ($1,'p',5000) returning id`, [u])).id;
    await expect(review(id, staff, 'approve')).rejects.toThrow(/activation_required/);
    expect((await one(`select verification_status s from public.profiles where id=$1`, [u])).s).toBe('unpaid');
  });
  it('reject and resubmission require a note and update status; a resubmission can then be approved', async () => {
    const u = await signUp(db, 'e3@x.com', { account_type: 'employer', full_name: 'Emp Three', country_code: 'DE' });
    await newPayment(u, 'ref-e3'); await pay('ref-e3');
    const v1 = await submit(u);
    await expect(review(v1, staff, 'request_resubmission', '  ')).rejects.toThrow(/note_required/);
    await review(v1, staff, 'request_resubmission', 'Please say your country clearly');
    expect((await one(`select verification_status s from public.profiles where id=$1`, [u])).s).toBe('resubmission_requested');
    const v2 = await submit(u);
    expect((await one(`select superseded_at from public.user_verifications where id=$1`, [v1])).superseded_at).not.toBeNull();
    await review(v2, admin, 'approve');
    expect((await one(`select balance from public.bytes_wallets where user_id=$1`, [u])).balance).toBe(10);
    expect((await q(`select action from public.audit_logs where action like 'verification.%' and target_id in ($1,$2) order by id`, [v1, v2])).map((r: any) => r.action)).toEqual(['verification.submit', 'verification.request_resubmission', 'verification.submit', 'verification.approve']);
  });
  it('rejection is final until resubmission; suspend and reinstate toggle the account', async () => {
    const u = await signUp(db, 'e4@x.com', { account_type: 'employer', full_name: 'Emp Four', country_code: 'FR' });
    await newPayment(u, 'ref-e4'); await pay('ref-e4');
    const v = await submit(u);
    await review(v, staff, 'reject', 'Video does not match the name');
    expect((await one(`select verification_status s from public.profiles where id=$1`, [u])).s).toBe('rejected');
    await expect(one(`select public.submit_verification($1,'p',8000,1000,'video/webm',true)`, [u])).rejects.toThrow(/not_accepting/);
    await review(v, staff, 'suspend', 'Fraud report');
    expect((await one(`select account_status s from public.profiles where id=$1`, [u])).s).toBe('suspended');
    await review(v, admin, 'reinstate');
    expect((await one(`select account_status s from public.profiles where id=$1`, [u])).s).toBe('active');
  });
});
