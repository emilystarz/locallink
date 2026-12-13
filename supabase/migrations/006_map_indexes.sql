-- =====================================================================
-- LocalLink 006 — indexes for loading the map by visible area.
-- The site now asks the database only for listings inside the map's visible bounds
-- (lat/lng ranges), page by page, instead of downloading every listing.
-- Index-only change: no data, policies or columns change. Safe to re-run. Run AFTER 005.
-- =====================================================================

-- bounding-box queries on pinned listings (lat between …, lng between …)
create index if not exists resources_lat_lng_idx on public.resources (lat, lng) where lat is not null;
-- same, for each map layer (main / optional), so the optional layer is never read unless asked for
create index if not exists resources_layer_lat_lng_idx on public.resources (map_layer, lat, lng) where lat is not null;
-- list pages filter by listing type and format before paging
create index if not exists resources_type_mode_idx on public.resources (listing_type, mode);

-- let the API see the new/removed columns immediately
notify pgrst, 'reload schema';
