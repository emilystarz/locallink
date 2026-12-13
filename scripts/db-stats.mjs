#!/usr/bin/env node
// Read-only database summary for research reports. Runs in GitHub Actions only (needs the service-role secret).
// Usage: node scripts/db-stats.mjs   — prints a Markdown summary and writes it to the step summary.
import { createClient } from '@supabase/supabase-js';
import { appendFileSync } from 'node:fs';

const URL_ = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(URL_) || !KEY) { console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.'); process.exit(1); }
const db = createClient(URL_, KEY, { auth: { persistSession: false } });

const rows = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await db.from('resources')
    .select('source_type,verification_status,is_expired,availability,mode,country_code,category_id,status')
    .range(from, from + 999);
  if (error) { console.error(error.message); process.exit(1); }
  rows.push(...data);
  if (data.length < 1000) break;
}
const count = async (t) => { const { count: n, error } = await db.from(t).select('*', { count: 'exact', head: true }); return error ? `error: ${error.message}` : n; };
const tally = (f) => Object.entries(rows.reduce((c, r) => { const k = f(r) ?? '—'; c[k] = (c[k] ?? 0) + 1; return c; }, {})).sort((a, b) => b[1] - a[1]);
const out = [];
const log = (s = '') => out.push(s);
const table = (title, pairs) => { log(`### ${title}`); log(''); log('| Value | Count |'); log('|---|---|'); pairs.forEach(([k, v]) => log(`| ${k} | ${v} |`)); log(''); };
log(`## Database summary (${new Date().toISOString().slice(0, 10)})`); log('');
log(`Listings: **${rows.length}** · reviews: ${await count('reviews')} · recommendations: ${await count('recommendations')} · organizations: ${await count('organizations')}`); log('');
table('By source', tally((r) => r.source_type));
table('By verification status', tally((r) => r.verification_status));
table('Expired', tally((r) => (r.is_expired ? 'expired' : 'current')));
table('By availability', tally((r) => r.availability));
table('By format', tally((r) => r.mode));
table('By category', tally((r) => r.category_id));
table('By country', tally((r) => r.country_code));
const text = out.join('\n');
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + '\n');
