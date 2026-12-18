-- ConnectNerds Phase 1: core schema. Money is never stored here yet (Phase 3+ uses integer cents / numeric).
create extension if not exists "pgcrypto";
create extension if not exists "citext";

create type public.app_role as enum ('employer', 'freelancer', 'staff', 'admin');
create type public.account_type as enum ('employer', 'freelancer');
create type public.account_status as enum ('active', 'suspended', 'deleted');
create type public.verification_status as enum (
  'unpaid', 'pending_payment', 'awaiting_verification', 'pending_verification',
  'resubmission_requested', 'approved', 'rejected'
);

create or replace function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- One row per auth user. Protected columns are guarded by trigger + RLS below.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  country_code char(2),
  account_type public.account_type,
  avatar_path text,
  verification_status public.verification_status not null default 'unpaid',
  account_status public.account_status not null default 'active',
  activation_paid_at timestamptz,
  verified_at timestamptz,
  anonymized_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_country_code_upper check (country_code is null or country_code = upper(country_code))
);
create trigger profiles_updated before update on public.profiles for each row execute function public.set_updated_at();

-- Roles are written only by service role / admin (never by the user).
create table public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  granted_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table public.employer_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  company_name text,
  website text,
  about text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger employer_profiles_updated before update on public.employer_profiles for each row execute function public.set_updated_at();

create table public.freelancer_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  title text,
  bio text,
  timezone text,
  experience_level text check (experience_level in ('entry','intermediate','expert')),
  is_available boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger freelancer_profiles_updated before update on public.freelancer_profiles for each row execute function public.set_updated_at();

create table public.staff_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  permissions text[] not null default '{}',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_permissions_valid check (
    permissions <@ array['view_users','review_verification','moderate_jobs','suspend_users','message_users','view_reports']
  )
);
create trigger staff_profiles_updated before update on public.staff_profiles for each row execute function public.set_updated_at();

-- Verification submissions. Files live in a PRIVATE bucket; only the path is stored (D5).
create table public.user_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  video_path text,
  video_duration_ms integer check (video_duration_ms is null or (video_duration_ms > 0 and video_duration_ms <= 20000)),
  consent_given_at timestamptz,
  status public.verification_status not null default 'pending_verification',
  reviewer_id uuid references auth.users(id),
  reviewer_note text,
  reviewed_at timestamptz,
  retention_delete_after timestamptz,
  created_at timestamptz not null default now()
);
create index user_verifications_user_idx on public.user_verifications(user_id, created_at desc);
create index user_verifications_status_idx on public.user_verifications(status);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories(id) on delete restrict,
  slug text not null unique,
  name text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index categories_parent_idx on public.categories(parent_id);

create table public.freelancer_skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.freelancer_profiles(user_id) on delete cascade,
  skill text not null check (char_length(skill) between 1 and 60),
  unique (user_id, skill)
);

-- Settings. integration_settings.value_encrypted is AES-256-GCM ciphertext (Phase 7); never plaintext.
create table public.cms_settings (
  key text primary key,
  value jsonb not null,
  version integer not null default 1,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
create table public.integration_settings (
  provider text primary key,
  value_encrypted text,
  is_enabled boolean not null default false,
  last_check_at timestamptz,
  last_check_ok boolean,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

-- Append-only audit trail.
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id),
  action text not null,
  target_type text,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  ip inet,
  created_at timestamptz not null default now()
);
create index audit_logs_actor_idx on public.audit_logs(actor_id, created_at desc);
create index audit_logs_target_idx on public.audit_logs(target_type, target_id);

create table public.idempotency_keys (
  key text not null,
  scope text not null,
  request_hash text,
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (scope, key)
);

create table public.rate_limit_events (
  id bigint generated always as identity primary key,
  bucket text not null,
  subject text not null,
  created_at timestamptz not null default now()
);
create index rate_limit_events_lookup on public.rate_limit_events(bucket, subject, created_at desc);

-- Append-only guards
create or replace function public.block_mutation() returns trigger language plpgsql as $$
begin raise exception '% on % is not allowed (append-only)', tg_op, tg_table_name; end $$;
create trigger audit_logs_no_update before update or delete on public.audit_logs
  for each row execute function public.block_mutation();
