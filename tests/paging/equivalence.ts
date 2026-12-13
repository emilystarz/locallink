// Equivalence test for server-side Discover/Remote filtering (src/lib/serverQuery.ts).
// For many filter combinations it checks, against the disposable database:
//   1. browser filter on the server's rows === browser filter on every row (no listing lost, none added);
//   2. when the plan is "exact", the server count equals the browser result count;
//   3. paging the server query 24 rows at a time returns every row exactly once.
// Bundled with esbuild and run by .github/workflows/test-migrations-and-map.yml. Read-only.
import { createClient } from '@supabase/supabase-js';
import { writeFileSync } from 'node:fs';
import { applyFilters, readFilters, type FilterState } from '../../src/lib/filters';
import { applyPlan, planServerQuery, serverOrder } from '../../src/lib/serverQuery';
import { PLACE_CATEGORIES, type Resource } from '../../src/lib/types';

const url = process.env.API_URL!, key = process.env.ANON_KEY!;
const sb = createClient(url, key, { auth: { persistSession: false } });
const lines: string[] = [];
let failed = 0;
const check = (ok: boolean, name: string, info = '') => { if (!ok) failed++; lines.push(`- ${ok ? 'PASS' : 'FAIL'} — ${name}${info ? ` (${info})` : ''}`); };

async function all(): Promise<Resource[]> {
  const out: Resource[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('resources').select('*').eq('hidden', false).not('category', 'in', `(${PLACE_CATEGORIES.join(',')})`).order('id').range(from, from + 999);
    if (error) throw error;
    out.push(...(data as Resource[]));
    if (data.length < 1000) return out;
  }
}

async function hasV4(): Promise<boolean> {
  const { error } = await sb.from('resources').select('listing_type').limit(1);
  return !error;
}

async function serverRows(f: FilterState, v4: boolean, remotePage: boolean) {
  const plan = planServerQuery(f, { v4 }, { remotePage });
  const rows: Resource[] = [];
  let count: number | null = null;
  const ids = new Set<string>();
  let dupes = 0;
  for (let from = 0; ; from += 24) {
    let q = applyPlan(sb.from('resources').select('*', { count: from === 0 ? 'exact' : undefined }), plan);
    for (const o of serverOrder(f.sort)) q = q.order(o.column, { ascending: o.ascending, nullsFirst: o.nullsFirst });
    const { data, error, count: c } = await q.range(from, from + 23);
    if (error) throw new Error(`${error.message} for ${JSON.stringify(plan.conditions)}`);
    if (from === 0) count = c;
    for (const r of data as Resource[]) { if (ids.has(r.id)) dupes++; ids.add(r.id); rows.push(r); }
    if (data.length < 24) break;
  }
  return { plan, rows, count, dupes };
}

const ctx = { orgName: new Map<string, string>(), categoryLabel: (c: string) => c };
const ids = (xs: { r: Resource }[]) => xs.map((x) => x.r.id).sort().join(',');

const everything = await all();
const v4 = await hasV4();
lines.push(`# Discover/Remote server filtering — equivalence test`, '', `Schema: ${v4 ? '004+ (new)' : '001–003 (old)'}; ${everything.length} non-place listings.`, '');

// Filter combinations built from values that actually occur in the data, plus edge cases.
const vals = <K extends keyof Resource>(k: K) => [...new Set(everything.flatMap((r) => { const v = r[k]; return Array.isArray(v) ? v : v == null ? [] : [v]; }).map(String))].slice(0, 4);
const cases: [string, Record<string, string>][] = [
  ['no filters', {}],
  ['sort by deadline', { sort: 'deadline' }],
  ...vals('category').map((v) => [`type ${v}`, { types: v }] as [string, Record<string, string>]),
  ['kinds opportunity', { kinds: 'opportunity' }],
  ['kinds service+organization', { kinds: 'service,organization' }],
  ...vals('mode').map((v) => [`format ${v}`, { formats: v }] as [string, Record<string, string>]),
  ...vals('subjects').map((v) => [`subject ${v}`, { subjects: v }] as [string, Record<string, string>]),
  ...vals('education_levels').map((v) => [`education ${v}`, { edu: v }] as [string, Record<string, string>]),
  ...vals('country_code').map((v) => [`country ${v}`, { country: v }] as [string, Record<string, string>]),
  ['worldwide', { worldwide: '1' }],
  ['verified only', { verification: 'verified' }],
  ['source ai_found', { source: 'ai_found' }],
  ['time part_time', { time: 'part_time' }],
  ['audiences students', { audiences: 'students' }],
  ['audiences older_adults+families', { audiences: 'older_adults,families' }],
  ['access phone', { access: 'phone' }],
  ['recurrence unknown', { recurrence: 'unknown' }],
  ['recurrence annual+ongoing', { recurrence: 'annual,ongoing' }],
  ['appointment walk_in+unknown', { appointment: 'walk_in,unknown' }],
  ['accessible', { accessible: '1' }],
  ['open 24/7', { open247: '1' }],
  ['optional layer shown', { layers: '1' }],
  ['keyword (browser only)', { q: 'program' }],
  ['money free (browser only)', { money: 'free' }],
  ['status open (browser only)', { status: 'open' }],
  ['age 16 (browser only)', { ageFrom: '16', ageTo: '16' }],
  ['open to CA (browser only)', { openTo: 'CA' }],
  ['combined: type + format + education', { types: vals('category')[0] ?? 'scholarship', formats: 'remote,hybrid', edu: 'undergraduate' }],
];

for (const [name, params] of cases) {
  for (const remotePage of [false, true]) {
    const f = readFilters(new URLSearchParams(params));
    const base = remotePage ? everything.filter((r) => r.mode === 'remote') : everything;
    const want = applyFilters(base, f, ctx);
    const got = await serverRows(f, v4, remotePage);
    const have = applyFilters(got.rows, f, ctx);
    const label = `${remotePage ? 'Remote' : 'Discover'} — ${name}`;
    check(ids(want) === ids(have), `${label}: same results as the browser filter`, `${want.length} expected, ${have.length} via server${got.plan.exact ? '' : `; browser-only: ${got.plan.clientOnly.join(', ')}`}`);
    if (got.plan.exact) check(got.count === want.length, `${label}: server count is exact`, `${got.count} vs ${want.length}`);
    check(got.dupes === 0 && got.rows.length === (got.count ?? got.rows.length), `${label}: paging returns each row once`, `${got.rows.length} rows, ${got.dupes} repeats`);
  }
}
lines.push('', failed ? `## Result: ${failed} check(s) failed` : '## Result: all checks passed');
writeFileSync('tests/paging/report.md', lines.join('\n') + '\n');
console.log(lines.join('\n'));
process.exit(failed ? 1 : 0);
