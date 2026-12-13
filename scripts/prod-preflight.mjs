// READ-ONLY production preflight for migrations 004–006.
// Sends only GET and HEAD requests to the Supabase REST API. It never writes, and it prints
// counts and names only — never row contents, user ids or submitted text.
// Compares the live public schema (as the REST API describes it) with what 001–003 should have
// produced, and checks whether live data has anything 004–006 would trip over.
import { readFileSync } from 'node:fs';

const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing'); process.exit(1); }
const H = { apikey: key, Authorization: `Bearer ${key}` };
const exp = JSON.parse(readFileSync('supabase/preflight/expected-schema.json', 'utf8'));

async function get(path, extra = {}) {
  const r = await fetch(`${url}/rest/v1/${path}`, { method: 'GET', headers: { ...H, ...extra } });
  if (!r.ok) throw new Error(`GET ${path.split('?')[0]} → ${r.status}`);
  return r;
}
async function count(table, filter = '') {
  const r = await fetch(`${url}/rest/v1/${table}?select=id${filter ? '&' + filter : ''}`,
    { method: 'HEAD', headers: { ...H, Prefer: 'count=exact', Range: '0-0' } });
  if (!r.ok) return `error ${r.status}`;
  return Number((r.headers.get('content-range') || '*/0').split('/')[1]);
}
async function distinct(table, col) {   // value → count, values only (no ids or text)
  const out = {}; let from = 0;
  for (;;) {
    const rows = await (await get(`${table}?select=${col}`, { Range: `${from}-${from + 999}` })).json();
    for (const r of rows) out[r[col] ?? 'null'] = (out[r[col] ?? 'null'] ?? 0) + 1;
    if (rows.length < 1000) break; from += 1000;
  }
  return out;
}

const problems = [], notes = [];
const spec = await (await get('', { Accept: 'application/openapi+json' })).json();
const live = Object.fromEntries(Object.entries(spec.definitions ?? {}).map(([t, d]) => [t, Object.keys(d.properties ?? {})]));

console.log('## 1. Schema: live vs expected after 001–003\n');
console.log('| Table | Expected columns | Live columns | Missing | Extra | 004–006 columns already present |');
console.log('|---|---|---|---|---|---|');
for (const [t, cols] of Object.entries(exp.before)) {
  const l = live[t];
  if (!l) { console.log(`| ${t} | ${cols.length} | not exposed | – | – | – |`); notes.push(`${t} not exposed through the API (cannot compare here; the SQL preflight covers it)`); continue; }
  const missing = cols.filter(c => !l.includes(c)), added = exp.added[t] ?? [];
  const already = added.filter(c => l.includes(c)), extra = l.filter(c => !cols.includes(c) && !added.includes(c));
  console.log(`| ${t} | ${cols.length} | ${l.length} | ${missing.join(', ') || 'none'} | ${extra.join(', ') || 'none'} | ${already.join(', ') || 'none'} |`);
  if (missing.length) problems.push(`${t}: columns missing in production: ${missing.join(', ')}`);
  if (extra.length) problems.push(`${t}: columns in production that 001–003 do not create: ${extra.join(', ')}`);
  if (already.length) problems.push(`${t}: some 004–006 columns already exist: ${already.join(', ')}`);
}
const unexpectedTables = Object.keys(live).filter(t => !exp.before[t]);
if (unexpectedTables.length) notes.push(`tables/views exposed but not in 001–003: ${unexpectedTables.join(', ')}`);

console.log('\n## 2. Categories\n');
const slugs = (await (await get('categories?select=slug')).json()).map(r => r.slug);
const missing003 = exp.categories_003.filter(s => !slugs.includes(s));
const extraCats = slugs.filter(s => !exp.categories_003.includes(s));
const collide = exp.categories_new.filter(s => slugs.includes(s));
console.log(`- live categories: ${slugs.length} (expected ${exp.categories_003.length})`);
console.log(`- expected but missing: ${missing003.join(', ') || 'none'}`);
console.log(`- present but not from 001–003: ${extraCats.join(', ') || 'none'}`);
console.log(`- slugs 004/005 insert that already exist (their color/sort would be overwritten): ${collide.join(', ') || 'none'}`);
if (missing003.length) problems.push(`categories missing: ${missing003.join(', ')}`);
if (collide.length) problems.push(`categories 004/005 would overwrite: ${collide.join(', ')}`);

console.log('\n## 3. Data that the new rules look at (counts only)\n');
const rc = await count('resources'); console.log(`- resources: ${rc} rows`);
const cat = await distinct('resources', 'category');
const orphan = Object.entries(cat).filter(([c]) => !slugs.includes(c));
console.log(`- resources whose category is not in categories: ${orphan.reduce((a, [, n]) => a + n, 0)}`);
if (orphan.length) problems.push(`resources with unknown category: ${orphan.map(([c, n]) => `${c}×${n}`).join(', ')}`);
const avail = await distinct('resources', 'availability'); console.log(`- availability values: ${JSON.stringify(avail)}`);
const okAvail = ['open', 'rolling', 'ongoing', 'closed', 'unknown', 'temporarily_closed', 'permanently_closed'];
const badAvail = Object.keys(avail).filter(v => !okAvail.includes(v));
if (badAvail.length) problems.push(`availability values 004's check would reject: ${badAvail.join(', ')}`);
console.log(`- verification_status values: ${JSON.stringify(await distinct('resources', 'verification_status'))}`);
console.log(`- hidden: ${JSON.stringify(await distinct('resources', 'hidden'))}`);
for (const [t, col] of [['corrections', 'field'], ['corrections', 'status'], ['verification_evidence', 'status_set']]) {
  try { console.log(`- ${t}.${col}: ${JSON.stringify(await distinct(t, col))}`); } catch (e) { console.log(`- ${t}.${col}: ${e.message}`); }
}
console.log('\n## 4. Row counts (write these down before the snapshot; the snapshot must match)\n');
for (const t of ['resources', 'categories', 'corrections', 'verification_evidence', 'reviews', 'reports', 'revisions', 'profiles', 'organizations', 'community_needs'])
  console.log(`- ${t}: ${t === 'categories' ? slugs.length : await count(t)}`);

console.log('\n## Result\n');
for (const n of notes) console.log(`- note: ${n}`);
if (problems.length) { for (const p of problems) console.log(`- PROBLEM: ${p}`); console.log('\nPreflight found differences. Do not run 004–006 until they are explained.'); }
else console.log('- No differences found in what the REST API can see. Triggers, functions, policies and constraint names are not visible here; run supabase/preflight/preflight.sql (read-only) in the SQL editor for those.');

// ---- Response compression on the live API (read-only; the same anonymous request every visitor's map makes) ----
console.log('\n## 5. Does the live API compress map responses?\n');
{
  const anon = process.env.SUPABASE_ANON_KEY;
  if (!anon) console.log('- anon key not provided; skipped');
  else {
    const q = `${url}/rest/v1/resources?select=id,title,category,lat,lng,description,address_public&lat=not.is.null&limit=300`;
    const r = await fetch(q, { headers: { apikey: anon, Authorization: `Bearer ${anon}`, 'Accept-Encoding': 'gzip, br' } });
    const body = Buffer.from(await r.arrayBuffer());
    console.log(`- HTTP ${r.status}; content-encoding: ${r.headers.get('content-encoding') ?? 'none'}; decoded bytes: ${body.length}; rows: ${JSON.parse(body.toString()).length}`);
    console.log('- (Node decodes automatically; content-encoding shows what travelled over the network.)');
  }
}
