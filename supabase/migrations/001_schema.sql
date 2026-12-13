-- =====================================================================
-- LocalLink database schema (Supabase / PostgreSQL)
-- Run this whole file once in Supabase: Dashboard -> SQL Editor -> New query.
-- It is safe to run on a brand-new project. Then run 002_seed.sql.
-- =====================================================================

-- gen_random_uuid() is built into PostgreSQL 13+, no extension needed.

-- ---------------------------------------------------------------------
-- Helper: admins (only editable from the SQL editor / service role)
-- ---------------------------------------------------------------------
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
-- no policies: nobody can read or write this table through the public API

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- Profiles: public display name only. No email or private data stored.
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  name text;
begin
  name := coalesce(
    new.raw_user_meta_data->>'user_name',
    new.raw_user_meta_data->>'preferred_username',
    'member'
  );
  name := left(regexp_replace(name, '[^[:alnum:]_ .-]', '', 'g'), 40);
  if name is null or name = '' then name := 'member'; end if;
  insert into public.profiles (id, display_name) values (new.id, name)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Account suspensions (30 days by default). Enforced in triggers below.
-- ---------------------------------------------------------------------
create table if not exists public.suspensions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null default now() + interval '30 days',
  automatic boolean not null default false,
  lifted boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists suspensions_user_idx on public.suspensions(user_id, ends_at);
alter table public.suspensions enable row level security;

create or replace function public.is_suspended(uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.suspensions
    where user_id = uid and not lifted and now() between starts_at and ends_at
  );
$$;

-- Called at the start of every write made by a signed-in visitor.
create or replace function public.assert_can_contribute()
returns void language plpgsql stable security definer set search_path = public as $$
declare
  until_ts timestamptz;
begin
  if auth.uid() is null then
    raise exception 'AUTH_REQUIRED' using errcode = 'P0001';
  end if;
  select max(ends_at) into until_ts from public.suspensions
    where user_id = auth.uid() and not lifted and now() between starts_at and ends_at;
  if until_ts is not null then
    raise exception 'SUSPENDED:%', to_char(until_ts at time zone 'UTC', 'YYYY-MM-DD') using errcode = 'P0001';
  end if;
end $$;

-- True when the current request comes from a normal visitor (anon or signed in)
-- rather than the SQL editor, the service role (monthly job) or an admin.
create or replace function public.is_public_client()
returns boolean language sql stable as $$
  select current_user in ('anon', 'authenticated') and not public.is_admin();
$$;

create or replace function public.request_role()
returns text language sql stable as $$
  select coalesce(nullif(auth.jwt()->>'role', ''), 'sql_editor');
$$;

-- ---------------------------------------------------------------------
-- Text checks shared by all user-written content
-- ---------------------------------------------------------------------
create or replace function public.normalize_key(t text)
returns text language sql immutable as $$
  select nullif(regexp_replace(lower(coalesce(t, '')), '[^[:alnum:]]+', '', 'g'), '');
$$;

create or replace function public.normalize_url(u text)
returns text language sql immutable as $$
  select nullif(
    regexp_replace(
      regexp_replace(
        regexp_replace(lower(trim(coalesce(u, ''))), '^https?://(www\.)?', ''),
        '#.*$', ''),
      '/+$', ''),
    '');
$$;

create or replace function public.valid_url(u text)
returns boolean language sql immutable as $$
  select u is null or u = '' or (
    char_length(u) <= 500
    and u ~* '^https?://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:[0-9]+)?(/[^[:space:]]*)?$'
  );
$$;

-- Returns a short reason code when text looks like spam, otherwise null.
-- Only high-confidence signals are used, to avoid blocking honest people.
create or replace function public.spam_reason(t text)
returns text language plpgsql immutable as $$
declare
  link_count int;
begin
  if t is null then return null; end if;
  link_count := (char_length(t) - char_length(replace(lower(t), 'http', ''))) / 4;
  if link_count > 3 then return 'too_many_links'; end if;
  if t ~* '(casino|sports ?betting|viagra|cialis|porn|xxx|escort service|crypto ?(giveaway|airdrop|doubl)|bitcoin doubl|forex signal|payday loan|guaranteed (income|profit)|earn \$?[0-9]+[ ,]*(per|a|every) (day|hour))' then
    return 'spam_keywords';
  end if;
  if t ~ '(.)\1{11,}' then return 'repeated_characters'; end if;
  return null;
end $$;

-- Detects private contact details pasted into free text (email / phone).
create or replace function public.has_personal_contact(t text)
returns boolean language plpgsql immutable as $$
declare
  m text[];
begin
  if t is null then return false; end if;
  if t ~* '[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}' then return true; end if;
  for m in select regexp_matches(t, '\+?[0-9][0-9 ().-]{6,}[0-9]', 'g') loop
    if char_length(regexp_replace(m[1], '[^0-9]', '', 'g')) >= 9 then return true; end if;
  end loop;
  return false;
end $$;

create or replace function public.check_text(label text, t text, min_len int, max_len int, allow_contact boolean default false)
returns void language plpgsql immutable as $$
declare
  reason text;
begin
  if t is null or char_length(trim(t)) < min_len then
    raise exception 'TOO_SHORT:%', label using errcode = 'P0001';
  end if;
  if char_length(t) > max_len then
    raise exception 'TOO_LONG:%', label using errcode = 'P0001';
  end if;
  reason := public.spam_reason(t);
  if reason is not null then
    raise exception 'SPAM:%', reason using errcode = 'P0001';
  end if;
  if not allow_contact and public.has_personal_contact(t) then
    raise exception 'PERSONAL_INFO:%', label using errcode = 'P0001';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Categories
-- ---------------------------------------------------------------------
create table if not exists public.categories (
  slug text primary key,
  color text not null,
  sort int not null default 0
);
alter table public.categories enable row level security;

insert into public.categories (slug, color, sort) values
  ('internship',         '#2563eb', 1),
  ('research',           '#7c3aed', 2),
  ('volunteering',       '#059669', 3),
  ('scholarship',        '#d97706', 4),
  ('competition',        '#dc2626', 5),
  ('education_program',  '#0891b2', 6),
  ('tutoring',           '#4f46e5', 7),
  ('community_resource', '#0d9488', 8),
  ('support_service',    '#be185d', 9),
  ('event',              '#ca8a04', 10)
on conflict (slug) do update set color = excluded.color, sort = excluded.sort;

-- ---------------------------------------------------------------------
-- Organizations
-- ---------------------------------------------------------------------
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  services text[] not null default '{}',
  get_involved text,
  website_url text,
  source_url text,
  contact_email text,
  contact_phone text,
  address_public text,
  city text,
  region text,
  postal_code text,
  country_code char(2),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  location_precision text not null default 'city' check (location_precision in ('exact','approximate','city','country')),
  language text not null default 'en',
  source_type text not null default 'people_sent' check (source_type in ('ai_found','people_sent')),
  verification_status text not null default 'people_sent' check (verification_status in ('verified','people_sent','unverified','needs_review')),
  last_checked_at timestamptz,
  check_failures int not null default 0,
  name_key text,
  url_key text,
  hidden boolean not null default false,
  submitted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists organizations_name_key_idx on public.organizations(name_key, country_code);
create index if not exists organizations_url_key_idx on public.organizations(url_key);
alter table public.organizations enable row level security;

-- ---------------------------------------------------------------------
-- Resources / opportunities
-- ---------------------------------------------------------------------
create table if not exists public.resources (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null,
  category text not null references public.categories(slug),
  organization_id uuid references public.organizations(id) on delete set null,
  country_code char(2),
  region text,
  city text,
  postal_code text,
  address_public text,
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  location_precision text not null default 'city' check (location_precision in ('exact','approximate','city','country')),
  mode text not null default 'in_person' check (mode in ('in_person','remote','hybrid')),
  eligibility text,
  min_age int check (min_age between 0 and 120),
  max_age int check (max_age between 0 and 120),
  education_levels text[] not null default '{}',
  cost_type text not null default 'unknown' check (cost_type in ('free','paid','varies','unknown')),
  cost_amount numeric(12,2) check (cost_amount >= 0),
  cost_currency char(3),
  deadline date,
  availability text not null default 'unknown' check (availability in ('open','rolling','ongoing','closed','unknown')),
  website_url text,
  source_url text,
  contact_email text,
  contact_phone text,
  details text,
  language text not null default 'en',
  source_type text not null default 'people_sent' check (source_type in ('ai_found','people_sent')),
  verification_status text not null default 'people_sent' check (verification_status in ('verified','people_sent','unverified','needs_review')),
  last_checked_at timestamptz,
  check_failures int not null default 0,
  is_expired boolean not null default false,
  review_count int not null default 0,
  recommendation_count int not null default 0,
  report_count int not null default 0,
  title_key text,
  url_key text,
  hidden boolean not null default false,
  submitted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (min_age is null or max_age is null or min_age <= max_age),
  check (education_levels <@ array['primary','secondary','undergraduate','graduate','adult']::text[])
);
create index if not exists resources_category_idx on public.resources(category);
create index if not exists resources_country_idx on public.resources(country_code);
create index if not exists resources_org_idx on public.resources(organization_id);
create index if not exists resources_title_key_idx on public.resources(title_key, country_code);
create index if not exists resources_url_key_idx on public.resources(url_key);
create index if not exists resources_submitter_idx on public.resources(submitted_by, created_at);
create index if not exists resources_deadline_idx on public.resources(deadline);
alter table public.resources enable row level security;

-- ---------------------------------------------------------------------
-- Community needs ("What's missing?")
-- ---------------------------------------------------------------------
create table if not exists public.community_needs (
  id uuid primary key default gen_random_uuid(),
  need_type text not null check (need_type in ('missing_resource','unmet_need','initiative','neighborhood_idea')),
  title text not null,
  description text not null,
  category text references public.categories(slug),
  country_code char(2) not null,
  region text,
  city text not null,
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  language text not null default 'en',
  support_count int not null default 0,
  response_count int not null default 0,
  hidden boolean not null default false,
  user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists needs_user_idx on public.community_needs(user_id, created_at);
alter table public.community_needs enable row level security;

create table if not exists public.need_supports (
  need_id uuid not null references public.community_needs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (need_id, user_id)
);
alter table public.need_supports enable row level security;

create table if not exists public.need_responses (
  id uuid primary key default gen_random_uuid(),
  need_id uuid not null references public.community_needs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  link_url text,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists need_responses_need_idx on public.need_responses(need_id);
alter table public.need_responses enable row level security;

-- ---------------------------------------------------------------------
-- Community reviews (one per account per resource, enforced by UNIQUE)
-- ---------------------------------------------------------------------
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references public.resources(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  experience text not null default 'other' check (experience in ('applied','participated','visited','other')),
  body text not null,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reviews_one_per_user unique (resource_id, user_id)
);
create index if not exists reviews_resource_idx on public.reviews(resource_id);
alter table public.reviews enable row level security;

-- Community recommendations ("I recommend this"). Never changes status.
create table if not exists public.recommendations (
  resource_id uuid not null references public.resources(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (resource_id, user_id)
);
alter table public.recommendations enable row level security;

-- ---------------------------------------------------------------------
-- Reports, corrections, verification evidence, revisions, update runs
-- ---------------------------------------------------------------------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('resource','organization','review','need','need_response')),
  target_id uuid not null,
  reason text not null check (reason in ('spam','misleading','outdated','personal_info','inappropriate','other')),
  details text check (details is null or char_length(details) <= 1000),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  created_at timestamptz not null default now(),
  constraint reports_one_per_user unique (target_type, target_id, reporter_id)
);
create index if not exists reports_target_idx on public.reports(target_type, target_id);
alter table public.reports enable row level security;

create table if not exists public.corrections (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references public.resources(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  field text not null check (field in ('title','description','location','eligibility','cost','deadline','website','contact','availability','other')),
  suggested_value text not null,
  source_url text,
  status text not null default 'open' check (status in ('open','applied','rejected')),
  created_at timestamptz not null default now()
);
create index if not exists corrections_resource_idx on public.corrections(resource_id);
alter table public.corrections enable row level security;

create table if not exists public.verification_evidence (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references public.resources(id) on delete cascade,
  status_set text not null check (status_set in ('verified','people_sent','unverified','needs_review')),
  evidence_url text,
  note text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists evidence_resource_idx on public.verification_evidence(resource_id);
alter table public.verification_evidence enable row level security;

create table if not exists public.revisions (
  id bigint generated always as identity primary key,
  table_name text not null,
  record_id uuid not null,
  change_type text not null,
  changed_by uuid,
  changed_via text not null,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists revisions_record_idx on public.revisions(table_name, record_id);
alter table public.revisions enable row level security;

create table if not exists public.update_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running','success','partial','failed')),
  summary jsonb not null default '{}'::jsonb
);
alter table public.update_runs enable row level security;

-- =====================================================================
-- Triggers
-- =====================================================================

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Rate limit across everything a person can create.
create or replace function public.recent_contribution_count(uid uuid, window_size interval)
returns int language sql stable security definer set search_path = public as $$
  select
    (select count(*) from public.resources where submitted_by = uid and created_at > now() - window_size)::int
  + (select count(*) from public.organizations where submitted_by = uid and created_at > now() - window_size)::int
  + (select count(*) from public.community_needs where user_id = uid and created_at > now() - window_size)::int;
$$;

create or replace function public.assert_contribution_rate()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if public.recent_contribution_count(auth.uid(), interval '1 hour') >= 5 then
    raise exception 'RATE_LIMIT:hour' using errcode = 'P0001';
  end if;
  if public.recent_contribution_count(auth.uid(), interval '1 day') >= 20 then
    raise exception 'RATE_LIMIT:day' using errcode = 'P0001';
  end if;
end $$;

-- Duplicate lookups ignore RLS so hidden duplicates are still caught.
create or replace function public.find_duplicate_resource(p_title_key text, p_url_key text, p_country text, p_city text, p_category text, p_exclude uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.resources r
  where r.id is distinct from p_exclude
    and (
      (r.title_key = p_title_key and r.country_code is not distinct from p_country
        and public.normalize_key(r.city) is not distinct from public.normalize_key(p_city))
      or (p_url_key is not null and r.url_key = p_url_key and r.category = p_category
        and public.normalize_key(r.city) is not distinct from public.normalize_key(p_city))
    )
  limit 1;
$$;

create or replace function public.find_duplicate_org(p_name_key text, p_url_key text, p_country text, p_exclude uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.organizations o
  where o.id is distinct from p_exclude
    and ((o.name_key = p_name_key and o.country_code is not distinct from p_country)
      or (p_url_key is not null and o.url_key = p_url_key))
  limit 1;
$$;

-- ---------------- resources ----------------
create or replace function public.resources_before_write()
returns trigger language plpgsql set search_path = public as $$
declare
  dup uuid;
begin
  new.title := trim(new.title);
  new.website_url := nullif(trim(new.website_url), '');
  new.source_url := nullif(trim(new.source_url), '');
  new.contact_email := nullif(trim(new.contact_email), '');
  new.contact_phone := nullif(trim(new.contact_phone), '');
  new.title_key := public.normalize_key(new.title);
  new.url_key := public.normalize_url(coalesce(new.website_url, new.source_url));
  if new.lat is not null then new.lat := round(new.lat::numeric, 5); end if;
  if new.lng is not null then new.lng := round(new.lng::numeric, 5); end if;
  if new.cost_currency is not null then new.cost_currency := upper(new.cost_currency); end if;
  if new.country_code is not null then new.country_code := upper(new.country_code); end if;

  if not public.is_public_client() then
    return new;  -- SQL editor, service role (monthly job) or admin
  end if;

  perform public.assert_can_contribute();

  if tg_op = 'INSERT' then
    perform public.assert_contribution_rate();
    new.source_type := 'people_sent';
    new.verification_status := 'people_sent';
    new.submitted_by := auth.uid();
    new.hidden := false;
    new.is_expired := false;
    new.review_count := 0;
    new.recommendation_count := 0;
    new.report_count := 0;
    new.check_failures := 0;
    new.last_checked_at := null;
    new.created_at := now();
  else
    -- owners may edit descriptive fields only
    new.source_type := old.source_type;
    new.verification_status := old.verification_status;
    new.submitted_by := old.submitted_by;
    new.hidden := old.hidden;
    new.is_expired := old.is_expired;
    new.review_count := old.review_count;
    new.recommendation_count := old.recommendation_count;
    new.report_count := old.report_count;
    new.check_failures := old.check_failures;
    new.last_checked_at := old.last_checked_at;
    new.created_at := old.created_at;
  end if;

  perform public.check_text('title', new.title, 4, 160);
  if new.title = upper(new.title) and char_length(regexp_replace(new.title, '[^[:alpha:]]', '', 'g')) > 15 then
    raise exception 'SPAM:all_caps' using errcode = 'P0001';
  end if;
  perform public.check_text('description', new.description, 20, 3000);
  if new.details is not null and new.details <> '' then perform public.check_text('details', new.details, 0, 3000); end if;
  if new.eligibility is not null and new.eligibility <> '' then perform public.check_text('eligibility', new.eligibility, 0, 1000); end if;
  if new.address_public is not null and char_length(new.address_public) > 300 then
    raise exception 'TOO_LONG:address' using errcode = 'P0001';
  end if;
  if new.website_url is null and new.source_url is null then
    raise exception 'URL_REQUIRED' using errcode = 'P0001';
  end if;
  if not public.valid_url(new.website_url) or not public.valid_url(new.source_url) then
    raise exception 'INVALID_URL' using errcode = 'P0001';
  end if;
  if new.contact_email is not null and new.contact_email <> ''
     and new.contact_email !~* '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' then
    raise exception 'INVALID_EMAIL' using errcode = 'P0001';
  end if;
  if new.contact_phone is not null and new.contact_phone <> ''
     and new.contact_phone !~ '^\+?[0-9 ().-]{6,25}$' then
    raise exception 'INVALID_PHONE' using errcode = 'P0001';
  end if;
  if new.mode <> 'remote' and (new.lat is null or new.lng is null) then
    raise exception 'LOCATION_REQUIRED' using errcode = 'P0001';
  end if;
  if new.country_code is null then
    raise exception 'COUNTRY_REQUIRED' using errcode = 'P0001';
  end if;

  dup := public.find_duplicate_resource(new.title_key, new.url_key, new.country_code, new.city, new.category, new.id);
  if dup is not null then
    raise exception 'DUPLICATE:%', dup using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists resources_before_write on public.resources;
create trigger resources_before_write before insert or update on public.resources
  for each row execute function public.resources_before_write();
drop trigger if exists resources_touch on public.resources;
create trigger resources_touch before update on public.resources
  for each row execute function public.touch_updated_at();

-- ---------------- organizations ----------------
create or replace function public.organizations_before_write()
returns trigger language plpgsql set search_path = public as $$
declare
  dup uuid;
  s text;
begin
  new.name := trim(new.name);
  new.website_url := nullif(trim(new.website_url), '');
  new.source_url := nullif(trim(new.source_url), '');
  new.contact_email := nullif(trim(new.contact_email), '');
  new.contact_phone := nullif(trim(new.contact_phone), '');
  new.name_key := public.normalize_key(new.name);
  new.url_key := public.normalize_url(coalesce(new.website_url, new.source_url));
  if new.lat is not null then new.lat := round(new.lat::numeric, 5); end if;
  if new.lng is not null then new.lng := round(new.lng::numeric, 5); end if;
  if new.country_code is not null then new.country_code := upper(new.country_code); end if;

  if not public.is_public_client() then
    return new;
  end if;

  perform public.assert_can_contribute();
  if tg_op = 'INSERT' then
    perform public.assert_contribution_rate();
    new.source_type := 'people_sent';
    new.verification_status := 'people_sent';
    new.submitted_by := auth.uid();
    new.hidden := false;
    new.check_failures := 0;
    new.last_checked_at := null;
    new.created_at := now();
  else
    new.source_type := old.source_type;
    new.verification_status := old.verification_status;
    new.submitted_by := old.submitted_by;
    new.hidden := old.hidden;
    new.check_failures := old.check_failures;
    new.last_checked_at := old.last_checked_at;
    new.created_at := old.created_at;
  end if;

  perform public.check_text('name', new.name, 2, 160);
  perform public.check_text('description', new.description, 20, 3000);
  if new.get_involved is not null and new.get_involved <> '' then perform public.check_text('details', new.get_involved, 0, 2000); end if;
  if array_length(new.services, 1) > 20 then raise exception 'TOO_LONG:services' using errcode = 'P0001'; end if;
  foreach s in array new.services loop
    perform public.check_text('services', s, 1, 120);
  end loop;
  if new.website_url is null and new.source_url is null then
    raise exception 'URL_REQUIRED' using errcode = 'P0001';
  end if;
  if not public.valid_url(new.website_url) or not public.valid_url(new.source_url) then
    raise exception 'INVALID_URL' using errcode = 'P0001';
  end if;
  if new.contact_email is not null and new.contact_email <> ''
     and new.contact_email !~* '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' then
    raise exception 'INVALID_EMAIL' using errcode = 'P0001';
  end if;
  if new.contact_phone is not null and new.contact_phone <> ''
     and new.contact_phone !~ '^\+?[0-9 ().-]{6,25}$' then
    raise exception 'INVALID_PHONE' using errcode = 'P0001';
  end if;
  if new.country_code is null then
    raise exception 'COUNTRY_REQUIRED' using errcode = 'P0001';
  end if;
  dup := public.find_duplicate_org(new.name_key, new.url_key, new.country_code, new.id);
  if dup is not null then
    raise exception 'DUPLICATE_ORG:%', dup using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists organizations_before_write on public.organizations;
create trigger organizations_before_write before insert or update on public.organizations
  for each row execute function public.organizations_before_write();
drop trigger if exists organizations_touch on public.organizations;
create trigger organizations_touch before update on public.organizations
  for each row execute function public.touch_updated_at();

-- ---------------- community needs ----------------
create or replace function public.needs_before_write()
returns trigger language plpgsql set search_path = public as $$
begin
  new.title := trim(new.title);
  if new.lat is not null then new.lat := round(new.lat::numeric, 3); end if;  -- ~100 m, never exact
  if new.lng is not null then new.lng := round(new.lng::numeric, 3); end if;
  new.country_code := upper(new.country_code);
  if not public.is_public_client() then return new; end if;
  perform public.assert_can_contribute();
  if tg_op = 'INSERT' then
    perform public.assert_contribution_rate();
    new.user_id := auth.uid();
    new.hidden := false;
    new.support_count := 0;
    new.response_count := 0;
    new.created_at := now();
  else
    new.user_id := old.user_id;
    new.hidden := old.hidden;
    new.support_count := old.support_count;
    new.response_count := old.response_count;
    new.created_at := old.created_at;
  end if;
  perform public.check_text('title', new.title, 4, 160);
  perform public.check_text('description', new.description, 20, 3000);
  if char_length(trim(new.city)) < 1 then raise exception 'TOO_SHORT:city' using errcode = 'P0001'; end if;
  return new;
end $$;

drop trigger if exists needs_before_write on public.community_needs;
create trigger needs_before_write before insert or update on public.community_needs
  for each row execute function public.needs_before_write();
drop trigger if exists needs_touch on public.community_needs;
create trigger needs_touch before update on public.community_needs
  for each row execute function public.touch_updated_at();

-- ---------------- reviews ----------------
create or replace function public.reviews_before_write()
returns trigger language plpgsql set search_path = public as $$
begin
  if not public.is_public_client() then return new; end if;
  perform public.assert_can_contribute();
  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
    new.hidden := false;
    new.created_at := now();
    if (select count(*) from public.reviews where user_id = auth.uid() and created_at > now() - interval '1 day') >= 30 then
      raise exception 'RATE_LIMIT:day' using errcode = 'P0001';
    end if;
  else
    new.user_id := old.user_id;
    new.resource_id := old.resource_id;
    new.hidden := old.hidden;
    new.created_at := old.created_at;
  end if;
  perform public.check_text('review', new.body, 3, 2000);
  return new;
end $$;

drop trigger if exists reviews_before_write on public.reviews;
create trigger reviews_before_write before insert or update on public.reviews
  for each row execute function public.reviews_before_write();
drop trigger if exists reviews_touch on public.reviews;
create trigger reviews_touch before update on public.reviews
  for each row execute function public.touch_updated_at();

-- ---------------- recommendations / supports / responses / corrections ----------------
create or replace function public.simple_contribution_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if not public.is_public_client() then return new; end if;
  perform public.assert_can_contribute();
  new.user_id := auth.uid();
  if tg_table_name = 'need_responses' then
    if (select count(*) from public.need_responses where user_id = auth.uid() and created_at > now() - interval '1 day') >= 30 then
      raise exception 'RATE_LIMIT:day' using errcode = 'P0001';
    end if;
    perform public.check_text('response', new.body, 3, 1500);
    if not public.valid_url(new.link_url) then raise exception 'INVALID_URL' using errcode = 'P0001'; end if;
    new.hidden := false;
  elsif tg_table_name = 'corrections' then
    if (select count(*) from public.corrections where user_id = auth.uid() and created_at > now() - interval '1 day') >= 30 then
      raise exception 'RATE_LIMIT:day' using errcode = 'P0001';
    end if;
    perform public.check_text('correction', new.suggested_value, 2, 1500, new.field = 'contact');
    if not public.valid_url(new.source_url) then raise exception 'INVALID_URL' using errcode = 'P0001'; end if;
    new.status := 'open';
  end if;
  return new;
end $$;

drop trigger if exists recommendations_guard on public.recommendations;
create trigger recommendations_guard before insert on public.recommendations
  for each row execute function public.simple_contribution_guard();
drop trigger if exists need_supports_guard on public.need_supports;
create trigger need_supports_guard before insert on public.need_supports
  for each row execute function public.simple_contribution_guard();
drop trigger if exists need_responses_guard on public.need_responses;
create trigger need_responses_guard before insert on public.need_responses
  for each row execute function public.simple_contribution_guard();
drop trigger if exists corrections_guard on public.corrections;
create trigger corrections_guard before insert on public.corrections
  for each row execute function public.simple_contribution_guard();

-- ---------------- counters (security definer so visitors can't fake them) ----------------
create or replace function public.refresh_counts()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  rid uuid;
begin
  if tg_table_name in ('reviews','recommendations') then
    rid := coalesce(new.resource_id, old.resource_id);
    update public.resources set
      review_count = (select count(*) from public.reviews where resource_id = rid and not hidden),
      recommendation_count = (select count(*) from public.recommendations where resource_id = rid)
    where id = rid;
  elsif tg_table_name in ('need_supports','need_responses') then
    rid := coalesce(new.need_id, old.need_id);
    update public.community_needs set
      support_count = (select count(*) from public.need_supports where need_id = rid),
      response_count = (select count(*) from public.need_responses where need_id = rid and not hidden)
    where id = rid;
  end if;
  return null;
end $$;

drop trigger if exists reviews_counts on public.reviews;
create trigger reviews_counts after insert or update or delete on public.reviews
  for each row execute function public.refresh_counts();
drop trigger if exists recommendations_counts on public.recommendations;
create trigger recommendations_counts after insert or delete on public.recommendations
  for each row execute function public.refresh_counts();
drop trigger if exists need_supports_counts on public.need_supports;
create trigger need_supports_counts after insert or delete on public.need_supports
  for each row execute function public.refresh_counts();
drop trigger if exists need_responses_counts on public.need_responses;
create trigger need_responses_counts after insert or update or delete on public.need_responses
  for each row execute function public.refresh_counts();

-- ---------------- reports ----------------
create or replace function public.content_exists(p_type text, p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case p_type
    when 'resource' then exists (select 1 from public.resources where id = p_id)
    when 'organization' then exists (select 1 from public.organizations where id = p_id)
    when 'review' then exists (select 1 from public.reviews where id = p_id)
    when 'need' then exists (select 1 from public.community_needs where id = p_id)
    when 'need_response' then exists (select 1 from public.need_responses where id = p_id)
    else false end;
$$;

create or replace function public.reports_before_insert()
returns trigger language plpgsql set search_path = public as $$
begin
  if not public.is_public_client() then return new; end if;
  perform public.assert_can_contribute();
  new.reporter_id := auth.uid();
  new.status := 'open';
  if not public.content_exists(new.target_type, new.target_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if (select count(*) from public.reports where reporter_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'RATE_LIMIT:day' using errcode = 'P0001';
  end if;
  if new.details is not null and public.spam_reason(new.details) is not null then
    raise exception 'SPAM:report' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists reports_before_insert on public.reports;
create trigger reports_before_insert before insert on public.reports
  for each row execute function public.reports_before_insert();

-- Returns the author of a piece of content (for spam auto-suspension).
create or replace function public.content_author(p_type text, p_id uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select case p_type
    when 'resource' then (select submitted_by from public.resources where id = p_id)
    when 'organization' then (select submitted_by from public.organizations where id = p_id)
    when 'review' then (select user_id from public.reviews where id = p_id)
    when 'need' then (select user_id from public.community_needs where id = p_id)
    when 'need_response' then (select user_id from public.need_responses where id = p_id)
  end;
$$;

-- After a report: apply cautious, automatic safeguards.
--  * 2+ distinct reports of "misleading"/"outdated" on a listing -> Needs Review
--  * 3+ distinct reports of spam/inappropriate, or 2+ of personal info -> content hidden until an admin looks
--  * spam reports from 3+ distinct people across 2+ of one account's items within 30 days
--    -> 30-day submission suspension (never permanent, never from a single report)
create or replace function public.reports_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  n_accuracy int;
  n_abuse int;
  n_personal int;
  author uuid;
  spam_reporters int;
  spam_items int;
begin
  select
    count(distinct reporter_id) filter (where reason in ('misleading','outdated')),
    count(distinct reporter_id) filter (where reason in ('spam','inappropriate')),
    count(distinct reporter_id) filter (where reason = 'personal_info')
  into n_accuracy, n_abuse, n_personal
  from public.reports
  where target_type = new.target_type and target_id = new.target_id and status = 'open';

  if new.target_type = 'resource' then
    update public.resources set report_count = (select count(*) from public.reports where target_type = 'resource' and target_id = new.target_id and status = 'open')
      where id = new.target_id;
    if n_accuracy >= 2 then
      update public.resources set verification_status = 'needs_review'
        where id = new.target_id and verification_status <> 'needs_review';
      if found then
        insert into public.verification_evidence (resource_id, status_set, note)
          values (new.target_id, 'needs_review', 'Automatically set after multiple community reports of misleading or outdated information.');
      end if;
    end if;
  elsif new.target_type = 'organization' and n_accuracy >= 2 then
    update public.organizations set verification_status = 'needs_review' where id = new.target_id;
  end if;

  if n_abuse >= 3 or n_personal >= 2 then
    case new.target_type
      when 'resource' then update public.resources set hidden = true where id = new.target_id;
      when 'organization' then update public.organizations set hidden = true where id = new.target_id;
      when 'review' then update public.reviews set hidden = true where id = new.target_id;
      when 'need' then update public.community_needs set hidden = true where id = new.target_id;
      when 'need_response' then update public.need_responses set hidden = true where id = new.target_id;
    end case;
  end if;

  if new.reason = 'spam' then
    author := public.content_author(new.target_type, new.target_id);
    if author is not null and not public.is_suspended(author)
       and not exists (select 1 from public.admins where user_id = author) then
      with authored as (
        select 'resource' t, id from public.resources where submitted_by = author
        union all select 'organization', id from public.organizations where submitted_by = author
        union all select 'review', id from public.reviews where user_id = author
        union all select 'need', id from public.community_needs where user_id = author
        union all select 'need_response', id from public.need_responses where user_id = author
      )
      select count(distinct r.reporter_id), count(distinct r.target_id)
        into spam_reporters, spam_items
      from public.reports r join authored a on a.t = r.target_type and a.id = r.target_id
      where r.reason = 'spam' and r.status = 'open' and r.created_at > now() - interval '30 days'
        and r.reporter_id <> author;
      if spam_reporters >= 3 and spam_items >= 2 then
        insert into public.suspensions (user_id, reason, automatic)
          values (author, 'Automatic: multiple people reported spam on several of this account''s submissions.', true);
      end if;
    end if;
  end if;
  return null;
end $$;

drop trigger if exists reports_after_insert on public.reports;
create trigger reports_after_insert after insert on public.reports
  for each row execute function public.reports_after_insert();

-- ---------------- revision history ----------------
create or replace function public.record_revision()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.revisions (table_name, record_id, change_type, changed_by, changed_via, old_data, new_data)
  values (
    tg_table_name,
    coalesce(new.id, old.id),
    lower(tg_op),
    auth.uid(),
    case when public.request_role() = 'authenticated' then
      case when public.is_admin() then 'admin' else 'user' end
    else public.request_role() end,
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end
  );
  return null;
end $$;

drop trigger if exists resources_revision on public.resources;
create trigger resources_revision after insert or update or delete on public.resources
  for each row execute function public.record_revision();
drop trigger if exists organizations_revision on public.organizations;
create trigger organizations_revision after insert or update or delete on public.organizations
  for each row execute function public.record_revision();

-- =====================================================================
-- Row Level Security policies
-- =====================================================================

-- profiles
drop policy if exists "profiles readable" on public.profiles;
create policy "profiles readable" on public.profiles for select using (true);
drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- categories
drop policy if exists "categories readable" on public.categories;
create policy "categories readable" on public.categories for select using (true);

-- suspensions: a person can see their own suspension; admins see all
drop policy if exists "suspensions own" on public.suspensions;
create policy "suspensions own" on public.suspensions for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- resources
drop policy if exists "resources readable" on public.resources;
create policy "resources readable" on public.resources for select
  using (not hidden or submitted_by = auth.uid() or public.is_admin());
drop policy if exists "resources insert" on public.resources;
create policy "resources insert" on public.resources for insert to authenticated
  with check (auth.uid() is not null);
drop policy if exists "resources update own" on public.resources;
create policy "resources update own" on public.resources for update to authenticated
  using (submitted_by = auth.uid() or public.is_admin())
  with check (submitted_by = auth.uid() or public.is_admin());
drop policy if exists "resources delete admin" on public.resources;
create policy "resources delete admin" on public.resources for delete to authenticated
  using (public.is_admin());

-- organizations
drop policy if exists "organizations readable" on public.organizations;
create policy "organizations readable" on public.organizations for select
  using (not hidden or submitted_by = auth.uid() or public.is_admin());
drop policy if exists "organizations insert" on public.organizations;
create policy "organizations insert" on public.organizations for insert to authenticated
  with check (auth.uid() is not null);
drop policy if exists "organizations update own" on public.organizations;
create policy "organizations update own" on public.organizations for update to authenticated
  using (submitted_by = auth.uid() or public.is_admin())
  with check (submitted_by = auth.uid() or public.is_admin());
drop policy if exists "organizations delete admin" on public.organizations;
create policy "organizations delete admin" on public.organizations for delete to authenticated
  using (public.is_admin());

-- community needs
drop policy if exists "needs readable" on public.community_needs;
create policy "needs readable" on public.community_needs for select
  using (not hidden or user_id = auth.uid() or public.is_admin());
drop policy if exists "needs insert" on public.community_needs;
create policy "needs insert" on public.community_needs for insert to authenticated
  with check (auth.uid() is not null);
drop policy if exists "needs update own" on public.community_needs;
create policy "needs update own" on public.community_needs for update to authenticated
  using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
drop policy if exists "needs delete own" on public.community_needs;
create policy "needs delete own" on public.community_needs for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "need supports readable" on public.need_supports;
create policy "need supports readable" on public.need_supports for select using (true);
drop policy if exists "need supports insert" on public.need_supports;
create policy "need supports insert" on public.need_supports for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "need supports delete own" on public.need_supports;
create policy "need supports delete own" on public.need_supports for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists "need responses readable" on public.need_responses;
create policy "need responses readable" on public.need_responses for select
  using (not hidden or user_id = auth.uid() or public.is_admin());
drop policy if exists "need responses insert" on public.need_responses;
create policy "need responses insert" on public.need_responses for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "need responses delete own" on public.need_responses;
create policy "need responses delete own" on public.need_responses for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- reviews
drop policy if exists "reviews readable" on public.reviews;
create policy "reviews readable" on public.reviews for select
  using (not hidden or user_id = auth.uid() or public.is_admin());
drop policy if exists "reviews insert own" on public.reviews;
create policy "reviews insert own" on public.reviews for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "reviews update own" on public.reviews;
create policy "reviews update own" on public.reviews for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "reviews delete own" on public.reviews;
create policy "reviews delete own" on public.reviews for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- recommendations
drop policy if exists "recommendations readable" on public.recommendations;
create policy "recommendations readable" on public.recommendations for select using (true);
drop policy if exists "recommendations insert own" on public.recommendations;
create policy "recommendations insert own" on public.recommendations for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "recommendations delete own" on public.recommendations;
create policy "recommendations delete own" on public.recommendations for delete to authenticated
  using (user_id = auth.uid());

-- reports: reporters see their own; admins see all
drop policy if exists "reports insert" on public.reports;
create policy "reports insert" on public.reports for insert to authenticated
  with check (reporter_id = auth.uid());
drop policy if exists "reports read own" on public.reports;
create policy "reports read own" on public.reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_admin());

-- corrections
drop policy if exists "corrections insert" on public.corrections;
create policy "corrections insert" on public.corrections for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "corrections read" on public.corrections;
create policy "corrections read" on public.corrections for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- verification evidence: public (transparency); written only by admin functions
drop policy if exists "evidence readable" on public.verification_evidence;
create policy "evidence readable" on public.verification_evidence for select using (true);

-- revisions: admins only
drop policy if exists "revisions admin" on public.revisions;
create policy "revisions admin" on public.revisions for select to authenticated using (public.is_admin());

-- update runs: public
drop policy if exists "update runs readable" on public.update_runs;
create policy "update runs readable" on public.update_runs for select using (true);

-- =====================================================================
-- Functions visitors and admins call (RPC)
-- =====================================================================

create or replace function public.my_status()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'is_admin', public.is_admin(),
    'suspended_until', (select max(ends_at) from public.suspensions
                        where user_id = auth.uid() and not lifted and now() between starts_at and ends_at)
  );
$$;

create or replace function public.require_admin()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'ADMIN_ONLY' using errcode = 'P0001';
  end if;
end $$;

create or replace function public.admin_set_status(p_resource uuid, p_status text, p_evidence_url text, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if p_status = 'verified' and (p_evidence_url is null or p_evidence_url = '') then
    raise exception 'EVIDENCE_REQUIRED' using errcode = 'P0001';
  end if;
  if not public.valid_url(p_evidence_url) then raise exception 'INVALID_URL' using errcode = 'P0001'; end if;
  update public.resources set verification_status = p_status, last_checked_at = now() where id = p_resource;
  insert into public.verification_evidence (resource_id, status_set, evidence_url, note, recorded_by)
    values (p_resource, p_status, nullif(p_evidence_url, ''), nullif(p_note, ''), auth.uid());
end $$;

create or replace function public.admin_set_hidden(p_type text, p_id uuid, p_hidden boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  case p_type
    when 'resource' then update public.resources set hidden = p_hidden where id = p_id;
    when 'organization' then update public.organizations set hidden = p_hidden where id = p_id;
    when 'review' then update public.reviews set hidden = p_hidden where id = p_id;
    when 'need' then update public.community_needs set hidden = p_hidden where id = p_id;
    when 'need_response' then update public.need_responses set hidden = p_hidden where id = p_id;
    else raise exception 'BAD_TYPE' using errcode = 'P0001';
  end case;
end $$;

create or replace function public.admin_resolve_report(p_report uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  update public.reports set status = p_status where id = p_report;
end $$;

create or replace function public.admin_set_correction(p_correction uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  update public.corrections set status = p_status where id = p_correction;
end $$;

create or replace function public.admin_suspend(p_user uuid, p_reason text, p_days int default 30)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if p_days < 1 or p_days > 365 then raise exception 'BAD_DAYS' using errcode = 'P0001'; end if;
  insert into public.suspensions (user_id, reason, ends_at, created_by)
    values (p_user, p_reason, now() + make_interval(days => p_days), auth.uid());
end $$;

create or replace function public.admin_lift_suspension(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  update public.suspensions set lifted = true where user_id = p_user and not lifted;
end $$;

-- =====================================================================
-- Grants (the API roles still go through the RLS policies above)
-- =====================================================================
grant usage on schema public to anon, authenticated;
grant select on public.categories, public.resources, public.organizations, public.community_needs,
  public.need_supports, public.need_responses, public.reviews, public.recommendations,
  public.verification_evidence, public.update_runs, public.profiles to anon, authenticated;
grant select on public.suspensions, public.reports, public.corrections, public.revisions to authenticated;
grant insert, update on public.resources, public.organizations, public.community_needs, public.reviews to authenticated;
grant delete on public.resources, public.organizations, public.community_needs, public.reviews,
  public.recommendations, public.need_supports, public.need_responses to authenticated;
grant insert on public.recommendations, public.need_supports, public.need_responses, public.reports, public.corrections to authenticated;
grant update (display_name) on public.profiles to authenticated;

-- The monthly GitHub Action uses the service role. New Supabase projects may not grant it table access automatically.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

revoke execute on function public.admin_set_status(uuid, text, text, text) from public, anon;
revoke execute on function public.admin_set_hidden(text, uuid, boolean) from public, anon;
revoke execute on function public.admin_resolve_report(uuid, text) from public, anon;
revoke execute on function public.admin_set_correction(uuid, text) from public, anon;
revoke execute on function public.admin_suspend(uuid, text, int) from public, anon;
revoke execute on function public.admin_lift_suspension(uuid) from public, anon;
grant execute on function public.admin_set_status(uuid, text, text, text),
  public.admin_set_hidden(text, uuid, boolean), public.admin_resolve_report(uuid, text),
  public.admin_set_correction(uuid, text), public.admin_suspend(uuid, text, int),
  public.admin_lift_suspension(uuid), public.my_status() to authenticated;
grant execute on function public.my_status() to anon;
