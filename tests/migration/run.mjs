#!/usr/bin/env node
// Migration test on a DISPOSABLE local Supabase (started by the "Test migrations and map" workflow).
// Never point this at production: it refuses any API URL that is not localhost.
//
//   1. apply 001–003 (the live schema today), create users through Auth, seed production-like data
//   2. baseline behaviour tests (RLS, auth, triggers) on the old schema
//   3. catalog + per-table data digests  (before)
//   4. recovery snapshot (000), apply 004, 005, 006 — twice (re-run safety)
//   5. catalog + digests (after): every pre-existing row and value must be unchanged
//   6. rollback 006→005→004, compare schema and data with "before", compare with the snapshot, re-apply
//   7. behaviour tests again on the new schema + new-rule tests
//   8. ODbL extract test
// Writes tests/migration/report.md and exits non-zero on any failure.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';

const { DB_URL, API_URL, ANON_KEY, SERVICE_ROLE_KEY } = process.env;
if (!/^(postgres(ql)?:\/\/[^@]+@(127\.0\.0\.1|localhost)[:/])/.test(DB_URL ?? '') || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(API_URL ?? '')) {
  console.error('Refusing to run: DB_URL and API_URL must point to a local, disposable Supabase.'); process.exit(2);
}
const root = new URL('../../', import.meta.url);
const md = []; const log = (s = '') => { console.log(s); md.push(s); };
let failures = 0;
const check = (cond, label, detail = '') => { if (!cond) failures++; log(`- ${cond ? 'PASS' : '**FAIL**'} — ${label}${detail ? ` (${detail})` : ''}`); return cond; };

const db = new pg.Client({ connectionString: DB_URL }); await db.connect();
const q = async (sql, params) => (await db.query(sql, params)).rows;
const psql = (file, vars = {}) => execFileSync('psql', [DB_URL, '-v', 'ON_ERROR_STOP=1', '-q', ...Object.entries(vars).flatMap(([k, v]) => ['-v', `${k}=${v}`]), '-f', new URL(file, root).pathname], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const apply = (file) => { const t0 = Date.now(); psql(file); return Date.now() - t0; };

// ---------------- catalog snapshot ----------------
async function catalog() {
  const cols = await q(`select table_name t, column_name c, data_type ty, is_nullable n, column_default d from information_schema.columns where table_schema='public' order by 1,2`);
  const cons = await q(`select conrelid::regclass::text t, conname n, pg_get_constraintdef(oid) d from pg_constraint where connamespace='public'::regnamespace order by 1,2`);
  const idx = await q(`select tablename t, indexname n, indexdef d from pg_indexes where schemaname='public' order by 1,2`);
  const fns = await q(`select p.proname n, pg_get_function_identity_arguments(p.oid) a, md5(pg_get_functiondef(p.oid)) h from pg_proc p where pronamespace='public'::regnamespace and prokind='f' order by 1,2`);
  const trg = await q(`select c.relname t, g.tgname n, g.tgenabled e from pg_trigger g join pg_class c on c.oid = g.tgrelid where not g.tgisinternal and c.relnamespace='public'::regnamespace order by 1,2`);
  const pol = await q(`select tablename t, policyname n, cmd, qual, with_check w from pg_policies where schemaname='public' order by 1,2`);
  const rls = await q(`select relname t, relrowsecurity r from pg_class where relnamespace='public'::regnamespace and relkind='r' order by 1`);
  const key = (o) => Object.values(o).join(' ');
  return { cols: new Map(cols.map((r) => [`${r.t}.${r.c}`, key(r)])), cons: new Map(cons.map((r) => [`${r.t}.${r.n}`, r.d])), idx: new Map(idx.map((r) => [`${r.t}.${r.n}`, r.d])),
    fns: new Map(fns.map((r) => [`${r.n}(${r.a})`, r.h])), trg: new Map(trg.map((r) => [`${r.t}.${r.n}`, r.e])), pol: new Map(pol.map((r) => [`${r.t}.${r.n}`, key(r)])), rls: new Map(rls.map((r) => [r.t, String(r.r)])) };
}
function diff(a, b) {
  const out = {};
  for (const k of Object.keys(a)) {
    const added = [...b[k].keys()].filter((x) => !a[k].has(x)), removed = [...a[k].keys()].filter((x) => !b[k].has(x)),
      changed = [...a[k].keys()].filter((x) => b[k].has(x) && a[k].get(x) !== b[k].get(x));
    out[k] = { added, removed, changed };
  }
  return out;
}
const fmtDiff = (d) => Object.entries(d).map(([k, v]) => `| ${k} | ${v.added.length} | ${v.removed.length} | ${v.changed.length} | ${[...v.added.map((x) => '+' + x), ...v.removed.map((x) => '−' + x), ...v.changed.map((x) => '~' + x)].slice(0, 40).join(', ')}${v.added.length + v.removed.length + v.changed.length > 40 ? ' …' : ''} |`).join('\n');

// ---------------- per-row digests over a fixed column list, keyed by primary key ----------------
async function columnsNow() {
  const rows = await q(`select table_name t, array_agg(column_name::text order by ordinal_position) c from information_schema.columns where table_schema='public' and table_name in (select tablename from pg_tables where schemaname='public') group by 1`);
  const pks = await q(`select c.relname t, array_agg(a.attname::text order by a.attnum) k from pg_index i join pg_class c on c.oid=i.indrelid join pg_attribute a on a.attrelid=c.oid and a.attnum = any(i.indkey) where i.indisprimary and c.relnamespace='public'::regnamespace group by 1`);
  const pk = new Map(pks.map((r) => [r.t, r.k]));
  return new Map(rows.map((r) => [r.t, { cols: r.c, pk: pk.get(r.t) ?? r.c }]));
}
async function digests(colMap) {
  const out = new Map();
  for (const [t, { cols, pk }] of colMap) {
    const rows = await q(`select row(${pk.map((c) => `"${c}"`).join(',')})::text k, md5(row(${cols.map((c) => `"${c}"`).join(',')})::text) h from public."${t}"`);
    out.set(t, new Map(rows.map((r) => [r.k, r.h])));
  }
  return out;
}
function compareRows(before, after) {
  let kept = 0, changed = 0, missing = 0;
  for (const [k, h] of before) { const a = after.get(k); if (a === undefined) missing++; else if (a === h) kept++; else changed++; }
  return { kept, changed, missing, added: [...after.keys()].filter((k) => !before.has(k)).length };
}
/** Wait until the API (PostgREST) has reloaded its schema cache and sees (or no longer sees) a column. */
async function waitForColumn(col, present) {
  for (let i = 0; i < 40; i++) {
    const { error } = await anon.from('resources').select(`id,${col}`).limit(1);
    if (Boolean(error) !== present) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

// ---------------- auth users ----------------
const admin = createClient(API_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } });
async function user(email) {
  const password = 'Test-' + Math.random().toString(36).slice(2) + '-pw1!';
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const c = createClient(API_URL, ANON_KEY, { auth: { persistSession: false } });
  const s = await c.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  return { id: data.user.id, c, email, password };
}
const anon = createClient(API_URL, ANON_KEY, { auth: { persistSession: false } });

// ---------------- behaviour tests ----------------
async function behaviour(stage, A, B, ADM) {
  log(`\n### Behaviour on the ${stage} schema\n`);
  const { data: pub, error: e1 } = await anon.from('resources').select('id,hidden');
  const [{ n: visible }] = await q(`select count(*)::int n from public.resources where not hidden`);
  check(!e1 && pub.length === visible && pub.every((r) => !r.hidden), 'anonymous visitors see every non-hidden listing and no hidden one', `${pub?.length} of ${visible}`);
  const { data: own } = await B.c.from('resources').select('id').eq('id', '00000000-0000-4000-8000-0000000000b2');
  check(own?.length === 1, 'a submitter still sees their own hidden listing');
  const { data: adm } = await ADM.c.from('resources').select('id').eq('id', '00000000-0000-4000-8000-0000000000b2');
  check(adm?.length === 1, 'an admin sees hidden listings');
  const s = await A.c.auth.getSession();
  check(Boolean(s.data.session?.access_token), 'password sign-in works and returns a session');
  const { data: prof } = await A.c.from('profiles').select('id').eq('id', A.id);
  check(prof?.length === 1, 'the auth trigger created a profile for the new user');
  const title = `Free repair evening ${stage} ${Date.now() % 100000}`;
  const ins = await A.c.from('resources').insert({ title, description: 'Volunteers fix bikes and small appliances for free every Thursday evening.', category: 'volunteering',
    country_code: 'US', city: 'Boston', lat: 42.3 + Math.random() / 10, lng: -71.1 + Math.random() / 10, mode: 'in_person', website_url: 'https://repair.example.org/' + stage,
    source_type: 'ai_found', verification_status: 'verified' }).select('id,source_type,verification_status,submitted_by').single();
  check(!ins.error && ins.data.source_type === 'people_sent' && ins.data.verification_status === 'people_sent' && ins.data.submitted_by === A.id,
    'a signed-in user can add a listing; it is forced to People Sent and attributed to them', ins.error?.message ?? '');
  const upd = await B.c.from('resources').update({ description: 'Changed by someone else, which must not be allowed at all.' }).eq('id', ins.data?.id).select('id');
  check(!upd.error && upd.data.length === 0, 'another user cannot edit that listing');
  const upd2 = await A.c.from('resources').update({ description: 'Volunteers fix bikes and small appliances for free every Thursday evening, 6–9 pm.' }).eq('id', ins.data?.id).select('id');
  check(!upd2.error && upd2.data.length === 1, 'the owner can edit their listing', upd2.error?.message ?? '');
  const del = await A.c.from('resources').delete().eq('id', ins.data?.id).select('id');
  check(!del.error && del.data.length === 0, 'a normal user cannot delete listings');
  const an = await anon.from('resources').insert({ title: 'Anonymous insert attempt', description: 'This insert must be refused for visitors who are not signed in.', category: 'volunteering', country_code: 'US', city: 'Boston', lat: 42, lng: -71, mode: 'in_person', website_url: 'https://x.example.org' });
  check(Boolean(an.error), 'anonymous visitors cannot add listings');
  const rv = await B.c.from('reviews').insert({ resource_id: '00000000-0000-4000-8000-00000000000' + (stage === 'old' ? '6' : '7'), experience: 'visited', body: `Review on the ${stage} schema.` }).select('id').single();
  check(!rv.error, 'a signed-in user can review a listing', rv.error?.message ?? '');
  const { data: rvs } = await anon.from('reviews').select('id').limit(5);
  check((rvs?.length ?? 0) > 0, 'reviews are publicly readable');
  const hide = await ADM.c.from('resources').update({ hidden: true }).eq('id', ins.data?.id).select('hidden').single();
  check(!hide.error && hide.data?.hidden === true, 'an admin can hide a listing', hide.error?.message ?? '');
  return ins.data?.id;
}

async function newRules(A) {
  log('\n### New rules (004–006)\n');
  const r1 = await A.c.from('resources').insert({ title: 'Public toilet near the park entrance', description: 'Public toilet next to the park entrance, open during park hours for everyone.',
    category: 'public_toilet', country_code: 'US', city: 'Boston', lat: 42.31, lng: -71.09, mode: 'in_person',
    source_key: 'paris-sanisettes', source_license: 'ODbL', map_layer: 'optional', next_review_at: '2030-01-01' }).select('id,listing_type,source_key,source_license,map_layer,next_review_at').single();
  check(!r1.error && r1.data.listing_type === 'place', 'a place can be added without a website (004)', r1.error?.message ?? '');
  check(r1.data && r1.data.source_key === null && r1.data.source_license === null && r1.data.map_layer === 'main' && r1.data.next_review_at === null,
    'public submissions cannot set source, licence, map layer or review date (005)');
  const r2 = await A.c.from('resources').insert({ title: 'Statewide benefits helpline service', description: 'A phone line that helps residents apply for state benefits across the state.',
    category: 'public_benefits', country_code: 'US', city: 'Boston', mode: 'in_person', coverage_level: 'region', website_url: 'https://benefits.example.org',
    required_documents: [{ name: 'Proof of address', stage: 'application' }] }).select('id,lat').single();
  check(!r2.error && r2.data.lat === null, 'a region-wide service needs no map pin (004) and stores required documents (005)', r2.error?.message ?? '');
  const r3 = await A.c.from('resources').insert({ title: 'Bad documents attempt here', description: 'Required documents must be a list of objects with a name; this one is not.',
    category: 'public_benefits', country_code: 'US', city: 'Boston', mode: 'in_person', coverage_level: 'region', website_url: 'https://benefits2.example.org', required_documents: [{ stage: 'application' }] });
  check(Boolean(r3.error) && /BAD_DOCUMENTS/.test(r3.error.message), 'malformed required documents are refused (005)', r3.error?.message ?? 'accepted');
  const { data: cols, error: ce } = await anon.from('resources').select('id,listing_type,map_layer,source_attribution').limit(1);
  check(!ce && cols.length === 1, 'visitors can read the new columns', ce?.message ?? '');
  const bk = await fetch(`${API_URL}/rest/v1/resources?select=id&limit=1`, { headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}`, 'Accept-Profile': 'backup_before_004' } });
  check(!bk.ok, 'the recovery snapshot schema is not reachable through the API', `HTTP ${bk.status}`);
  const box = await anon.from('resources').select('id', { count: 'exact', head: true }).gte('lat', 42).lt('lat', 43).gte('lng', -72).lt('lng', -70).eq('map_layer', 'main');
  check(!box.error, 'bounds query used by the map works (006)', box.error?.message ?? `${box.count} rows`);
  const [plan] = await q(`explain (format json) select id from public.resources where map_layer='main' and lat >= 42 and lat < 43 and lng >= -72 and lng < -70`);
  log(`- Query plan for a map bounds query: ${JSON.stringify(plan['QUERY PLAN'][0].Plan['Node Type'])}${plan['QUERY PLAN'][0].Plan['Index Name'] ? ' on ' + plan['QUERY PLAN'][0].Plan['Index Name'] : ''} (small tables may use a sequential scan; see the map test for timings at 30k rows)`);
}

// ---------------- the built site against the current schema (SITE_URL: preview of a build pointed at this DB) ----------------
async function siteSmoke(label) {
  if (!process.env.SITE_URL) return;
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] }).catch(() => chromium.launch());
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  await ctx.addInitScript(() => { window.__LL_TEST__ = true; });
  await ctx.route(/tile\.openstreetmap\.org|nominatim/, (r) => r.abort());
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(process.env.SITE_URL + '#/');
  await page.waitForFunction(() => window.__llLoader && window.__llMap, null, { timeout: 60000 });
  for (const [lat, lng, z] of [[20, 10, 2], [42.35, -71.06, 12], [42.35, -71.06, 6]]) {
    await page.evaluate(([a, b, c]) => window.__llMap.setView([a, b], c, { animate: false }), [lat, lng, z]);
    await page.waitForTimeout(500);
    await page.waitForFunction(() => window.__llLoader.stats.inFlight === 0 && window.__llLoader.stats.queued === 0, null, { timeout: 60000 });
  }
  const st = await page.evaluate(() => ({ ...window.__llLoader.stats, banner: document.querySelector('.banner')?.textContent ?? null, cards: document.querySelectorAll('.card-list > *').length }));
  check(st.tilesError === 0 && !errs.length && !st.banner, `${label}: the site loads, the map loads places by area with no errors`, `${st.requests} requests, ${st.tilesLoaded} tiles, ${st.cards} listings in view${st.banner ? `, banner: ${st.banner}` : ''}${errs.length ? `, errors: ${errs.join(' | ')}` : ''}`);
  await page.goto(process.env.SITE_URL + '#/resource/00000000-0000-4000-8000-000000000001');
  await page.waitForTimeout(1500);
  check(await page.locator('h2.detail__title').count() === 1, `${label}: a listing page opens`);
  await browser.close();
}

// =====================================================================
log('# Migration test report (disposable local Supabase)\n');
log(`Run: ${new Date().toISOString()}`);
log('\n## 1. Old schema (001–003, as live today)\n');
for (const f of ['supabase/migrations/001_schema.sql', 'supabase/migrations/002_seed.sql', 'supabase/migrations/003_expanded_listings.sql']) log(`- applied ${f} in ${apply(f)} ms`);
const A = await user('a@test.local'), B = await user('b@test.local'), ADM = await user('admin@test.local');
psql('tests/migration/seed.sql', { user_a: A.id, user_b: B.id, admin_id: ADM.id });
log('- seeded: 62 listings (60 AI Found incl. 15 remote, 1 community, 1 hidden), organisation, reviews, recommendation, report, correction, need, evidence');
await behaviour('old', A, B, ADM);
await siteSmoke('Old schema (as live today) with the new site code');

const before = await catalog();
const colsBefore = await columnsNow();
const dataBefore = await digests(colsBefore);
const [{ n: authBefore }] = await q('select count(*)::int n from auth.users');

log('\n## 2. Apply 004 → 005 → 006 (with recovery snapshot first)\n');
log(`- snapshot 000 in ${apply('supabase/rollback/000_snapshot_before_004.sql')} ms`);
for (const f of ['004_all_ages_directory', '005_documents_funding_provenance', '006_map_indexes']) log(`- applied ${f} in ${apply(`supabase/migrations/${f}.sql`)} ms`);
for (const f of ['004_all_ages_directory', '005_documents_funding_provenance', '006_map_indexes']) apply(`supabase/migrations/${f}.sql`);
check(true, 'all three migrations re-run cleanly (idempotent)');

check(await waitForColumn('map_layer', true), 'the API sees the new columns after the migration (schema cache reloaded)');
const after = await catalog();
log('\n### Schema: before → after\n\n| Object | Added | Removed | Changed | Items |\n|---|---|---|---|---|');
log(fmtDiff(diff(before, after)));
const d1 = diff(before, after);
check(d1.cols.removed.length === 0 && d1.pol.removed.length === 0 && d1.pol.changed.length === 0 && d1.rls.changed.length === 0, 'no column, RLS policy or RLS setting removed or changed');

log('\n### Data preservation (every pre-existing row, every pre-existing column)\n\n| Table | Rows before | Unchanged | Changed | Missing | New rows added by the migration |\n|---|---|---|---|---|---|');
const dataAfter = await digests(colsBefore);
let allSame = true;
for (const [t, b] of dataBefore) {
  const c = compareRows(b, dataAfter.get(t) ?? new Map());
  if (c.changed || c.missing) allSame = false;
  log(`| ${t} | ${b.size} | ${c.kept} | ${c.changed ? `**${c.changed}**` : 0} | ${c.missing ? `**${c.missing}**` : 0} | ${c.added} |`);
}
check(allSame, 'every existing row keeps every existing value (including updated_at) after 004–006');
const [{ n: authAfter }] = await q('select count(*)::int n from auth.users');
check(authAfter === authBefore, 'auth users unchanged', `${authBefore} → ${authAfter}`);
const lt = await q(`select listing_type, count(*)::int n from public.resources group by 1 order by 1`);
log(`- listing_type backfill: ${lt.map((r) => `${r.listing_type} ${r.n}`).join(' · ')}`);
const [{ n: typed }] = await q(`select count(*)::int n from public.resources r join public.categories c on c.slug=r.category where r.listing_type <> c.kind`);
check(typed === 0, 'every listing has the listing type of its category');

log('\n## 3. Rollback 006 → 005 → 004, then re-apply\n');
for (const f of ['006_down', '005_down', '004_down']) log(`- ${f} in ${apply(`supabase/rollback/${f}.sql`)} ms`);
check(await waitForColumn('map_layer', false), 'the API stops seeing removed columns after the rollback');
const rolled = await catalog();
const d2 = diff(before, rolled);
log('\n| Object | Added | Removed | Changed | Items |\n|---|---|---|---|---|');
log(fmtDiff(d2));
const residual = Object.values(d2).reduce((n, v) => n + v.added.length + v.removed.length + v.changed.length, 0);
check(residual === 0, 'after rollback the schema is identical to before 004', `${residual} differences`);
const dataRolled = await digests(colsBefore);
check([...dataBefore].every(([t, b]) => { const c = compareRows(b, dataRolled.get(t) ?? new Map()); return !c.changed && !c.missing && !c.added; }), 'after rollback every table holds exactly the rows and values it had before 004');
const [{ ok: snapOk }] = await q(`select (select md5(string_agg(x, '|' order by x)) from (select row(r.*)::text x from backup_before_004.resources r) s)
  = (select md5(string_agg(x, '|' order by x)) from (select row(r.*)::text x from public.resources r) s) ok`);
check(snapOk, 'the recovery snapshot (000) matches the rolled-back resources table exactly');
await siteSmoke('After rollback');
for (const f of ['004_all_ages_directory', '005_documents_funding_provenance', '006_map_indexes']) apply(`supabase/migrations/${f}.sql`);
check(await waitForColumn('required_documents', true), 'the API sees the columns again after re-applying');
const reapplied = await catalog();
const d3 = diff(after, reapplied);
check(Object.values(d3).every((v) => !v.added.length && !v.removed.length && !v.changed.length), 're-applying after a rollback gives the same schema as the first apply');

log('\n## 4. Behaviour after migration\n');
await behaviour('new', A, B, ADM);
await siteSmoke('New schema (004–006)');
// a fresh user: the existing 5-per-hour contribution limit would otherwise stop user A (that limit is working as designed)
await newRules(await user('c@test.local'));

log('\n## 5. ODbL extract\n');
{
  const paris = [1, 2, 3].map((i) => ({ title: `Sanisette test ${i}`, description: 'Automatic public toilet used to test the ODbL extract end to end.', category: 'public_toilet', country_code: 'FR', city: 'Paris',
    lat: 48.85 + i / 1000, lng: 2.35, mode: 'in_person', source_type: 'ai_found', verification_status: 'unverified', source_key: 'paris-sanisettes', source_license: 'ODbL 1.0', source_attribution: 'Contains information from Sanisettes de Paris…', map_layer: 'main' }));
  const other = { title: 'Toronto library test', description: 'A library from another source that must never appear in the Paris ODbL extract.', category: 'library', country_code: 'CA', city: 'Toronto',
    lat: 43.7, lng: -79.4, mode: 'in_person', source_type: 'ai_found', verification_status: 'unverified', source_key: 'toronto-libraries', map_layer: 'main' };
  const ins = await admin.from('resources').insert([...paris, other]).select('id,source_key');
  check(!ins.error, 'test rows inserted with the service role', ins.error?.message ?? '');
  const env = { ...process.env, VITE_SUPABASE_URL: API_URL, VITE_SUPABASE_ANON_KEY: ANON_KEY };
  const run = () => { execFileSync('node', ['scripts/export-odbl.mjs'], { env, cwd: root.pathname }); return JSON.parse(readFileSync(new URL('public/data/paris-odbl-extract.json', root), 'utf8')); };
  const x1 = run();
  check(x1.count === 3 && x1.records.every((r) => r.source_key === 'paris-sanisettes'), 'the extract contains exactly the Paris-derived rows', `${x1.count} records`);
  check(!x1.records.some((r) => 'submitted_by' in r || 'report_count' in r), 'account and moderation fields are left out');
  check(/ODbL/.test(x1.licence) && /Open Database License/.test(x1.notice) && x1.sources.length === 2 && Boolean(x1.method), 'licence, notice, source links and method are in the extract header');
  const pid = ins.data?.find((r) => r.source_key === 'paris-sanisettes')?.id;
  await admin.from('resources').update({ hours_text: '06h00 - 22h00 (corrected)' }).eq('id', pid);
  const x2 = run();
  check(x2.records.find((r) => r.id === pid)?.hours_text === '06h00 - 22h00 (corrected)', 'a correction to a Paris record appears in the next extract');
  if (ins.data) await admin.from('resources').delete().in('id', ins.data.map((r) => r.id));
}

log(`\n## Result: ${failures ? `**${failures} FAILED**` : 'all checks passed'}`);
writeFileSync(new URL('tests/migration/report.md', root), md.join('\n') + '\n');
if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, md.join('\n') + '\n', { flag: 'a' });
await db.end();
process.exit(failures ? 1 : 0);
