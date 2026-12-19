-- Role helpers (security definer so RLS policies can call them without recursion).
create or replace function public.has_role(uid uuid, r public.app_role) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = uid and role = r)
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(auth.uid(), 'admin')
$$;

create or replace function public.has_staff_permission(perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.staff_profiles sp
    join public.user_roles ur on ur.user_id = sp.user_id and ur.role = 'staff'
    where sp.user_id = auth.uid() and perm = any (sp.permissions)
  )
$$;

-- New signup: create profile + role. Only 'employer' or 'freelancer' can ever be self-selected.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  t text := lower(coalesce(new.raw_user_meta_data->>'account_type', ''));
  cc text := upper(nullif(new.raw_user_meta_data->>'country_code', ''));
begin
  if t not in ('employer', 'freelancer') then
    -- Admin/staff are created only through the bootstrap script / admin tools, which insert roles directly.
    return new;
  end if;
  insert into public.profiles (id, full_name, country_code, account_type)
  values (new.id, nullif(left(new.raw_user_meta_data->>'full_name', 120), ''), case when char_length(cc) = 2 then cc end, t::public.account_type);
  insert into public.user_roles (user_id, role) values (new.id, t::public.app_role);
  if t = 'employer' then insert into public.employer_profiles (user_id) values (new.id);
  else insert into public.freelancer_profiles (user_id) values (new.id); end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users must never change their own protected profile columns (verification, status, type, payment/verified timestamps).
create or replace function public.guard_profile_protected_columns() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Service role / SQL editor (no JWT subject) and admins may change anything.
  if auth.uid() is null or public.is_admin() then return new; end if;
  if new.verification_status is distinct from old.verification_status
     or new.account_status is distinct from old.account_status
     or new.account_type is distinct from old.account_type
     or new.activation_paid_at is distinct from old.activation_paid_at
     or new.verified_at is distinct from old.verified_at
     or new.anonymized_at is distinct from old.anonymized_at
     or new.id is distinct from old.id then
    raise exception 'Protected profile fields can only be changed by the platform.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_protected_columns();
