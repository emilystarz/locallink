-- Production-like data on the 001–003 schema (as live today): users, admin, AI and community listings,
-- a hidden listing, organisations, reviews, recommendations, reports, corrections, needs, evidence.
-- Users are created through the Auth admin API by run.mjs; their ids arrive as psql variables.
insert into public.admins (user_id) values (:'admin_id') on conflict do nothing;

insert into public.organizations (id, name, website_url, country_code, city, source_type)
values ('00000000-0000-4000-8000-0000000000a1', 'Seed Foundation', 'https://seed.example.org', 'US', 'Boston', 'ai_found')
on conflict do nothing;

insert into public.resources (id, title, description, category, country_code, city, lat, lng, mode, website_url, source_url,
  source_type, verification_status, organization_id, cost_type, availability, created_at)
select ('00000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
  'Seed opportunity number ' || g, 'A seeded opportunity used to test that migrations keep every existing value intact. Row ' || g || '.',
  (array['internship','scholarship','summer_program','volunteering','support_service','community_resource','event','tutoring'])[1 + g % 8],
  (array['US','GB','FR','IN','KE'])[1 + g % 5], 'City ' || g,
  case when g % 4 = 0 then null else 40 + (g % 10) * 0.5 end, case when g % 4 = 0 then null else -70 - (g % 10) * 0.5 end,
  case when g % 4 = 0 then 'remote' else 'in_person' end,
  'https://seed.example.org/p/' || g, 'https://seed.example.org/source/' || g,
  'ai_found', (array['verified','unverified','needs_review'])[1 + g % 3], '00000000-0000-4000-8000-0000000000a1',
  'free', (array['open','rolling','ongoing','closed','unknown'])[1 + g % 5], now() - (g || ' days')::interval
from generate_series(1, 60) g;

-- a community listing by user A (people_sent), and a hidden one
insert into public.resources (id, title, description, category, country_code, city, lat, lng, mode, website_url,
  source_type, verification_status, submitted_by, cost_type, availability, hidden)
values ('00000000-0000-4000-8000-0000000000b1', 'Community garden open day', 'Neighbours run this garden and welcome anyone to help with planting on weekends.',
  'volunteering', 'US', 'Boston', 42.35, -71.06, 'in_person', 'https://garden.example.org', 'people_sent', 'people_sent', :'user_a', 'free', 'ongoing', false),
  ('00000000-0000-4000-8000-0000000000b2', 'Hidden listing for moderation', 'This listing was hidden by a moderator and must stay hidden after the migration.',
  'volunteering', 'US', 'Boston', 42.36, -71.05, 'in_person', 'https://hidden.example.org', 'people_sent', 'people_sent', :'user_b', 'free', 'ongoing', true);

insert into public.reviews (resource_id, user_id, experience, body) values
  ('00000000-0000-4000-8000-000000000001', :'user_a', 'applied', 'Very helpful programme, clear application steps.'),
  ('00000000-0000-4000-8000-0000000000b1', :'user_b', 'visited', 'Friendly people and good tools available.');
insert into public.recommendations (resource_id, user_id) values ('00000000-0000-4000-8000-000000000002', :'user_a');
insert into public.reports (target_type, target_id, reason, details, reporter_id) values
  ('resource', '00000000-0000-4000-8000-000000000003', 'outdated', 'Deadline seems to have passed.', :'user_b');
insert into public.corrections (resource_id, field, suggested_value, user_id) values
  ('00000000-0000-4000-8000-000000000004', 'deadline', 'The deadline moved to March.', :'user_a');
insert into public.community_needs (need_type, title, description, country_code, city, lat, lng, user_id) values
  ('missing_resource', 'No free coding club nearby', 'Teenagers in our area have no free coding club within an hour.', 'US', 'Boston', 42.34, -71.07, :'user_b');
insert into public.verification_evidence (resource_id, status_set, evidence_url, note) values
  ('00000000-0000-4000-8000-000000000005', 'verified', 'https://seed.example.org/p/5', 'Checked the official page.');
