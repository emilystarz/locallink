-- ~3,000 synthetic opportunity, service and organisation listings with varied filter fields, for the Discover/Remote
-- server-filtering equivalence test (disposable database only; requires migrations 004–005).
insert into public.resources (title, description, category, country_code, mode, source_type, verification_status, cost_type,
  availability, website_url, source_key, subjects, education_levels, audiences, access_methods, recurrence, appointment,
  accessibility, open_24_7, time_commitment, eligibility_scope, eligible_countries, deadline, min_age, max_age, hidden, compensation)
select 'Synthetic listing ' || g, 'Synthetic listing for the paging equivalence test; not real data. Program ' || g || '.',
  (array['scholarship','internship','fellowship','grant_award','summer_program','tax_help','legal_aid','public_benefits','food_assistance','community_organization'])[1 + g % 10],
  (array['US','CA','GB','IN','DE','BR'])[1 + g % 6],
  (array['in_person','remote','hybrid'])[1 + g % 3],
  (array['ai_found','people_sent'])[1 + g % 2],
  (array['verified','unverified','needs_review','people_sent'])[1 + g % 4],
  (array['free','paid','varies','unknown'])[1 + g % 4],
  (array['open','rolling','ongoing','closed','unknown'])[1 + g % 5],
  'https://paging.example.org/' || g, 'paging-test',
  case when g % 5 = 0 then '{}'::text[] else array[(array['biology','mathematics','law','arts','computer_science'])[1 + g % 5]] end,
  case when g % 4 = 0 then '{}'::text[] else array[(array['secondary','undergraduate','graduate','adult'])[1 + g % 4]] end,
  case when g % 6 = 0 then '{}'::text[] when g % 6 = 1 then array['all_ages'] else array[(array['students','older_adults','families','adults'])[1 + g % 4]] end,
  case when g % 3 = 0 then '{}'::text[] else array[(array['phone','online','in_person'])[1 + g % 3]] end,
  (array['ongoing','annual','recurring','unknown'])[1 + g % 4],
  (array['walk_in','appointment','unknown','not_needed'])[1 + g % 4],
  (array['accessible','unknown','partly_accessible'])[1 + g % 3],
  g % 11 = 0,
  (array['full_time','part_time','flexible','unknown'])[1 + g % 4],
  (array['worldwide','specific_countries','national','unknown'])[1 + g % 4],
  case when g % 4 = 1 then array['CA','GB'] else '{}'::text[] end,
  case when g % 3 = 0 then null else current_date + ((g % 400) - 100) end,
  case when g % 7 = 0 then 14 else null end, case when g % 7 = 0 then 18 else null end,
  g % 50 = 0,
  (array['paid','stipend','unpaid','unknown'])[1 + g % 4]
from generate_series(1, 3000) g;
analyze public.resources;
