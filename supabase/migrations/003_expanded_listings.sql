-- =====================================================================
-- LocalLink 003 — expanded opportunity database
-- Adds detailed listing fields (subjects, grades, eligibility scope, pay vs fees,
-- dates, time commitment, application links), more opportunity types, a subject
-- taxonomy, and research-import support. Additive and safe to re-run.
-- Run AFTER 001_schema.sql and 002_seed.sql.
-- =====================================================================

-- ---------------- more opportunity types ----------------
insert into public.categories (slug, color, sort) values
  ('olympiad',           '#b91c1c', 11),
  ('summer_program',     '#0e7490', 12),
  ('mentorship',         '#6d28d9', 13),
  ('fellowship',         '#9333ea', 14),
  ('apprenticeship',     '#1d4ed8', 15),
  ('youth_council',      '#047857', 16),
  ('leadership',         '#15803d', 17),
  ('entrepreneurship',   '#c2410c', 18),
  ('career_development', '#334155', 19),
  ('workshop',           '#0369a1', 20),
  ('conference',         '#7e22ce', 21),
  ('community_project',  '#0f766e', 22),
  ('grant_award',        '#a16207', 23),
  ('exchange',           '#be123c', 24)
on conflict (slug) do update set color = excluded.color, sort = excluded.sort;

-- ---------------- subject taxonomy ----------------
create table if not exists public.subjects (
  slug text primary key,
  sort int not null default 0
);
alter table public.subjects enable row level security;
drop policy if exists "subjects readable" on public.subjects;
create policy "subjects readable" on public.subjects for select using (true);

insert into public.subjects (slug, sort) values
  ('psychology',1),('neuroscience',2),('mental_health',3),('biology',4),('medicine',5),('public_health',6),
  ('chemistry',7),('physics',8),('mathematics',9),('engineering',10),('computer_science',11),('artificial_intelligence',12),
  ('technology',13),('business',14),('finance',15),('economics',16),('law',17),('political_science',18),
  ('international_relations',19),('social_science',20),('sociology',21),('education',22),('environmental_science',23),
  ('sustainability',24),('architecture',25),('arts',26),('design',27),('writing_journalism',28),('humanities',29),
  ('history',30),('languages',31),('entrepreneurship',32),('astronomy_space',33),('general',34)
on conflict (slug) do update set sort = excluded.sort;

-- ---------------- new listing fields ----------------
alter table public.resources
  add column if not exists subcategory text,
  add column if not exists subjects text[] not null default '{}',
  add column if not exists grade_min smallint,
  add column if not exists grade_max smallint,
  add column if not exists education_text text,
  add column if not exists eligibility_scope text not null default 'unknown',
  add column if not exists eligible_countries text[] not null default '{}',
  add column if not exists residency_requirements text,
  add column if not exists academic_requirements text,
  add column if not exists experience_requirements text,
  add column if not exists international_applicants text not null default 'unknown',
  add column if not exists travel_required text not null default 'unknown',
  add column if not exists compensation text not null default 'unknown',
  add column if not exists compensation_amount numeric(12,2),
  add column if not exists compensation_currency char(3),
  add column if not exists compensation_period text,
  add column if not exists funding_available text not null default 'unknown',
  add column if not exists application_fee text not null default 'unknown',
  add column if not exists application_fee_amount numeric(12,2),
  add column if not exists application_fee_currency char(3),
  add column if not exists application_opens date,
  add column if not exists program_start date,
  add column if not exists program_end date,
  add column if not exists duration_text text,
  add column if not exists time_commitment text not null default 'unknown',
  add column if not exists hours_per_week numeric(5,1),
  add column if not exists application_url text,
  add column if not exists additional_sources text[] not null default '{}',
  add column if not exists verification_note text,
  add column if not exists research_key text,
  add column if not exists app_url_key text;

create or replace function public.valid_country_codes(codes text[])
returns boolean language sql immutable as $$
  select coalesce(bool_and(c ~ '^[A-Z]{2}$'), true) from unnest(codes) c;
$$;

-- constraints (dropped first so this file can be re-run)
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.resources'::regclass and contype = 'c'
      and (pg_get_constraintdef(oid) like '%education_levels%' or conname like 'resources_x_%')
  loop
    execute format('alter table public.resources drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.resources
  add constraint resources_x_education check (education_levels <@ array['primary','middle','secondary','recent_graduate','undergraduate','graduate','adult']::text[]),
  add constraint resources_x_grades check ((grade_min is null or grade_min between 1 and 13) and (grade_max is null or grade_max between 1 and 13) and (grade_min is null or grade_max is null or grade_min <= grade_max)),
  add constraint resources_x_scope check (eligibility_scope in ('worldwide','specific_countries','national','local','unknown')),
  add constraint resources_x_intl check (international_applicants in ('yes','no','unknown')),
  add constraint resources_x_travel check (travel_required in ('yes','no','unknown')),
  add constraint resources_x_comp check (compensation in ('paid','stipend','unpaid','not_applicable','unknown')),
  add constraint resources_x_comp_period check (compensation_period is null or compensation_period in ('hour','week','month','year','total')),
  add constraint resources_x_funding check (funding_available in ('yes','no','unknown')),
  add constraint resources_x_appfee check (application_fee in ('none','required','unknown')),
  add constraint resources_x_time check (time_commitment in ('full_time','part_time','flexible','unknown')),
  add constraint resources_x_hours check (hours_per_week is null or hours_per_week between 0 and 100),
  add constraint resources_x_dates check (program_start is null or program_end is null or program_start <= program_end),
  add constraint resources_x_amounts check ((compensation_amount is null or compensation_amount >= 0) and (application_fee_amount is null or application_fee_amount >= 0)),
  add constraint resources_x_countries check (public.valid_country_codes(eligible_countries)),
  add constraint resources_x_subcat check (subcategory is null or char_length(subcategory) <= 80);

create unique index if not exists resources_research_key_idx on public.resources(research_key) where research_key is not null;
create index if not exists resources_app_url_key_idx on public.resources(app_url_key);
create index if not exists resources_subjects_idx on public.resources using gin (subjects);

-- Starter listings keep their ids, which are derived from their keys in src/data/seed.json.
-- The research importer derives ids the same way, so a research batch that reuses a starter key
-- updates that listing instead of creating a copy.

-- ---------------- duplicate detection now also uses application links ----------------
drop function if exists public.find_duplicate_resource(text, text, text, text, text, uuid);
create or replace function public.find_duplicate_resource(p_title_key text, p_url_key text, p_country text, p_city text, p_category text, p_exclude uuid, p_app_url_key text default null)
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.resources r
  where r.id is distinct from p_exclude
    and (
      (r.title_key = p_title_key and r.country_code is not distinct from p_country
        and public.normalize_key(r.city) is not distinct from public.normalize_key(p_city))
      or (p_url_key is not null and r.url_key = p_url_key and r.category = p_category
        and public.normalize_key(r.city) is not distinct from public.normalize_key(p_city))
      or (p_app_url_key is not null and (r.app_url_key = p_app_url_key))
    )
  limit 1;
$$;

-- ---------------- write rules for the new fields ----------------
create or replace function public.resources_before_write_v3()
returns trigger language plpgsql set search_path = public as $$
declare
  s text;
  dup uuid;
begin
  new.application_url := nullif(trim(new.application_url), '');
  new.app_url_key := public.normalize_url(new.application_url);
  if new.compensation_currency is not null then new.compensation_currency := upper(new.compensation_currency); end if;
  if new.application_fee_currency is not null then new.application_fee_currency := upper(new.application_fee_currency); end if;
  new.eligible_countries := coalesce((select array_agg(distinct upper(c)) from unnest(new.eligible_countries) c), '{}');

  if not public.is_public_client() then
    return new;
  end if;

  -- research-only fields can't be set by visitors
  if tg_op = 'INSERT' then
    new.research_key := null;
    new.verification_note := null;
  else
    new.research_key := old.research_key;
    new.verification_note := old.verification_note;
  end if;

  if not public.valid_url(new.application_url) then
    raise exception 'INVALID_URL' using errcode = 'P0001';
  end if;
  if array_length(new.additional_sources, 1) > 10 then raise exception 'TOO_LONG:sources' using errcode = 'P0001'; end if;
  foreach s in array new.additional_sources loop
    if not public.valid_url(s) then raise exception 'INVALID_URL' using errcode = 'P0001'; end if;
  end loop;
  if array_length(new.subjects, 1) > 12 then raise exception 'TOO_LONG:subjects' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(new.subjects) x where x not in (select slug from public.subjects)) then
    raise exception 'BAD_SUBJECT' using errcode = 'P0001';
  end if;
  if new.subcategory is not null and new.subcategory <> '' then perform public.check_text('subcategory', new.subcategory, 2, 80); end if;
  if new.education_text is not null and new.education_text <> '' then perform public.check_text('eligibility', new.education_text, 0, 500); end if;
  if new.residency_requirements is not null and new.residency_requirements <> '' then perform public.check_text('eligibility', new.residency_requirements, 0, 500); end if;
  if new.academic_requirements is not null and new.academic_requirements <> '' then perform public.check_text('eligibility', new.academic_requirements, 0, 500); end if;
  if new.experience_requirements is not null and new.experience_requirements <> '' then perform public.check_text('eligibility', new.experience_requirements, 0, 500); end if;
  if new.duration_text is not null and char_length(new.duration_text) > 120 then raise exception 'TOO_LONG:details' using errcode = 'P0001'; end if;

  if new.app_url_key is not null then
    select id into dup from public.resources where app_url_key = new.app_url_key and id is distinct from new.id limit 1;
    if dup is not null then raise exception 'DUPLICATE:%', dup using errcode = 'P0001'; end if;
  end if;
  return new;
end $$;

-- runs after the original rules (trigger names fire alphabetically)
drop trigger if exists resources_before_write_v3 on public.resources;
create trigger resources_before_write_v3 before insert or update on public.resources
  for each row execute function public.resources_before_write_v3();

-- ---------------- research import runs are logged in update_runs ----------------
-- (summary->>'kind' = 'import' for imports; the monthly link check uses 'link_check')

grant select on public.subjects to anon, authenticated;
grant all on public.subjects to service_role;
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
