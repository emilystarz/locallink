-- =====================================================================
-- LocalLink 004 — all-ages community directory
-- Adds listing types (opportunity / service / place / organization / event),
-- community-service and public-place categories, recurrence, audiences,
-- access methods, service areas, opening hours, appointment rules,
-- accessibility, languages, one-time event dates, confidential locations,
-- richer correction reasons and structured verification evidence.
-- Additive and safe to re-run. Run AFTER 001, 002 and 003.
-- Existing listings, reviews and community submissions are not changed,
-- except that every listing gets its listing_type from its category.
-- =====================================================================

-- ---------------- listing type lives on the category ----------------
alter table public.categories add column if not exists kind text not null default 'opportunity';
alter table public.categories drop constraint if exists categories_kind_check;
alter table public.categories add constraint categories_kind_check
  check (kind in ('opportunity','service','place','organization','event'));

update public.categories set kind = 'service' where slug in ('support_service','community_resource','tutoring');
update public.categories set kind = 'event' where slug = 'event';

insert into public.categories (slug, color, sort, kind) values
  -- community services
  ('food_assistance',           '#ea580c', 40, 'service'),
  ('basic_needs',               '#c2410c', 41, 'service'),
  ('crisis_helpline',           '#e11d48', 42, 'service'),
  ('mental_health_service',     '#db2777', 43, 'service'),
  ('peer_support_group',        '#c026d3', 44, 'service'),
  ('health_clinic',             '#dc2626', 45, 'service'),
  ('substance_use_support',     '#9d174d', 46, 'service'),
  ('housing_assistance',        '#b45309', 47, 'service'),
  ('family_violence_support',   '#be123c', 48, 'service'),
  ('legal_aid',                 '#4338ca', 49, 'service'),
  ('financial_assistance',      '#a16207', 50, 'service'),
  ('public_benefits',           '#475569', 51, 'service'),
  ('employment_service',        '#1e40af', 52, 'service'),
  ('small_business_support',    '#9a3412', 53, 'service'),
  ('adult_learning',            '#0e7490', 54, 'service'),
  ('digital_inclusion',         '#0284c7', 55, 'service'),
  ('immigrant_refugee_support', '#7c2d12', 56, 'service'),
  ('disability_support',        '#1d4ed8', 57, 'service'),
  ('youth_service',             '#16a34a', 58, 'service'),
  ('older_adult_service',       '#65a30d', 59, 'service'),
  ('family_childcare',          '#d946ef', 60, 'service'),
  ('caregiver_support',         '#a21caf', 61, 'service'),
  ('transport_assistance',      '#0f766e', 62, 'service'),
  ('disaster_relief',           '#b91c1c', 63, 'service'),
  ('civic_consumer_help',       '#334155', 64, 'service'),
  ('arts_culture_program',      '#9333ea', 65, 'service'),
  ('sports_recreation_program', '#15803d', 66, 'service'),
  ('social_group',              '#7c3aed', 67, 'service'),
  ('environment_conservation',  '#166534', 68, 'service'),
  ('animal_welfare',            '#92400e', 69, 'service'),
  -- useful public places
  ('community_center',          '#0d9488', 80, 'place'),
  ('library',                   '#2563eb', 81, 'place'),
  ('public_toilet',             '#0891b2', 82, 'place'),
  ('drinking_water',            '#0ea5e9', 83, 'place'),
  ('community_fridge',          '#f97316', 84, 'place'),
  ('community_garden',          '#4d7c0f', 85, 'place'),
  ('park_recreation_facility',  '#16a34a', 86, 'place'),
  ('cooling_warming_center',    '#0369a1', 87, 'place'),
  ('free_wifi_computers',       '#6366f1', 88, 'place'),
  ('charging_station',          '#ca8a04', 89, 'place'),
  ('makerspace',                '#c2410c', 90, 'place'),
  ('study_work_space',          '#4f46e5', 91, 'place'),
  ('information_center',        '#64748b', 92, 'place'),
  ('recycling_facility',        '#15803d', 93, 'place'),
  -- organizations
  ('community_organization',    '#0f766e', 99, 'organization')
on conflict (slug) do update set color = excluded.color, sort = excluded.sort, kind = excluded.kind;

-- ---------------- new listing fields ----------------
alter table public.resources
  add column if not exists listing_type text not null default 'opportunity',
  add column if not exists recurrence text not null default 'unknown',
  add column if not exists audiences text[] not null default '{}',
  add column if not exists access_methods text[] not null default '{}',
  add column if not exists coverage_level text not null default 'unknown',
  add column if not exists service_area text,
  add column if not exists hours_text text,
  add column if not exists open_24_7 boolean,
  add column if not exists appointment text not null default 'unknown',
  add column if not exists access_requirements text,
  add column if not exists accessibility text not null default 'unknown',
  add column if not exists accessibility_text text,
  add column if not exists languages_served text[] not null default '{}',
  add column if not exists event_date date,
  add column if not exists event_end date,
  add column if not exists location_confidential boolean not null default false;

alter table public.resources drop constraint if exists resources_listing_type_check;
alter table public.resources add constraint resources_listing_type_check
  check (listing_type in ('opportunity','service','place','organization','event'));
alter table public.resources drop constraint if exists resources_recurrence_check;
alter table public.resources add constraint resources_recurrence_check
  check (recurrence in ('ongoing','recurring','seasonal','annual','temporary','one_time','unknown'));
alter table public.resources drop constraint if exists resources_audiences_check;
alter table public.resources add constraint resources_audiences_check
  check (audiences <@ array['all_ages','children','teens','young_adults','adults','older_adults','families','caregivers',
    'students','professionals','job_seekers','people_with_disabilities','women','lgbtq','refugees_migrants','veterans',
    'low_income','indigenous','entrepreneurs']::text[]);
alter table public.resources drop constraint if exists resources_access_methods_check;
alter table public.resources add constraint resources_access_methods_check
  check (access_methods <@ array['in_person','phone','text','chat','online','email','video']::text[]);
alter table public.resources drop constraint if exists resources_coverage_level_check;
alter table public.resources add constraint resources_coverage_level_check
  check (coverage_level in ('address','neighborhood','city','region','country','multi_country','worldwide','unknown'));
alter table public.resources drop constraint if exists resources_appointment_check;
alter table public.resources add constraint resources_appointment_check
  check (appointment in ('walk_in','appointment','referral','registration','mixed','not_needed','unknown'));
alter table public.resources drop constraint if exists resources_accessibility_check;
alter table public.resources add constraint resources_accessibility_check
  check (accessibility in ('accessible','partly_accessible','not_accessible','unknown'));
alter table public.resources drop constraint if exists resources_event_dates_check;
alter table public.resources add constraint resources_event_dates_check
  check (event_end is null or event_date is null or event_end >= event_date);

-- places can be temporarily or permanently closed
alter table public.resources drop constraint if exists resources_availability_check;
alter table public.resources add constraint resources_availability_check
  check (availability in ('open','rolling','ongoing','closed','unknown','temporarily_closed','permanently_closed'));

create index if not exists resources_listing_type_idx on public.resources(listing_type);

-- existing listings take their type from their category.
-- Triggers are paused for this backfill so that no other column of an existing row changes
-- (updated_at, normalised keys); only listing_type is set. Re-enabled immediately after.
alter table public.resources disable trigger user;
update public.resources r set listing_type = c.kind
  from public.categories c where c.slug = r.category and r.listing_type is distinct from c.kind;
alter table public.resources enable trigger user;

-- ---------------- relaxed rules for places, services and events ----------------
-- Replaces the 001 rule set. Changes: a website is required only for opportunities and
-- organizations (a public toilet or a community fridge often has none); a map location is
-- not required for confidential addresses (e.g. shelters) or for services that cover a whole
-- region or country (they show their service area instead of a made-up pin).
create or replace function public.resources_before_write()
returns trigger language plpgsql set search_path = public as $$
declare
  dup uuid;
  k text;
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
  select kind into k from public.categories where slug = new.category;
  new.listing_type := coalesce(k, 'opportunity');
  if new.location_confidential then
    new.lat := null; new.lng := null; new.address_public := null; new.postal_code := null;
  end if;

  if not public.is_public_client() then
    return new;  -- SQL editor, service role (import / monthly job) or admin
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
  if new.website_url is null and new.source_url is null and new.listing_type in ('opportunity','organization') then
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
     and new.contact_phone !~ '^\+?[0-9 ().-]{3,25}$' then
    raise exception 'INVALID_PHONE' using errcode = 'P0001';
  end if;
  if new.mode <> 'remote' and (new.lat is null or new.lng is null)
     and not new.location_confidential
     and new.coverage_level not in ('region','country','multi_country','worldwide') then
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

create or replace function public.resources_before_write_v4()
returns trigger language plpgsql set search_path = public as $$
begin
  new.audiences := coalesce((select array_agg(distinct x) from unnest(new.audiences) x), '{}');
  new.access_methods := coalesce((select array_agg(distinct x) from unnest(new.access_methods) x), '{}');
  new.languages_served := coalesce((select array_agg(distinct lower(x)) from unnest(new.languages_served) x), '{}');
  if new.listing_type = 'event' then new.recurrence := 'one_time'; end if;

  if not public.is_public_client() then
    return new;
  end if;

  -- one-time events need a date so they can expire on their own
  if new.listing_type = 'event' and new.event_date is null then
    raise exception 'EVENT_DATE_REQUIRED' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' and new.event_date is not null and coalesce(new.event_end, new.event_date) < current_date then
    raise exception 'EVENT_IN_PAST' using errcode = 'P0001';
  end if;
  if array_length(new.languages_served, 1) > 15 then raise exception 'TOO_LONG:languages' using errcode = 'P0001'; end if;
  if exists (select 1 from unnest(new.languages_served) x where x !~ '^[a-z]{2,3}$') then
    raise exception 'BAD_LANGUAGE' using errcode = 'P0001';
  end if;
  if new.service_area is not null and new.service_area <> '' then perform public.check_text('details', new.service_area, 0, 200); end if;
  if new.hours_text is not null and new.hours_text <> '' then perform public.check_text('details', new.hours_text, 0, 500); end if;
  if new.access_requirements is not null and new.access_requirements <> '' then perform public.check_text('eligibility', new.access_requirements, 0, 500); end if;
  if new.accessibility_text is not null and new.accessibility_text <> '' then perform public.check_text('details', new.accessibility_text, 0, 500); end if;
  return new;
end $$;

drop trigger if exists resources_before_write_v4 on public.resources;
create trigger resources_before_write_v4 before insert or update on public.resources
  for each row execute function public.resources_before_write_v4();

-- ---------------- one-time events expire after their date ----------------
-- The site also hides them as soon as the date passes; this keeps the stored flag in step.
create or replace function public.expire_past_events()
returns int language sql security definer set search_path = public as $$
  with x as (
    update public.resources set is_expired = true
     where listing_type = 'event' and not is_expired
       and coalesce(event_end, event_date) < current_date
    returning 1)
  select count(*)::int from x;
$$;
revoke all on function public.expire_past_events() from public, anon, authenticated;
grant execute on function public.expire_past_events() to service_role;

-- ---------------- corrections: closed / hours / accessibility / moved / link ----------------
alter table public.corrections drop constraint if exists corrections_field_check;
alter table public.corrections add constraint corrections_field_check
  check (field in ('title','description','location','eligibility','cost','deadline','website','contact','availability',
    'hours','accessibility','closed','relocated','broken_link','dates','other'));

-- ---------------- structured verification evidence ----------------
alter table public.verification_evidence
  add column if not exists source_kind text,
  add column if not exists checked_fields text[] not null default '{}',
  add column if not exists checked_at date;
alter table public.verification_evidence drop constraint if exists verification_evidence_source_kind_check;
alter table public.verification_evidence add constraint verification_evidence_source_kind_check
  check (source_kind is null or source_kind in ('official_site','government_directory','official_dataset','official_document','secondary'));
alter table public.verification_evidence drop constraint if exists verification_evidence_status_set_check;
alter table public.verification_evidence add constraint verification_evidence_status_set_check
  check (status_set in ('verified','people_sent','unverified','needs_review','expired'));

grant all on all tables in schema public to service_role;

-- let the API see the new/removed columns immediately
notify pgrst, 'reload schema';
