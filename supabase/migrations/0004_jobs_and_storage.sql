-- Phase 2: jobs, job skills, avatar storage. Backward compatible: adds objects only.
create type public.job_status as enum ('draft', 'published', 'paused', 'closed', 'under_review', 'removed');

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  employer_id uuid not null references public.profiles(id) on delete restrict,
  title text not null check (char_length(title) between 10 and 120),
  description text not null check (char_length(description) between 50 and 8000),
  category_id uuid not null references public.categories(id),
  -- Fixed price only, integer USD cents (Rule 1 and 4): $5 .. $100,000
  budget_usd_cents integer not null check (budget_usd_cents between 500 and 10000000),
  experience_level text not null check (experience_level in ('entry', 'intermediate', 'expert')),
  country_preference char(2) check (country_preference is null or country_preference = upper(country_preference)),
  deadline date,
  positions smallint not null default 1 check (positions between 1 and 50),
  status public.job_status not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector generated always as (
    to_tsvector('english', coalesce(title, '') || ' ' || coalesce(description, ''))
  ) stored
);
create trigger jobs_updated before update on public.jobs for each row execute function public.set_updated_at();
create index jobs_status_published_idx on public.jobs(status, published_at desc);
create index jobs_employer_idx on public.jobs(employer_id, created_at desc);
create index jobs_category_idx on public.jobs(category_id);
create index jobs_search_idx on public.jobs using gin(search);

create table public.job_skills (
  job_id uuid not null references public.jobs(id) on delete cascade,
  skill text not null check (char_length(skill) between 1 and 40),
  primary key (job_id, skill)
);
create index job_skills_skill_idx on public.job_skills(lower(skill));
create index freelancer_skills_skill_idx on public.freelancer_skills(lower(skill));

alter table public.jobs enable row level security;
alter table public.job_skills enable row level security;

-- Public can read published jobs only. Owners manage their own; moderators read everything.
create policy jobs_public_read on public.jobs for select using (status = 'published');
create policy jobs_owner_read on public.jobs for select using (employer_id = auth.uid());
create policy jobs_moderator_read on public.jobs for select using (public.has_staff_permission('moderate_jobs'));
create policy jobs_owner_insert on public.jobs for insert
  with check (employer_id = auth.uid() and status in ('draft', 'published') and public.has_role(auth.uid(), 'employer'));
create policy jobs_owner_update on public.jobs for update using (employer_id = auth.uid()) with check (employer_id = auth.uid());

create policy job_skills_public_read on public.job_skills for select
  using (exists (select 1 from public.jobs j where j.id = job_id and j.status = 'published'));
create policy job_skills_owner_all on public.job_skills for all
  using (exists (select 1 from public.jobs j where j.id = job_id and j.employer_id = auth.uid()))
  with check (exists (select 1 from public.jobs j where j.id = job_id and j.employer_id = auth.uid()));

-- Owners cannot move a job into moderation states or publish while unverified (defence in depth; API also checks).
create or replace function public.guard_job_transitions() returns trigger
language plpgsql security definer set search_path = public as $$
declare v public.verification_status;
begin
  if auth.uid() is null or public.is_admin() or public.has_staff_permission('moderate_jobs') then return new; end if;
  if tg_op = 'UPDATE' and new.employer_id is distinct from old.employer_id then
    raise exception 'Job owner cannot be changed.' using errcode = '42501';
  end if;
  if new.status in ('under_review', 'removed') and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    raise exception 'Only moderators can set this status.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.status in ('under_review', 'removed') then
    raise exception 'This job is under moderation and cannot be changed by its owner.' using errcode = '42501';
  end if;
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    select verification_status into v from public.profiles where id = new.employer_id;
    if v is distinct from 'approved' then
      raise exception 'Your account must be verified before you can publish jobs.' using errcode = '42501';
    end if;
    new.published_at = coalesce(new.published_at, now());
  end if;
  return new;
end $$;
create trigger jobs_guard before insert or update on public.jobs
  for each row execute function public.guard_job_transitions();

-- Avatars: public-read bucket. Writes happen only through the API (service role) after server-side validation.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
