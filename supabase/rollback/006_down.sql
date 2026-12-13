-- Undo 006 (indexes only).
drop index if exists public.resources_lat_lng_idx;
drop index if exists public.resources_layer_lat_lng_idx;
drop index if exists public.resources_type_mode_idx;
