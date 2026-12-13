-- ~32,000 synthetic place listings for the map load test (disposable database only).
-- Dense Paris and New York clusters, a Toronto cluster, optional-layer fountains, hidden rows,
-- worldwide scatter, and remote listings that must never reach the map.
create or replace function pg_temp.mk(n int, cat text, s float, w float, nn float, e float, layer text, prefix text, cc text, hid boolean default false)
returns void language sql as $$
  insert into public.resources (title, description, category, country_code, city, lat, lng, mode, source_type, verification_status,
    cost_type, availability, map_layer, accessibility, hidden, source_key)
  select prefix || ' ' || g, 'Synthetic place used only for the map load test; not real data. Number ' || g || '.', cat, cc, 'Test',
    s + random() * (nn - s), w + random() * (e - w), 'in_person', 'ai_found', 'unverified', 'unknown', 'ongoing', layer,
    case when g % 3 = 0 then 'accessible' else 'unknown' end, hid, 'perf-test'
  from generate_series(1, n) g;
$$;
select pg_temp.mk(4000, 'public_toilet', 48.81, 2.25, 48.90, 2.42, 'main', 'Paris toilet', 'FR');
select pg_temp.mk(3000, 'drinking_water', 48.81, 2.25, 48.90, 2.42, 'optional', 'Paris fountain', 'FR');
select pg_temp.mk(2500, 'free_wifi_computers', 40.55, -74.05, 40.90, -73.75, 'main', 'NYC computers', 'US');
select pg_temp.mk(600, 'library', 43.58, -79.64, 43.86, -79.12, 'main', 'Toronto library', 'CA');
select pg_temp.mk(22000, 'public_toilet', -50, -170, 65, 175, 'main', 'Scatter', 'US');
select pg_temp.mk(50, 'public_toilet', 48.83, 2.30, 48.88, 2.40, 'main', 'Hidden', 'FR', true);
insert into public.resources (title, description, category, country_code, mode, source_type, verification_status, cost_type, availability, website_url, source_key)
select 'Remote programme ' || g, 'Synthetic remote listing for the map load test; must not appear on the map.', 'internship', 'US', 'remote', 'ai_found', 'unverified', 'unknown', 'rolling', 'https://remote.example.org/' || g, 'perf-test'
from generate_series(1, 300) g;
analyze public.resources;
select count(*) filter (where lat is not null) pinned, count(*) filter (where mode = 'remote') remote, count(*) total from public.resources where source_key = 'perf-test';
