-- Undo 007: indexes and the generated column only. No data loss (the column is derived).
drop index if exists public.resources_list_created_idx;
drop index if exists public.resources_list_deadline_idx;
drop index if exists public.resources_eligible_countries_idx;
drop index if exists public.resources_education_levels_idx;
drop index if exists public.resources_audiences_idx;
drop index if exists public.resources_search_tsv_idx;
alter table public.resources drop column if exists search_tsv;
notify pgrst, 'reload schema';
