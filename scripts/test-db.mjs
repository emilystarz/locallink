// Tests the Supabase schema in an embedded PostgreSQL (PGlite).
// It recreates the small parts of Supabase the schema relies on (auth schema,
// API roles) and then acts as different visitors to check the security rules.
// Run: npm run test:db
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, existsSync } from 'node:fs';

const db = new PGlite();
let passed = 0;
let failed = 0;

function ok(cond, name, extra = '') {
  if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; console.log('  ✗', name, extra); }
}

async function asRole(role, uid) {
  await db.exec(`reset role;`);
  const claims = JSON.stringify(uid ? { sub: uid, role } : { role });
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  if (role !== 'postgres') await db.exec(`set role ${role};`);
}

async function expectError(sql, params, pattern, name) {
  try {
    await db.query(sql, params);
    ok(false, name, '(no error raised)');
  } catch (e) {
    ok(pattern.test(e.message), name, `(got: ${e.message})`);
  }
}

const SUPABASE_STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt()->>'sub', '')::uuid $$;
grant execute on all functions in schema auth to anon, authenticated, service_role;
grant usage on schema public to service_role;
`;

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const C = '00000000-0000-0000-0000-00000000000c';
const D = '00000000-0000-0000-0000-00000000000d';
const ADMIN = '00000000-0000-0000-0000-0000000000ad';

function resourceSql(n, overrides = {}) {
  const r = {
    title: `Weekend coding club ${n}`,
    description: 'Free coding sessions for beginners at the public library every Saturday.',
    category: 'education_program',
    country_code: 'pt', city: 'Lisbon', lat: 38.7223123, lng: -9.1393456,
    website_url: `https://example.org/club-${n}`,
    source_type: 'ai_found', verification_status: 'verified',
    ...overrides,
  };
  const cols = Object.keys(r);
  return {
    sql: `insert into public.resources (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')}) returning *`,
    params: Object.values(r),
  };
}

async function main() {
  console.log('Loading Supabase stand-ins and schema…');
  await db.exec(SUPABASE_STUB);
  await db.exec(readFileSync(new URL('../supabase/migrations/001_schema.sql', import.meta.url), 'utf8'));
  ok(true, 'schema loads without errors');
  // run twice to prove it is re-runnable
  await db.exec(readFileSync(new URL('../supabase/migrations/001_schema.sql', import.meta.url), 'utf8'));
  ok(true, 'schema can be re-run safely');
  // Supabase grants the service role full table access by default.
  await db.exec(`grant all on all tables in schema public to service_role;`);

  const seedPath = new URL('../supabase/migrations/002_seed.sql', import.meta.url);
  if (existsSync(seedPath)) {
    await db.exec(readFileSync(seedPath, 'utf8'));
    const { rows } = await db.query(`select count(*)::int n, count(*) filter (where source_type='ai_found')::int ai from public.resources`);
    ok(rows[0].n > 0 && rows[0].n === rows[0].ai, `seed loads (${rows[0].n} AI Found listings)`);
    await db.exec(readFileSync(seedPath, 'utf8'));
    const again = await db.query(`select count(*)::int n from public.resources`);
    ok(again.rows[0].n === rows[0].n, 'seed can be re-run without duplicating');
  }

  const m3 = readFileSync(new URL('../supabase/migrations/003_expanded_listings.sql', import.meta.url), 'utf8');
  await db.exec(m3);
  await db.exec(m3);
  ok(true, 'migration 003 loads and can be re-run');
  const m4 = readFileSync(new URL('../supabase/migrations/004_all_ages_directory.sql', import.meta.url), 'utf8');
  await db.exec(m4);
  await db.exec(m4);
  ok(true, 'migration 004 loads and can be re-run');
  const m5 = readFileSync(new URL('../supabase/migrations/005_documents_funding_provenance.sql', import.meta.url), 'utf8');
  await db.exec(m5);
  await db.exec(m5);
  ok(true, 'migration 005 loads and can be re-run');
  await db.exec(`grant all on all tables in schema public to service_role;`);
  {
    const kinds = await db.query(`select r.listing_type, c.kind from public.resources r join public.categories c on c.slug = r.category where r.listing_type <> c.kind`);
    ok(kinds.rows.length === 0, 'existing listings get their listing type from their category');
  }

  for (const [id, name] of [[A, 'alice'], [B, 'bob'], [C, 'carol'], [D, 'dan'], [ADMIN, 'admin']]) {
    await db.query(`insert into auth.users (id, raw_user_meta_data) values ($1, $2)`, [id, JSON.stringify({ user_name: name })]);
  }
  await db.query(`insert into public.admins (user_id) values ($1)`, [ADMIN]);
  const prof = await db.query(`select display_name from public.profiles where id = $1`, [A]);
  ok(prof.rows[0]?.display_name === 'alice', 'profile created from GitHub username on sign-up');

  console.log('\nAnonymous visitor');
  await asRole('anon');
  const anonRead = await db.query(`select count(*)::int n from public.resources`);
  ok(anonRead.rows[0].n >= 0, 'can read public listings');
  const r0 = resourceSql(0);
  await expectError(r0.sql, r0.params, /permission denied|row-level security|AUTH_REQUIRED/, 'cannot submit without signing in');
  await expectError(`select * from public.admins`, [], /permission denied/, 'cannot read admins table');

  console.log('\nSigned-in submitter (alice)');
  await asRole('authenticated', A);
  const ins = await db.query(resourceSql(1).sql, resourceSql(1).params);
  const res1 = ins.rows[0];
  ok(res1.source_type === 'people_sent', 'submission is forced to People Sent source');
  ok(res1.verification_status === 'people_sent', 'submitter cannot set Verified on insert');
  ok(res1.submitted_by === A, 'submitter recorded from session, not from request');
  ok(Number(res1.lat) === 38.72231, 'coordinates rounded to 5 decimals');
  ok(res1.country_code === 'PT', 'country code normalized');
  const anonSees = await (async () => { await asRole('anon'); return db.query(`select id from public.resources where id = $1`, [res1.id]); })();
  ok(anonSees.rows.length === 1, 'accepted People Sent listing is immediately visible to everyone');
  await asRole('authenticated', A);

  const dup = resourceSql(1, { website_url: 'https://other.example.org/x' });
  await expectError(dup.sql, dup.params, /DUPLICATE:/, 'duplicate title in same city is rejected');
  const dupUrl = resourceSql(99, { website_url: 'http://www.example.org/club-1/' });
  await expectError(dupUrl.sql, dupUrl.params, /DUPLICATE:/, 'duplicate URL (www/http/trailing slash variants) is rejected');
  const spam = resourceSql(2, { description: 'Earn $500 per day with our crypto giveaway, guaranteed income for everyone!' });
  await expectError(spam.sql, spam.params, /SPAM:/, 'spam keywords are rejected');
  const caps = resourceSql(3, { title: 'FREE MONEY FOR EVERYONE CLICK HERE' });
  await expectError(caps.sql, caps.params, /SPAM:all_caps/, 'all-caps titles are rejected');
  const pi = resourceSql(4, { description: 'Contact me at my personal mail jane.doe@gmail.com to join the club.' });
  await expectError(pi.sql, pi.params, /PERSONAL_INFO/, 'emails in description are rejected');
  const phone = resourceSql(5, { description: 'Call my mobile +44 7700 900123 for details about the sessions.' });
  await expectError(phone.sql, phone.params, /PERSONAL_INFO/, 'phone numbers in description are rejected');
  const years = resourceSql(6, { description: 'Runs during the 2025 - 2026 school year for students aged 14-18.' });
  const yr = await db.query(years.sql, years.params);
  ok(yr.rows.length === 1, 'year ranges are not mistaken for phone numbers');
  const badUrl = resourceSql(7, { website_url: 'javascript:alert(1)' });
  await expectError(badUrl.sql, badUrl.params, /INVALID_URL/, 'invalid URLs are rejected');
  const noLoc = resourceSql(8, { lat: null, lng: null });
  await expectError(noLoc.sql, noLoc.params, /LOCATION_REQUIRED/, 'in-person listings need a map location');
  const remote = await db.query(resourceSql(9, { lat: null, lng: null, mode: 'remote' }).sql, resourceSql(9, { lat: null, lng: null, mode: 'remote' }).params);
  ok(remote.rows.length === 1, 'remote listings can omit a map location');
  // 3 accepted so far this hour (1, 6, 9); 2 more allowed then blocked
  await db.query(resourceSql(10).sql, resourceSql(10).params);
  await db.query(resourceSql(11).sql, resourceSql(11).params);
  await expectError(resourceSql(12).sql, resourceSql(12).params, /RATE_LIMIT:hour/, 'rate limit: 6th contribution in an hour is blocked');

  const upd = await db.query(`update public.resources set verification_status = 'verified', source_type = 'ai_found', review_count = 99, description = 'Free coding sessions for beginners at the central library every Saturday.' where id = $1 returning *`, [res1.id]);
  ok(upd.rows[0].verification_status === 'people_sent' && upd.rows[0].source_type === 'people_sent' && upd.rows[0].review_count === 0,
    'owner edits cannot change status, source label or counters');
  ok(upd.rows[0].description.includes('central library'), 'owner can edit description of own listing');

  console.log('\nOther signed-in user (bob)');
  await asRole('authenticated', B);
  const hijack = await db.query(`update public.resources set title = 'Hijacked title here' where id = $1 returning id`, [res1.id]);
  ok(hijack.rows.length === 0, "cannot edit another person's submission");
  const del = await db.query(`delete from public.resources where id = $1 returning id`, [res1.id]);
  ok(del.rows.length === 0, "cannot delete another person's submission");

  const rv = await db.query(`insert into public.reviews (resource_id, body, experience) values ($1, 'I applied to this program and it was legitimate.', 'applied') returning *`, [res1.id]);
  ok(rv.rows[0].user_id === B, 'review created');
  await expectError(`insert into public.reviews (resource_id, body) values ($1, 'Second review attempt')`, [res1.id], /reviews_one_per_user|duplicate key/, 'second review by same account is rejected by the database');
  const rvUpd = await db.query(`update public.reviews set body = 'I participated last year. Legitimate.' where id = $1 returning body`, [rv.rows[0].id]);
  ok(rvUpd.rows[0].body.startsWith('I participated'), 'can edit own review');
  const cnt = await db.query(`select review_count, verification_status from public.resources where id = $1`, [res1.id]);
  ok(cnt.rows[0].review_count === 1, 'review count updated automatically');

  await db.query(`insert into public.recommendations (resource_id) values ($1)`, [res1.id]);
  await asRole('authenticated', C);
  await db.query(`insert into public.recommendations (resource_id) values ($1)`, [res1.id]);
  const afterRec = await db.query(`select verification_status, source_type, recommendation_count from public.resources where id = $1`, [res1.id]);
  ok(afterRec.rows[0].recommendation_count === 2 && afterRec.rows[0].verification_status === 'people_sent' && afterRec.rows[0].source_type === 'people_sent',
    'recommendations never change the People Sent label or status');

  const carolEdit = await db.query(`update public.reviews set body = 'changed by carol' where id = $1 returning id`, [rv.rows[0].id]);
  ok(carolEdit.rows.length === 0, "cannot edit someone else's review");
  const carolDel = await db.query(`delete from public.reviews where id = $1 returning id`, [rv.rows[0].id]);
  ok(carolDel.rows.length === 0, "cannot delete someone else's review");
  await expectError(`select public.admin_set_status($1, 'verified', 'https://example.org', 'x')`, [res1.id], /ADMIN_ONLY/, 'non-admins cannot set verification status');

  console.log('\nReports and automatic safeguards');
  await asRole('authenticated', B);
  await db.query(`insert into public.reports (target_type, target_id, reason) values ('resource', $1, 'outdated')`, [res1.id]);
  let st = (await db.query(`select verification_status from public.resources where id = $1`, [res1.id])).rows[0].verification_status;
  ok(st === 'people_sent', 'a single report does not change status');
  await asRole('authenticated', C);
  await db.query(`insert into public.reports (target_type, target_id, reason) values ('resource', $1, 'outdated')`, [res1.id]);
  st = (await db.query(`select verification_status from public.resources where id = $1`, [res1.id])).rows[0].verification_status;
  ok(st === 'needs_review', 'two independent accuracy reports mark the listing Needs Review');
  await expectError(`insert into public.reports (target_type, target_id, reason) values ('resource', $1, 'spam')`, [res1.id], /reports_one_per_user|duplicate key/, 'one report per person per item');

  const aliceItems = (await db.query(`select id from public.resources where submitted_by = $1 order by created_at limit 2`, [A])).rows.map(r => r.id);
  for (const uid of [B, C, D]) {
    await asRole('authenticated', uid);
    for (const id of aliceItems) {
      try { await db.query(`insert into public.reports (target_type, target_id, reason) values ('resource', $1, 'spam')`, [id]); } catch { /* already reported this item */ }
    }
  }
  await asRole('authenticated', A);
  const susp = await db.query(`select public.my_status() s`);
  ok(susp.rows[0].s.suspended_until !== null, 'spam reports from 3 people on 2+ items trigger a 30-day suspension');
  const days = (new Date(susp.rows[0].s.suspended_until) - Date.now()) / 86400000;
  ok(days > 29 && days <= 30.01, 'suspension lasts 30 days, not permanently');
  await expectError(`insert into public.reviews (resource_id, body) values ($1, 'trying to post while suspended')`, [aliceItems[0]], /SUSPENDED:/, 'suspended account cannot post (enforced in database)');
  const browse = await db.query(`select count(*)::int n from public.resources`);
  ok(browse.rows[0].n > 0, 'suspended account can still browse');
  const ownSusp = await db.query(`select count(*)::int n from public.suspensions`);
  ok(ownSusp.rows[0].n === 1, 'suspended person can see their own suspension only');
  await asRole('authenticated', B);
  const otherSusp = await db.query(`select count(*)::int n from public.suspensions`);
  ok(otherSusp.rows[0].n === 0, "others cannot see someone's suspension");
  const revs = await db.query(`select count(*)::int n from public.revisions`).catch(() => ({ rows: [{ n: 0 }] }));
  ok(revs.rows[0].n === 0, 'revision history is hidden from non-admins');

  console.log('\nExpanded fields (migration 003)');
  await asRole('authenticated', D);
  const rich = await db.query(`insert into public.resources (title, description, category, subcategory, subjects, country_code, mode, website_url, application_url,
      grade_min, grade_max, education_levels, eligibility_scope, eligible_countries, compensation, compensation_amount, compensation_currency, compensation_period,
      application_fee, time_commitment, hours_per_week, program_start, program_end, research_key, verification_note)
    values ('Online neuroscience mentorship', 'Weekly online mentorship pairing secondary students with neuroscience researchers for a project.', 'mentorship', 'Research mentorship',
      array['neuroscience','psychology'], 'gb', 'remote', 'https://example.org/neuro', 'https://example.org/neuro/apply',
      9, 12, array['secondary'], 'specific_countries', array['gb','ie'], 'stipend', 300, 'gbp', 'total', 'none', 'part_time', 4, '2027-06-01', '2027-08-01',
      'sneaky-key', 'I verified myself') returning *`);
  const rr = rich.rows[0];
  ok(rr.subjects.length === 2 && rr.eligible_countries.join() === 'GB,IE' && rr.compensation_currency === 'GBP', 'new fields saved and normalized (subjects, countries, currency)');
  ok(rr.research_key === null && rr.verification_note === null, 'visitors cannot set research-only fields');
  ok(rr.app_url_key === 'example.org/neuro/apply', 'application link normalized for duplicate checks');
  await expectError(`insert into public.resources (title, description, category, country_code, mode, website_url, subjects) values ('Bad subject test', 'Testing that an unknown subject slug is rejected by the database.', 'research', 'GB', 'remote', 'https://example.org/b', array['astrology'])`, [], /BAD_SUBJECT/, 'unknown subjects are rejected');
  await expectError(`insert into public.resources (title, description, category, country_code, mode, website_url, application_url) values ('Another different title', 'Same application link as an existing listing should be flagged as duplicate.', 'research', 'GB', 'remote', 'https://example.org/c', 'http://www.example.org/neuro/apply/')`, [], /DUPLICATE:/, 'same application link (any URL form) is a duplicate');
  await expectError(`insert into public.resources (title, description, category, country_code, mode, website_url, grade_min, grade_max) values ('Bad grades listing', 'Grade range is backwards and should be rejected by a constraint.', 'research', 'GB', 'remote', 'https://example.org/d', 12, 9)`, [], /resources_x_grades|check constraint/, 'invalid grade range rejected');
  await asRole('service_role');
  const svc = await db.query(`update public.resources set research_key = 'batch-001:neuro', verification_note = 'Deadline not yet announced' where id = $1 returning research_key`, [rr.id]);
  ok(svc.rows[0].research_key === 'batch-001:neuro', 'research import (service role) can set research keys and notes');
  await asRole('anon');
  const subj = await db.query(`select count(*)::int n from public.subjects`);
  ok(subj.rows[0].n >= 30, 'subject taxonomy readable by visitors');
  const cats = await db.query(`select count(*)::int n from public.categories`);
  ok(cats.rows[0].n >= 60, 'opportunity, service, place and organization categories available');

  console.log('\nAll-ages directory (migration 004)');
  await asRole('authenticated', B);
  const toilet = await db.query(`insert into public.resources (title, description, category, country_code, city, lat, lng, mode, hours_text, accessibility, open_24_7, audiences, cost_type)
    values ('Public toilet at Praça do Comércio', 'Public toilet on the east side of the square, free of charge, with a baby-changing table.', 'public_toilet', 'PT', 'Lisbon', 38.7076, -9.1365, 'in_person',
      'Daily 8:00-20:00', 'accessible', false, array['all_ages'], 'free') returning listing_type, verification_status, source_type`);
  ok(toilet.rows[0].listing_type === 'place' && toilet.rows[0].source_type === 'people_sent', 'a small public place can be submitted without a website and stays People Sent');
  await expectError(`insert into public.resources (title, description, category, country_code, mode, website_url) values ('Coding bootcamp listing', 'An opportunity listing must still include a link to its source or website.', 'education_program', 'PT', 'remote', null)`, [], /URL_REQUIRED/, 'opportunities still need a website');
  await expectError(`insert into public.resources (title, description, category, country_code, city, lat, lng, mode) values ('Street cleanup day', 'One-time neighbourhood cleanup; this needs a date so it can expire.', 'event', 'PT', 'Porto', 41.15, -8.61, 'in_person')`, [], /EVENT_DATE_REQUIRED/, 'one-time events need a date');
  await expectError(`insert into public.resources (title, description, category, country_code, city, lat, lng, mode, event_date) values ('Old cleanup day', 'This event already happened and cannot be added as a new listing.', 'event', 'PT', 'Porto', 41.15, -8.61, 'in_person', '2020-01-01')`, [], /EVENT_IN_PAST/, 'events in the past are refused');
  const ev1 = await db.query(`insert into public.resources (title, description, category, country_code, city, lat, lng, mode, event_date) values ('Riverside cleanup morning', 'One-time volunteer cleanup along the river; bring gloves, everything else provided.', 'event', 'PT', 'Porto', 41.14, -8.61, 'in_person', current_date + 3) returning id, recurrence, listing_type`);
  ok(ev1.rows[0].recurrence === 'one_time' && ev1.rows[0].listing_type === 'event', 'events are stored as one-time listings');
  const shelter = await db.query(`insert into public.resources (title, description, category, country_code, city, lat, lng, address_public, mode, location_confidential, contact_phone, access_methods)
    values ('Women''s refuge intake line', 'Confidential refuge for women and children; the address is shared only after an intake call.', 'family_violence_support', 'PT', 'Lisbon', 38.72, -9.14, 'Rua Secreta 1', 'in_person', true, '+351 800 202 148', array['phone']) returning lat, lng, address_public`);
  ok(shelter.rows[0].lat === null && shelter.rows[0].address_public === null, 'confidential locations are never stored with a pin or address');
  const helpline = await db.query(`insert into public.resources (title, description, category, country_code, mode, website_url, coverage_level, service_area, access_methods, languages_served, open_24_7)
    values ('National youth helpline (test)', 'Free, confidential phone and chat support for young people anywhere in the country.', 'crisis_helpline', 'PT', 'remote', 'https://example.org/helpline', 'country', 'All of Portugal', array['phone','chat','phone'], array['PT','EN'], true) returning access_methods, languages_served`);
  ok(helpline.rows[0].access_methods.length === 2 && helpline.rows[0].languages_served.includes('pt'), 'access methods de-duplicated, languages normalized');
  await expectError(`insert into public.resources (title, description, category, country_code, mode, website_url, audiences) values ('Bad audience listing', 'Unknown audience labels must be rejected by the database.', 'social_group', 'PT', 'remote', 'https://example.org/x', array['aliens'])`, [], /audiences|check constraint/, 'unknown audiences are rejected');
  const food = await db.query(`insert into public.resources (title, description, category, country_code, region, mode, website_url, coverage_level, service_area)
    values ('Regional food bank network (test)', 'Food bank network serving the whole region through partner pantries; no single pin.', 'food_assistance', 'PT', 'Algarve', 'in_person', 'https://example.org/food', 'region', 'Algarve') returning id`);
  ok(food.rows.length === 1, 'region-wide services can be listed without a made-up pin');
  await asRole('service_role');
  await db.query(`update public.resources set event_date = current_date - 2, event_end = current_date - 1 where id = $1`, [ev1.rows[0].id]);
  const exp = await db.query(`select public.expire_past_events() n`);
  ok(exp.rows[0].n === 1, 'past one-time events are marked expired by the scheduled job');
  await asRole('authenticated', C);
  const corr = await db.query(`insert into public.corrections (resource_id, field, suggested_value) values ($1, 'hours', 'Now open until 22:00') returning status`, [helpline.rows.length ? (await db.query(`select id from public.resources where category='public_toilet' limit 1`)).rows[0].id : null]);
  ok(corr.rows[0].status === 'open', 'visitors can report changed hours (reviewed before use)');

  console.log('\nDocuments, funding, provenance, parent facilities (migration 005)');
  await asRole('service_role');
  await asRole('authenticated', D);
  const parentRow = (await db.query(`select id from public.resources where category='public_toilet' limit 1`)).rows[0];
  const sub = await db.query(`insert into public.resources (title, description, category, country_code, mode, website_url, source_key, source_license, map_layer, documents_status, required_documents, application_steps)
    values ('Free tax filing clinic (test)', 'Volunteers help people on low incomes file their tax return for free, by appointment.', 'tax_help', 'PT', 'remote', 'https://example.org/tax', 'paris-sanisettes', 'ODbL', 'optional', 'specified',
      '[{"name":"Proof of identity","stage":"application"},{"name":"Last year''s tax statement","stage":"at_visit","note":"original or copy"}]'::jsonb, array['Book an appointment','Bring the documents']) returning source_key, source_license, map_layer, jsonb_array_length(required_documents) n`);
  ok(sub.rows[0].source_key === null && sub.rows[0].source_license === null && sub.rows[0].map_layer === 'main', 'public submissions cannot claim a research source, licence or hidden map layer');
  ok(sub.rows[0].n === 2, 'required documents are stored as a structured list');
  await expectError(`insert into public.resources (title, description, category, country_code, mode, website_url, required_documents) values ('Bad documents list', 'Documents must be objects with a name and a known stage.', 'tax_help', 'PT', 'remote', 'https://example.org/t2', '[{"stage":"whenever"}]'::jsonb)`, [], /BAD_DOCUMENTS/, 'malformed document lists are refused');
  const child = await db.query(`insert into public.resources (title, description, category, country_code, city, lat, lng, mode, parent_id, facility_features)
    values ('Baby change room in the square', 'Baby change room next to the toilets in the square; free and open during park hours.', 'public_toilet', 'PT', 'Lisbon', 38.7077, -9.1366, 'in_person', $1, array['baby_change']) returning parent_id`, [parentRow.id]);
  ok(child.rows[0].parent_id === parentRow.id, 'a facility can be linked to its parent location');
  await expectError(`insert into public.resources (title, description, category, country_code, mode, website_url, funding_covers) values ('Bad funding listing', 'Funding coverage values must come from the allowed list.', 'scholarship', 'PT', 'remote', 'https://example.org/s', array['yachts'])`, [], /funding_covers|check constraint/, 'unknown funding coverage values are refused');

  console.log('\nProfiles');
  await asRole('authenticated', B);
  const pUpd = await db.query(`update public.profiles set display_name = 'evil' where id = $1 returning id`, [A]);
  ok(pUpd.rows.length === 0, "cannot rename someone else's profile");
  const pOwn = await db.query(`update public.profiles set display_name = 'Bob B.' where id = $1 returning display_name`, [B]);
  ok(pOwn.rows[0]?.display_name === 'Bob B.', 'can change own display name');

  console.log('\nAdmin');
  await asRole('authenticated', ADMIN);
  await expectError(`select public.admin_set_status($1, 'verified', '', 'no evidence')`, [res1.id], /EVIDENCE_REQUIRED/, 'Verified requires an evidence link');
  await db.query(`select public.admin_set_status($1, 'verified', 'https://example.org/official', 'Checked official page')`, [res1.id]);
  const ver = await db.query(`select verification_status, source_type from public.resources where id = $1`, [res1.id]);
  ok(ver.rows[0].verification_status === 'verified' && ver.rows[0].source_type === 'people_sent', 'admin can verify; source label stays People Sent');
  const ev = await db.query(`select count(*)::int n from public.verification_evidence where resource_id = $1`, [res1.id]);
  ok(ev.rows[0].n >= 2, 'status changes are recorded as verification evidence');
  const revAdmin = await db.query(`select count(*)::int n from public.revisions where record_id = $1`, [res1.id]);
  ok(revAdmin.rows[0].n > 0, 'revision history is recorded and visible to admins');
  await db.query(`select public.admin_lift_suspension($1)`, [A]);
  await asRole('authenticated', A);
  const lifted = await db.query(`select public.my_status() s`);
  ok(lifted.rows[0].s.suspended_until === null, 'admin can lift a suspension');

  console.log('\nCommunity needs');
  await asRole('authenticated', D);
  const need = await db.query(`insert into public.community_needs (need_type, title, description, country_code, city, lat, lng)
    values ('missing_resource', 'Free evening tutoring for adults', 'There is no free evening tutoring for adults learning to read in our area.', 'ke', 'Nairobi', -1.2863891, 36.8172449) returning *`);
  ok(need.rows[0].lat === -1.286 && need.rows[0].user_id === D, 'need saved with approximate (rounded) location');
  await db.query(`insert into public.need_supports (need_id) values ($1)`, [need.rows[0].id]);
  await db.query(`insert into public.need_responses (need_id, body, link_url) values ($1, 'The city library runs an adult literacy program.', 'https://example.org/literacy')`, [need.rows[0].id]);
  const nc = await db.query(`select support_count, response_count from public.community_needs where id = $1`, [need.rows[0].id]);
  ok(nc.rows[0].support_count === 1 && nc.rows[0].response_count === 1, 'need support and response counters work');

  console.log('\nService role (monthly job)');
  await asRole('service_role');
  const job = await db.query(`update public.resources set last_checked_at = now(), check_failures = 0 where source_type = 'ai_found' returning id`);
  ok(true, `monthly job can update AI Found listings (${job.rows.length} rows)`);

  console.log('\nResearch batch import (rows exactly as import-batch.mjs writes them)');
  {
    const { readdirSync, readFileSync } = await import('node:fs');
    const lib = await import('./research-lib.mjs');
    const today = new Date().toISOString().slice(0, 10);
    const dir = new URL('../research/batches/', import.meta.url);
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
      const batch = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
      const existing = (await db.query(`select r.id, r.research_key, r.title, r.description, r.country_code, r.city, r.source_url, r.website_url, r.application_url, r.source_type, o.name as _org_name
        from public.resources r left join public.organizations o on o.id = r.organization_id`)).rows;
      const plan = lib.buildPlan(batch.listings, existing, { strict: (batch.format ?? 1) >= 2 });
      let okRows = 0; const errs = [];
      await db.exec('begin');
      for (const p of plan.filter((x) => x.action === 'create' || x.action === 'update')) {
        const o = p.listing.organization;
        const orgId = lib.orgIdFromName(o.name);
        await db.query(`insert into public.organizations (id, name, website_url, source_url, country_code, source_type, verification_status)
          values ($1,$2,$3,$4,$5,'ai_found','unverified') on conflict (id) do nothing`, [orgId, o.name, o.website_url ?? null, o.website_url ?? p.listing.source_url, o.country_code ?? p.listing.country_code]);
        const row = lib.toRow(p.listing, orgId, today);
        if (p.action === 'update') row.id = p.targetId;
        const cols = Object.keys(row);
        try {
          await db.query(`savepoint s`);
          await db.query(`insert into public.resources (${cols.join(',')}) values (${cols.map((_, i) => '$' + (i + 1)).join(',')})
            on conflict (id) do update set ${cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`).join(',')}`, cols.map((c) => row[c]));
          await db.query(`release savepoint s`);
          okRows++;
        } catch (e) { await db.query(`rollback to savepoint s`); errs.push(`${p.listing.key}: ${e.message}`); }
      }
      await db.exec('rollback');
      ok(errs.length === 0, `${f}: ${okRows} rows accepted by the database${errs.length ? ' — ' + errs.join('; ') : ''}`);
      ok(!plan.some((p) => p.action === 'update' && existing.find((r) => r.id === p.targetId)?.source_type === 'people_sent'), `${f}: no community listing would be modified`);
    }
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
