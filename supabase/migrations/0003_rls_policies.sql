-- RLS on EVERY table. Default is deny; service role bypasses RLS and is used only server-side.
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.employer_profiles enable row level security;
alter table public.freelancer_profiles enable row level security;
alter table public.staff_profiles enable row level security;
alter table public.user_verifications enable row level security;
alter table public.categories enable row level security;
alter table public.freelancer_skills enable row level security;
alter table public.cms_settings enable row level security;
alter table public.integration_settings enable row level security;
alter table public.audit_logs enable row level security;
alter table public.idempotency_keys enable row level security;
alter table public.rate_limit_events enable row level security;

-- profiles: owner reads/updates own (protected columns guarded by trigger); staff with view_users may read.
create policy profiles_select_own on public.profiles for select using (id = auth.uid());
create policy profiles_select_staff on public.profiles for select using (public.has_staff_permission('view_users'));
create policy profiles_update_own on public.profiles for update using (id = auth.uid() and account_status = 'active') with check (id = auth.uid());
-- no INSERT/DELETE policy: rows are created by the signup trigger and removed via admin anonymization.

-- user_roles: users may see their own roles; only service role writes (no write policies).
create policy user_roles_select_own on public.user_roles for select using (user_id = auth.uid());
create policy user_roles_select_admin on public.user_roles for select using (public.is_admin());

create policy employer_profiles_own on public.employer_profiles for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy freelancer_profiles_own on public.freelancer_profiles for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy staff_profiles_select_own on public.staff_profiles for select using (user_id = auth.uid());
create policy staff_profiles_admin_all on public.staff_profiles for all using (public.is_admin()) with check (public.is_admin());

create policy freelancer_skills_own on public.freelancer_skills for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Verification: owner can read own and insert a new pending submission; reviewers read all. Decisions only via service role.
create policy verifications_select_own on public.user_verifications for select using (user_id = auth.uid());
create policy verifications_select_reviewer on public.user_verifications for select using (public.has_staff_permission('review_verification'));
create policy verifications_insert_own on public.user_verifications for insert
  with check (user_id = auth.uid() and status = 'pending_verification' and reviewer_id is null and reviewed_at is null);

-- categories: public read of active rows; admin manages.
create policy categories_public_read on public.categories for select using (is_active);
create policy categories_admin_write on public.categories for all using (public.is_admin()) with check (public.is_admin());

-- Settings and operational tables: admin only (no policy = nobody else). Secrets are never readable by clients.
create policy cms_settings_admin on public.cms_settings for all using (public.is_admin()) with check (public.is_admin());
create policy audit_logs_admin_read on public.audit_logs for select using (public.is_admin());
-- integration_settings, idempotency_keys, rate_limit_events: service role only (RLS on, no policies).
