// Imports the verified import-candidate file into the DISPOSABLE test database twice (second run must change nothing),
// then reconciles: every record present once, all Verified, no duplicates, community content untouched.
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const URL_ = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(URL_)) { console.log('::error::reconcile runs only against a local disposable database'); process.exit(1); }
const db = createClient(URL_, KEY, { auth: { persistSession: false } });
const file = 'research/import/verified-opportunities.json';
const recs = JSON.parse(readFileSync(file, 'utf8')).listings;
const lines = ['# Import test: verified opportunity candidates → disposable database', ''];
let failed = 0;
const check = (ok, name, info = '') => { if (!ok) failed++; lines.push(`- ${ok ? 'PASS' : 'FAIL'} — ${name}${info ? ` (${info})` : ''}`); };
async function count(q) { const { count, error } = await q; if (error) throw error; return count; }
const before = { people: await count(db.from('resources').select('id', { count: 'exact', head: true }).eq('source_type', 'people_sent')),
  reviews: await count(db.from('reviews').select('id', { count: 'exact', head: true })) };
const run = (n) => {
  const t0 = Date.now();
  try { const o = execFileSync('node', ['scripts/import-batch.mjs', file, '--apply', '--limit', String(recs.length + 10)], { encoding: 'utf8', maxBuffer: 64e6 }); lines.push(`Run ${n}: ${((Date.now() - t0) / 1000).toFixed(1)} s`); return o; }
  catch (e) { const o = String(e.stdout || ''); console.log(`Run ${n} exited ${e.status}. Last output:\n` + o.split('\n').filter((l) => !/^\| create \|/.test(l)).slice(-60).join('\n')); check(false, `import run ${n} completed`, `exit ${e.status}`); return o; }
};
const o1 = run(1);
const written1 = Number((o1.match(/(?:Wrote|written)[^\d]*(\d+)/i) || [])[1] ?? NaN);
const o2 = run(2);
const created2 = Number((o2.match(/\| create \|\s*(\d+)/) || [])[1] ?? 0);
const ids = recs.map((r) => r.key);
let rows = [];
for (let i = 0; i < ids.length; i += 200) {
  const { data, error } = await db.from('resources').select('id,research_key,verification_status,title,source_key').in('research_key', ids.slice(i, i + 200));
  if (error) throw error; rows = rows.concat(data);
}
const byKey = new Map(); let dup = 0;
for (const r of rows) { if (byKey.has(r.research_key)) dup++; byKey.set(r.research_key, r); }
check(byKey.size === recs.length, 'every verified candidate is in the database exactly once', `${byKey.size} of ${recs.length}`);
check(dup === 0, 'no duplicate rows for a research key', `${dup}`);
check(rows.every((r) => r.verification_status === 'verified'), 'every imported candidate is Verified', `${rows.filter((r) => r.verification_status !== 'verified').length} not verified`);
check(created2 === 0, 'a second import of the same file creates nothing (idempotent)', `${created2} created on run 2`);
const after = { people: await count(db.from('resources').select('id', { count: 'exact', head: true }).eq('source_type', 'people_sent')),
  reviews: await count(db.from('reviews').select('id', { count: 'exact', head: true })) };
check(after.people === before.people && after.reviews === before.reviews, 'community listings and reviews unchanged', JSON.stringify({ before, after }));
lines.push('', `Wrote on run 1: ${written1}`, '', failed ? `## Result: ${failed} FAILED` : '## Result: all checks passed');
writeFileSync('tests/import/report.md', lines.join('\n') + '\n'); console.log(lines.join('\n')); process.exit(failed ? 1 : 0);
