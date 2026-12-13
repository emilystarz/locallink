-- =====================================================================
-- LocalLink 005 — documents & paperwork, funding details, source/licence
-- provenance, parent facilities, map layers, verification checklists.
-- Additive and safe to re-run. Run AFTER 004. Changes no existing values.
-- =====================================================================

-- ---------------- new categories ----------------
insert into public.categories (slug, color, sort, kind) values
  ('paperwork_help',        '#475569', 70, 'service'),     -- ID documents, civil registration, forms, public applications
  ('tax_help',              '#a16207', 71, 'service'),     -- free tax preparation and filing help
  ('library_of_things',     '#0f766e', 94, 'place'),       -- tool, toy, seed and equipment libraries
  ('repair_cafe',           '#b45309', 95, 'place'),
  ('public_shower',         '#0891b2', 96, 'place'),
  ('citizen_science',       '#0e7490', 30, 'opportunity'),
  ('public_consultation',   '#334155', 31, 'opportunity'),  -- consultations, citizen assemblies, participatory budgets
  ('artist_residency',      '#9333ea', 32, 'opportunity'),
  ('call_for_submissions',  '#7c3aed', 33, 'opportunity'),  -- literary magazines, exhibitions, journals
  ('incubator_accelerator', '#9a3412', 34, 'opportunity')
on conflict (slug) do update set color = excluded.color, sort = excluded.sort, kind = excluded.kind;

-- ---------------- documents and process (what someone must prepare) ----------------
-- required_documents: [{ "name": "...", "stage": "application|after_selection|optional|at_visit",
--                        "note": "...", "source_url": "https://..." }]
-- Documents of a person are never stored here — only what a provider says people need to bring.
alter table public.resources
  add column if not exists documents_status text not null default 'unknown',
  add column if not exists required_documents jsonb not null default '[]'::jsonb,
  add column if not exists document_rules text,          -- translation / certification / originals vs copies
  add column if not exists application_steps text[] not null default '{}',
  add column if not exists waiting_list text,
  add column if not exists appeal_info text,
  add column if not exists renewal_info text;

alter table public.resources drop constraint if exists resources_documents_status_check;
alter table public.resources add constraint resources_documents_status_check
  check (documents_status in ('specified','not_specified','none_required','not_applicable','unknown'));
alter table public.resources drop constraint if exists resources_required_documents_check;
alter table public.resources add constraint resources_required_documents_check
  check (jsonb_typeof(required_documents) = 'array' and jsonb_array_length(required_documents) <= 40);

-- ---------------- funding (scholarships, grants, financial aid) ----------------
alter table public.resources
  add column if not exists applicant_type text not null default 'unknown',
  add column if not exists award_text text,
  add column if not exists award_min numeric,
  add column if not exists award_max numeric,
  add column if not exists award_currency text,
  add column if not exists funding_covers text[] not null default '{}',
  add column if not exists need_based boolean,
  add column if not exists merit_based boolean,
  add column if not exists selection_criteria text,
  add column if not exists next_cycle text;

alter table public.resources drop constraint if exists resources_applicant_type_check;
alter table public.resources add constraint resources_applicant_type_check
  check (applicant_type in ('individual','organization','both','unknown'));
alter table public.resources drop constraint if exists resources_funding_covers_check;
alter table public.resources add constraint resources_funding_covers_check
  check (funding_covers <@ array['tuition','fees','living','accommodation','travel','books','research','equipment','childcare','other']::text[]);
alter table public.resources drop constraint if exists resources_award_check;
alter table public.resources add constraint resources_award_check
  check ((award_min is null or award_min >= 0) and (award_max is null or award_max >= 0)
         and (award_min is null or award_max is null or award_max >= award_min));

-- ---------------- facilities: parent location, features, public access, map layer ----------------
alter table public.resources
  add column if not exists parent_id uuid references public.resources(id) on delete set null,
  add column if not exists location_note text,           -- e.g. "inside Square Violet"
  add column if not exists facility_features text[] not null default '{}',
  add column if not exists public_access text not null default 'unknown',
  add column if not exists seasonal_note text,
  add column if not exists map_layer text not null default 'main';

alter table public.resources drop constraint if exists resources_parent_not_self_check;
alter table public.resources add constraint resources_parent_not_self_check check (parent_id is null or parent_id <> id);
alter table public.resources drop constraint if exists resources_facility_features_check;
alter table public.resources add constraint resources_facility_features_check
  check (facility_features <@ array['public_toilet','accessible_toilet','baby_change','changing_places','adult_change',
    'drinking_water','bottle_refill','shower','wifi','computers','printing','device_loan','charging','seating','shade',
    'parking','accessible_parking','lockers','first_aid','menstrual_products','quiet_space']::text[]);
alter table public.resources drop constraint if exists resources_public_access_check;
alter table public.resources add constraint resources_public_access_check
  check (public_access in ('public','public_hours','customers_only','members','residents','restricted','unknown'));
-- main: normal map; optional: hidden until the visitor turns the layer on (e.g. drinking fountains)
alter table public.resources drop constraint if exists resources_map_layer_check;
alter table public.resources add constraint resources_map_layer_check check (map_layer in ('main','optional'));
create index if not exists resources_parent_idx on public.resources(parent_id) where parent_id is not null;

-- ---------------- provenance and licence of every record ----------------
alter table public.resources
  add column if not exists source_key text,              -- key in research/sources/registry.json
  add column if not exists source_record_id text,        -- the record's id in that source
  add column if not exists source_license text,
  add column if not exists source_attribution text,
  add column if not exists next_review_at date,
  add column if not exists tags text[] not null default '{}';
create index if not exists resources_source_key_idx on public.resources(source_key);
create index if not exists resources_next_review_idx on public.resources(next_review_at);

-- ---------------- verification checklists ----------------
-- checklist: {"exists":"confirmed","hours":"not_published",...}; each value is one of
-- confirmed | not_published (provider does not publish it) | not_applicable | unconfirmed
alter table public.verification_evidence
  add column if not exists checklist_type text,
  add column if not exists checklist jsonb not null default '{}'::jsonb,
  add column if not exists counts_toward_goal boolean not null default false,
  add column if not exists process text;                 -- e.g. "hand:2026-12-13", "harvest:paris-sanisettes"

-- ---------------- public submissions cannot set research-only fields ----------------
create or replace function public.resources_before_write_v5()
returns trigger language plpgsql set search_path = public as $$
begin
  if not public.is_public_client() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.source_key := null; new.source_record_id := null; new.source_license := null; new.source_attribution := null;
    new.next_review_at := null; new.map_layer := 'main';
  else
    new.source_key := old.source_key; new.source_record_id := old.source_record_id;
    new.source_license := old.source_license; new.source_attribution := old.source_attribution;
    new.next_review_at := old.next_review_at; new.map_layer := old.map_layer;
  end if;
  if new.parent_id is not null and not exists (select 1 from public.resources p where p.id = new.parent_id and not p.hidden) then
    raise exception 'BAD_PARENT' using errcode = 'P0001';
  end if;
  if jsonb_array_length(new.required_documents) > 0 and exists (
       select 1 from jsonb_array_elements(new.required_documents) d
        where jsonb_typeof(d) <> 'object' or coalesce(d->>'name','') = '' or char_length(d->>'name') > 160
           or coalesce(d->>'stage','application') not in ('application','after_selection','optional','at_visit')) then
    raise exception 'BAD_DOCUMENTS' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists resources_before_write_v5 on public.resources;
create trigger resources_before_write_v5 before insert or update on public.resources
  for each row execute function public.resources_before_write_v5();

grant all on all tables in schema public to service_role;

-- let the API see the new/removed columns immediately
notify pgrst, 'reload schema';
