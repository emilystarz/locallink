-- 007: server-side search, filtering and paging for Discover and Remote (PREPARED — not applied anywhere but test DBs).
-- Adds a generated full-text column and indexes only. No data changes, no policy changes, no trigger changes.
-- Requires 004 (listing_type, audiences) and 005 (applicant_type is not required).

-- 1. Full-text search over the fields a visitor types against. 'simple' config: language-neutral (titles are in many
--    languages); weights rank title above description.
alter table public.resources
  add column if not exists search_tsv tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(category, '') || ' ' || coalesce(city, '') || ' ' || coalesce(country_code, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(description, '')), 'C') ||
    setweight(to_tsvector('simple', coalesce(eligibility, '')), 'D')
  ) stored;
create index if not exists resources_search_tsv_idx on public.resources using gin (search_tsv);

-- 2. Overlap filters (array columns).
create index if not exists resources_audiences_idx on public.resources using gin (audiences);
create index if not exists resources_education_levels_idx on public.resources using gin (education_levels);
create index if not exists resources_eligible_countries_idx on public.resources using gin (eligible_countries);

-- 3. Common sort orders for the paged lists (non-place listings only).
create index if not exists resources_list_deadline_idx on public.resources (listing_type, deadline, id) where hidden = false;
create index if not exists resources_list_created_idx on public.resources (listing_type, created_at desc, id) where hidden = false;

notify pgrst, 'reload schema';
