-- =====================================================================
-- Undo 004. Run 005_down.sql (and 006_down.sql) first if they were applied.
-- LOSES the data stored in 004's columns (listing type, hours, accessibility, audiences…).
-- Values that the old rules do not allow are mapped before the old checks come back:
--   availability temporarily_closed / permanently_closed → closed
--   corrections.field hours / accessibility / closed / relocated / broken_link / dates → other
--   verification_evidence.status_set expired → needs_review (note prefixed "[was expired]")
-- Triggers are paused while values are mapped so no other column of existing rows changes.
-- Categories added by 004 are removed only if no listing or need uses them.
-- =====================================================================
drop trigger if exists resources_before_write_v4 on public.resources;
drop function if exists public.resources_before_write_v4();
drop function if exists public.expire_past_events();

alter table public.resources disable trigger user;
update public.resources set availability = 'closed' where availability in ('temporarily_closed','permanently_closed');
alter table public.resources enable trigger user;
update public.corrections set field = 'other'
 where field in ('hours','accessibility','closed','relocated','broken_link','dates');
update public.verification_evidence set status_set = 'needs_review', note = '[was expired] ' || coalesce(note, '')
 where status_set = 'expired';

alter table public.resources drop constraint if exists resources_availability_check;
alter table public.resources add constraint resources_availability_check
  check (availability in ('open','rolling','ongoing','closed','unknown'));
alter table public.corrections drop constraint if exists corrections_field_check;
alter table public.corrections add constraint corrections_field_check
  check (field in ('title','description','location','eligibility','cost','deadline','website','contact','availability','other'));
alter table public.verification_evidence drop constraint if exists verification_evidence_status_set_check;
alter table public.verification_evidence add constraint verification_evidence_status_set_check
  check (status_set in ('verified','people_sent','unverified','needs_review'));
alter table public.verification_evidence drop constraint if exists verification_evidence_source_kind_check;
alter table public.verification_evidence
  drop column if exists source_kind, drop column if exists checked_fields, drop column if exists checked_at;

alter table public.resources
  drop column if exists listing_type, drop column if exists recurrence, drop column if exists audiences,
  drop column if exists access_methods, drop column if exists coverage_level, drop column if exists service_area,
  drop column if exists hours_text, drop column if exists open_24_7, drop column if exists appointment,
  drop column if exists access_requirements, drop column if exists accessibility, drop column if exists accessibility_text,
  drop column if exists languages_served, drop column if exists event_date, drop column if exists event_end,
  drop column if exists location_confidential;

-- the 001 version of the main resource trigger function (004 replaced it)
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

delete from public.categories c
 where c.kind <> 'opportunity' and c.slug not in ('support_service','community_resource','tutoring','event')
   and not exists (select 1 from public.resources r where r.category = c.slug)
   and not exists (select 1 from public.community_needs n where n.category = c.slug);
alter table public.categories drop constraint if exists categories_kind_check;
alter table public.categories drop column if exists kind;

-- let the API see the new/removed columns immediately
notify pgrst, 'reload schema';
