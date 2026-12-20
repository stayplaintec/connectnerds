-- Phase 3: activation payments, Bytes wallet/ledger, money ledger, exchange rates, notifications, verification review.
-- Additive: no Phase 1/2 object is dropped, except one policy that let users insert verification rows directly (see below).

-- ---------------------------------------------------------------- exchange rates (C10)
create table public.exchange_rates (
  id bigint generated always as identity primary key,
  base_currency char(3) not null default 'USD',
  target_currency char(3) not null,
  exchange_rate numeric(20, 8) not null check (exchange_rate > 0),
  provider text not null,
  cached_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index exchange_rates_lookup on public.exchange_rates(base_currency, target_currency, cached_at desc);

-- ---------------------------------------------------------------- money ledger (double entry, append-only)
create type public.ledger_direction as enum ('debit', 'credit');
create table public.financial_accounts (
  code text primary key,
  name text not null,
  kind text not null check (kind in ('asset', 'liability', 'revenue', 'expense'))
);
insert into public.financial_accounts (code, name, kind) values
  ('paystack_clearing', 'Funds held at payment provider', 'asset'),
  ('activation_revenue', 'Account activation fees', 'revenue'),
  ('bytes_revenue', 'Bytes purchases', 'revenue');

create table public.financial_transactions (
  id bigint generated always as identity primary key,
  group_id uuid not null,
  account_code text not null references public.financial_accounts(code),
  direction public.ledger_direction not null,
  amount_usd_cents bigint not null check (amount_usd_cents > 0),   -- USD is the source of truth
  idempotency_key text not null,
  ref_type text not null,
  ref_id text not null,
  memo text,
  created_at timestamptz not null default now(),
  unique (idempotency_key, account_code, direction)
);
create index financial_transactions_group on public.financial_transactions(group_id);
create trigger financial_transactions_append_only before update or delete on public.financial_transactions
  for each row execute function public.block_mutation();

-- every group must balance (debits = credits) at commit
create or replace function public.check_ledger_group_balanced() returns trigger language plpgsql as $$
declare d bigint; c bigint;
begin
  select coalesce(sum(amount_usd_cents) filter (where direction = 'debit'), 0),
         coalesce(sum(amount_usd_cents) filter (where direction = 'credit'), 0)
    into d, c from public.financial_transactions where group_id = new.group_id;
  if d <> c then raise exception 'Ledger group % is unbalanced (debit %, credit %)', new.group_id, d, c; end if;
  return null;
end $$;
create constraint trigger financial_transactions_balanced after insert on public.financial_transactions
  deferrable initially deferred for each row execute function public.check_ledger_group_balanced();

-- ---------------------------------------------------------------- payments
create type public.payment_purpose as enum ('activation', 'bytes_purchase');
create type public.payment_status as enum ('initiated', 'succeeded', 'failed', 'flagged', 'abandoned');
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  purpose public.payment_purpose not null,
  provider text not null,
  reference text not null unique,
  status public.payment_status not null default 'initiated',
  usd_cents integer not null check (usd_cents > 0),                       -- source of truth
  charge_currency char(3) not null,
  charge_amount_minor bigint not null check (charge_amount_minor > 0),     -- integer minor units
  fx_rate numeric(20, 8) not null check (fx_rate > 0),                    -- charge currency per 1 USD, as shown at checkout
  fx_rate_cached_at timestamptz not null,
  fx_rate_is_fallback boolean not null default false,
  bytes_quantity integer check (bytes_quantity is null or bytes_quantity > 0),
  provider_tx_id text,
  authorization_url text,
  paid_at timestamptz,
  flagged_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payments_bytes_qty check ((purpose = 'bytes_purchase') = (bytes_quantity is not null))
);
create trigger payments_updated before update on public.payments for each row execute function public.set_updated_at();
create index payments_user_idx on public.payments(user_id, created_at desc);
create unique index payments_one_activation_success on public.payments(user_id) where purpose = 'activation' and status = 'succeeded';

create table public.payment_events (
  id bigint generated always as identity primary key,
  provider text not null,
  event_id text not null,
  event_type text not null,
  reference text,
  payload jsonb not null,
  signature_valid boolean not null,
  outcome text,
  received_at timestamptz not null default now(),
  unique (provider, event_id)
);

-- ---------------------------------------------------------------- Bytes (C5, D4)
create type public.bytes_tx_type as enum ('FREE_SIGNUP_GRANT', 'PURCHASE', 'SPEND', 'REFUND', 'ADMIN_CREDIT', 'ADMIN_DEBIT', 'REVERSAL');
create table public.bytes_wallets (
  user_id uuid primary key references public.profiles(id) on delete restrict,
  balance integer not null default 0 check (balance >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.bytes_transactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete restrict,
  type public.bytes_tx_type not null,
  amount integer not null check (amount <> 0),
  balance_after integer not null check (balance_after >= 0),
  reason text,
  ref_type text,
  ref_id text,
  idempotency_key text not null unique,
  actor_id uuid references auth.users(id),
  reversal_of bigint references public.bytes_transactions(id),
  created_at timestamptz not null default now()
);
create index bytes_transactions_user_idx on public.bytes_transactions(user_id, id desc);
-- exactly one free grant per user, enforced by the database (Rule 5)
create unique index bytes_one_free_grant on public.bytes_transactions(user_id) where type = 'FREE_SIGNUP_GRANT';
create trigger bytes_transactions_append_only before update or delete on public.bytes_transactions
  for each row execute function public.block_mutation();

-- ---------------------------------------------------------------- notifications (minimal; bell + realtime arrive in Phase 6)
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications(user_id, created_at desc);

-- ---------------------------------------------------------------- verification table changes (D5, D6)
alter table public.user_verifications
  add column video_size_bytes integer check (video_size_bytes is null or video_size_bytes between 1 and 26214400),
  add column video_mime text,
  add column superseded_at timestamptz,
  add column video_deleted_at timestamptz;
-- measured duration may exceed the 20 s recorder limit by encoder rounding: allow 0.5 s, reject anything longer.
alter table public.user_verifications drop constraint user_verifications_video_duration_ms_check;
alter table public.user_verifications add constraint user_verifications_video_duration_ms_check
  check (video_duration_ms is null or (video_duration_ms >= 1000 and video_duration_ms <= 20500));
-- Users may NOT insert verification rows themselves: the server must validate the actual duration, size and file type first.
drop policy if exists verifications_insert_own on public.user_verifications;

-- ---------------------------------------------------------------- RLS
alter table public.exchange_rates enable row level security;
alter table public.financial_accounts enable row level security;
alter table public.financial_transactions enable row level security;
alter table public.payments enable row level security;
alter table public.payment_events enable row level security;
alter table public.bytes_wallets enable row level security;
alter table public.bytes_transactions enable row level security;
alter table public.notifications enable row level security;

create policy exchange_rates_public_read on public.exchange_rates for select using (true);
create policy payments_select_own on public.payments for select using (user_id = auth.uid());
create policy bytes_wallets_select_own on public.bytes_wallets for select using (user_id = auth.uid());
create policy bytes_transactions_select_own on public.bytes_transactions for select using (user_id = auth.uid());
create policy notifications_select_own on public.notifications for select using (user_id = auth.uid());
create policy notifications_mark_read on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy financial_accounts_admin on public.financial_accounts for select using (public.is_admin());
create policy financial_transactions_admin on public.financial_transactions for select using (public.is_admin());
-- payment_events: service role only. No client writes to any of these tables.
revoke insert, update, delete on public.payments, public.bytes_wallets, public.bytes_transactions, public.exchange_rates from anon, authenticated;
revoke update on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ---------------------------------------------------------------- atomic functions (service role only)
create or replace function public.apply_bytes_transaction(
  p_user uuid, p_type public.bytes_tx_type, p_amount integer, p_key text,
  p_reason text default null, p_ref_type text default null, p_ref_id text default null,
  p_actor uuid default null, p_reversal_of bigint default null
) returns bigint language plpgsql security definer set search_path = public as $$
declare w public.bytes_wallets; existing public.bytes_transactions; new_balance integer; tx_id bigint;
begin
  if p_key is null or length(p_key) = 0 then raise exception 'idempotency key required'; end if;
  if p_amount = 0 then raise exception 'amount must not be zero'; end if;
  if p_type in ('FREE_SIGNUP_GRANT', 'PURCHASE', 'REFUND', 'ADMIN_CREDIT') and p_amount < 0 then raise exception '% must be positive', p_type; end if;
  if p_type in ('SPEND', 'ADMIN_DEBIT') and p_amount > 0 then raise exception '% must be negative', p_type; end if;
  if p_type in ('ADMIN_CREDIT', 'ADMIN_DEBIT') then
    if coalesce(btrim(p_reason), '') = '' then raise exception 'A reason is required for manual adjustments'; end if;
    if p_actor is null or not public.has_role(p_actor, 'admin') then raise exception 'Only an admin can adjust Bytes manually'; end if;
  end if;
  if p_type = 'REVERSAL' and p_reversal_of is null then raise exception 'REVERSAL must reference the original transaction'; end if;

  insert into public.bytes_wallets (user_id) values (p_user) on conflict (user_id) do nothing;
  select * into w from public.bytes_wallets where user_id = p_user for update;   -- row lock: spends are serialised per user

  select * into existing from public.bytes_transactions where idempotency_key = p_key;
  if found then
    if existing.user_id <> p_user or existing.type <> p_type or existing.amount <> p_amount then
      raise exception 'Idempotency key % was already used for a different transaction', p_key;
    end if;
    return existing.id;
  end if;

  new_balance := w.balance + p_amount;
  if new_balance < 0 then raise exception 'insufficient_bytes' using errcode = 'P0001'; end if;

  insert into public.bytes_transactions (user_id, type, amount, balance_after, reason, ref_type, ref_id, idempotency_key, actor_id, reversal_of)
  values (p_user, p_type, p_amount, new_balance, p_reason, p_ref_type, p_ref_id, p_key, p_actor, p_reversal_of) returning id into tx_id;
  update public.bytes_wallets set balance = new_balance, updated_at = now() where user_id = p_user;
  return tx_id;
end $$;

create or replace function public.notify(p_user uuid, p_type text, p_title text, p_body text default null, p_data jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.notifications (user_id, type, title, body, data) values (p_user, p_type, p_title, p_body, p_data)
$$;

-- Marks a payment as paid and applies its effects atomically. Called ONLY after the webhook signature and the provider API check passed.
create or replace function public.complete_payment(p_reference text, p_provider_tx_id text, p_amount_minor bigint, p_currency text, p_paid_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.payments; g uuid := gen_random_uuid(); revenue text;
begin
  select * into p from public.payments where reference = p_reference for update;
  if not found then raise exception 'unknown payment reference %', p_reference; end if;
  if p.status = 'succeeded' then return jsonb_build_object('outcome', 'already_completed'); end if;
  -- failed/abandoned/flagged payments are never revived by a later event; flagged ones wait for a human (admin tools, Phase 7)
  if p.status in ('failed', 'abandoned', 'flagged') then return jsonb_build_object('outcome', 'ignored_' || p.status); end if;

  if p.charge_amount_minor <> p_amount_minor or upper(p.charge_currency) <> upper(p_currency) then
    update public.payments set status = 'flagged', flagged_reason = format('expected %s %s, provider reported %s %s', p.charge_amount_minor, p.charge_currency, p_amount_minor, p_currency) where id = p.id;
    insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
      values (null, 'payment.flagged_mismatch', 'payment', p.id::text, jsonb_build_object('reference', p_reference, 'expected_minor', p.charge_amount_minor, 'reported_minor', p_amount_minor));
    return jsonb_build_object('outcome', 'flagged_mismatch');
  end if;

  -- Paid twice for activation (e.g. an old checkout page left open): keep the money record, book no revenue, flag for a manual refund.
  if p.purpose = 'activation' and exists (select 1 from public.payments where user_id = p.user_id and purpose = 'activation' and status = 'succeeded' and id <> p.id) then
    update public.payments set status = 'flagged', provider_tx_id = p_provider_tx_id, paid_at = p_paid_at, flagged_reason = 'duplicate_activation_payment: refund needed' where id = p.id;
    insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
      values (null, 'payment.flagged_duplicate_activation', 'payment', p.id::text, jsonb_build_object('reference', p_reference));
    return jsonb_build_object('outcome', 'flagged_duplicate_activation');
  end if;

  update public.payments set status = 'succeeded', provider_tx_id = p_provider_tx_id, paid_at = p_paid_at where id = p.id;

  revenue := case p.purpose when 'activation' then 'activation_revenue' else 'bytes_revenue' end;
  insert into public.financial_transactions (group_id, account_code, direction, amount_usd_cents, idempotency_key, ref_type, ref_id, memo) values
    (g, 'paystack_clearing', 'debit', p.usd_cents, 'payment:' || p.reference, 'payment', p.id::text, p.purpose::text),
    (g, revenue, 'credit', p.usd_cents, 'payment:' || p.reference, 'payment', p.id::text, p.purpose::text);

  if p.purpose = 'activation' then
    update public.profiles set activation_paid_at = coalesce(activation_paid_at, p_paid_at),
      verification_status = case when verification_status in ('unpaid', 'pending_payment') then 'awaiting_verification' else verification_status end
      where id = p.user_id;
    perform public.notify(p.user_id, 'activation_paid', 'Payment received', 'Your account is activated. Record your verification video to continue.');
  else
    perform public.apply_bytes_transaction(p.user_id, 'PURCHASE', p.bytes_quantity, 'purchase:' || p.reference, null, 'payment', p.id::text);
    perform public.notify(p.user_id, 'bytes_purchased', 'Bytes added', p.bytes_quantity || ' Bytes were added to your wallet.');
  end if;
  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
    values (null, 'payment.succeeded', 'payment', p.id::text, jsonb_build_object('reference', p_reference, 'purpose', p.purpose));
  return jsonb_build_object('outcome', 'completed', 'purpose', p.purpose, 'user_id', p.user_id);
end $$;

-- A user submits a validated video (the API has already measured duration, size and file type).
create or replace function public.submit_verification(p_user uuid, p_path text, p_duration_ms integer, p_size integer, p_mime text, p_consent boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare pr public.profiles; vid uuid;
begin
  if not coalesce(p_consent, false) then raise exception 'consent_required'; end if;
  select * into pr from public.profiles where id = p_user for update;
  if not found or pr.account_status <> 'active' then raise exception 'account_not_active'; end if;
  if pr.activation_paid_at is null then raise exception 'activation_required'; end if;
  if pr.verification_status not in ('awaiting_verification', 'resubmission_requested') then raise exception 'not_accepting_submissions'; end if;
  update public.user_verifications set superseded_at = now() where user_id = p_user and superseded_at is null;
  insert into public.user_verifications (user_id, video_path, video_duration_ms, video_size_bytes, video_mime, consent_given_at, status)
    values (p_user, p_path, p_duration_ms, p_size, p_mime, now(), 'pending_verification') returning id into vid;
  update public.profiles set verification_status = 'pending_verification' where id = p_user;
  perform public.notify(p_user, 'verification_submitted', 'Video received', 'Our team will review it shortly.');
  insert into public.audit_logs (actor_id, action, target_type, target_id) values (p_user, 'verification.submit', 'verification', vid::text);
  return vid;
end $$;

create or replace function public.review_verification(p_verification uuid, p_reviewer uuid, p_decision text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.user_verifications; pr public.profiles; cfg jsonb; keep_days integer; grant_tx bigint;
begin
  select * into v from public.user_verifications where id = p_verification for update;
  if not found then raise exception 'verification_not_found'; end if;
  select * into pr from public.profiles where id = v.user_id for update;
  if p_reviewer = v.user_id then raise exception 'cannot_review_own_verification'; end if;
  if p_decision in ('reject', 'request_resubmission', 'suspend') and coalesce(btrim(p_note), '') = '' then raise exception 'note_required'; end if;
  select value into cfg from public.cms_settings where key = 'retention';

  if p_decision = 'approve' then
    if v.status <> 'pending_verification' or v.superseded_at is not null then raise exception 'not_pending'; end if;
    if pr.activation_paid_at is null then raise exception 'activation_required'; end if;
    keep_days := coalesce((cfg->>'approved_days')::int, 90);
    update public.user_verifications set status = 'approved', reviewer_id = p_reviewer, reviewer_note = p_note, reviewed_at = now(),
      retention_delete_after = now() + make_interval(days => keep_days) where id = v.id;
    update public.profiles set verification_status = 'approved', verified_at = now() where id = v.user_id;
    grant_tx := public.apply_bytes_transaction(v.user_id, 'FREE_SIGNUP_GRANT', coalesce((select (value->>'free_grant')::int from public.cms_settings where key = 'bytes_rules'), 10),
      'free_signup_grant:' || v.user_id, 'Welcome grant', 'verification', v.id::text);
    perform public.notify(v.user_id, 'verification_approved', 'You are verified', 'Your verified badge is live and your free Bytes were added.');
  elsif p_decision = 'reject' then
    if v.status <> 'pending_verification' or v.superseded_at is not null then raise exception 'not_pending'; end if;
    keep_days := coalesce((cfg->>'rejected_days')::int, 30);
    update public.user_verifications set status = 'rejected', reviewer_id = p_reviewer, reviewer_note = p_note, reviewed_at = now(),
      retention_delete_after = now() + make_interval(days => keep_days) where id = v.id;
    update public.profiles set verification_status = 'rejected' where id = v.user_id;
    perform public.notify(v.user_id, 'verification_rejected', 'Verification not approved', p_note);
  elsif p_decision = 'request_resubmission' then
    if v.status <> 'pending_verification' or v.superseded_at is not null then raise exception 'not_pending'; end if;
    keep_days := coalesce((cfg->>'rejected_days')::int, 30);
    update public.user_verifications set status = 'resubmission_requested', reviewer_id = p_reviewer, reviewer_note = p_note, reviewed_at = now(),
      retention_delete_after = now() + make_interval(days => keep_days) where id = v.id;
    update public.profiles set verification_status = 'resubmission_requested' where id = v.user_id;
    perform public.notify(v.user_id, 'verification_resubmit', 'Please record your video again', p_note);
  elsif p_decision = 'suspend' then
    update public.profiles set account_status = 'suspended' where id = v.user_id;
  elsif p_decision = 'reinstate' then
    update public.profiles set account_status = 'active' where id = v.user_id and account_status = 'suspended';
  else
    raise exception 'unknown_decision';
  end if;
  insert into public.audit_logs (actor_id, action, target_type, target_id, metadata)
    values (p_reviewer, 'verification.' || p_decision, 'verification', v.id::text, jsonb_build_object('user_id', v.user_id, 'note', p_note));
  return jsonb_build_object('decision', p_decision, 'user_id', v.user_id);
end $$;

-- None of these may be called by browsers through PostgREST /rpc.
revoke execute on function public.apply_bytes_transaction(uuid, public.bytes_tx_type, integer, text, text, text, text, uuid, bigint) from public, anon, authenticated;
revoke execute on function public.notify(uuid, text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.complete_payment(text, text, bigint, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.submit_verification(uuid, text, integer, integer, text, boolean) from public, anon, authenticated;
revoke execute on function public.review_verification(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.apply_bytes_transaction(uuid, public.bytes_tx_type, integer, text, text, text, text, uuid, bigint) to service_role;
grant execute on function public.notify(uuid, text, text, text, jsonb) to service_role;
grant execute on function public.complete_payment(text, text, bigint, text, timestamptz) to service_role;
grant execute on function public.submit_verification(uuid, text, integer, integer, text, boolean) to service_role;
grant execute on function public.review_verification(uuid, uuid, text, text) to service_role;

-- Private bucket for identity videos (D5/D6): no public access, 25 MB cap, video types only. Reached only via signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('verification-videos', 'verification-videos', false, 26214400, array['video/webm', 'video/mp4', 'video/quicktime'])
on conflict (id) do nothing;

-- Per-user wallet totals for the dashboard. security_invoker: the caller's RLS applies, so users only ever see their own row.
create view public.bytes_wallet_summary with (security_invoker = true) as
select w.user_id,
       w.balance,
       coalesce(sum(t.amount) filter (where t.type = 'FREE_SIGNUP_GRANT'), 0)::int as free_received,
       coalesce(sum(t.amount) filter (where t.type = 'PURCHASE'), 0)::int as purchased,
       coalesce(-sum(t.amount) filter (where t.type = 'SPEND'), 0)::int as used
from public.bytes_wallets w left join public.bytes_transactions t on t.user_id = w.user_id
group by w.user_id, w.balance;
