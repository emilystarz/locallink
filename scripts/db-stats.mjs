#!/usr/bin/env node
// Read-only database summary for research reports. Runs in GitHub Actions only (needs the service-role secret).
// Usage: node scripts/db-stats.mjs   — prints a Markdown summary and writes it to the step summary.
import { createClient } from '@supabase/supabase-js';
import { appendFileSync } from 'node:fs';

const URL_ = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(URL_) || !KEY) { console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.'); process.exit(1); }
const db = createClient(URL_, KEY, { auth: { persistSession: false } });

async function fetchAll(table, cols) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select(cols).range(from, from + 999);
    if (error) return { error };
    out.push(...data);
    if (data.length < 1000) return { data: out };
  }
}
let v4 = true;
let res = await fetchAll('resources', 'id,source_type,verification_status,is_expired,availability,mode,country_code,category,listing_type,recurrence,audiences,lat');
if (res.error) { v4 = false; res = await fetchAll('resources', 'id,source_type,verification_status,is_expired,availability,mode,country_code,category,lat'); }
if (res.error) { console.error(res.error.message); process.exit(1); }
const rows = res.data;
// Progress toward the launch goal counts only listings verified under the format-2 standard:
// verified, current (not expired/closed), and backed by a structured evidence record from an official source.
const ev = v4 ? await fetchAll('verification_evidence', 'resource_id,status_set,source_kind,checked_fields') : { data: [] };
const strong = new Set((ev.data ?? []).filter((e) => e.status_set === 'verified' && e.source_kind && e.source_kind !== 'secondary' && (e.checked_fields ?? []).length >= 6).map((e) => e.resource_id));
const closedAv = ['closed', 'temporarily_closed', 'permanently_closed'];
const qualifying = rows.filter((r) => r.verification_status === 'verified' && !r.is_expired && !closedAv.includes(r.availability) && strong.has(r.id));
const count = async (t) => { const { count: n, error } = await db.from(t).select('*', { count: 'exact', head: true }); return error ? `error: ${error.message}` : n; };
const tally = (f) => Object.entries(rows.reduce((c, r) => { const k = f(r) ?? '—'; c[k] = (c[k] ?? 0) + 1; return c; }, {})).sort((a, b) => b[1] - a[1]);
const out = [];
const log = (s = '') => out.push(s);
const table = (title, pairs) => { log(`### ${title}`); log(''); log('| Value | Count |'); log('|---|---|'); pairs.forEach(([k, v]) => log(`| ${k} | ${v} |`)); log(''); };
log(`## Database summary (${new Date().toISOString().slice(0, 10)})`); log('');
log(`**VERIFIED, DISTINCT, CURRENT, USEFUL LISTINGS: ${qualifying.length} / 10,000**`); log('');
log(`(Verified in the database: ${rows.filter((r) => r.verification_status === 'verified').length}; only those re-checked under the evidence standard count.)`); log('');
log(`Listings: **${rows.length}** · reviews: ${await count('reviews')} · recommendations: ${await count('recommendations')} · organizations: ${await count('organizations')}`); log('');
table('By source', tally((r) => r.source_type));
if (v4) table('By listing type', tally((r) => r.listing_type));
if (v4) table('Qualifying verified by listing type', Object.entries(qualifying.reduce((c, r) => ((c[r.listing_type] = (c[r.listing_type] ?? 0) + 1), c), {})));
if (v4) table('Qualifying verified by country', Object.entries(qualifying.reduce((c, r) => ((c[r.country_code] = (c[r.country_code] ?? 0) + 1), c), {})).sort((a, b) => b[1] - a[1]));
if (v4) table('By recurrence', tally((r) => r.recurrence));
if (v4) table('By audience', Object.entries(rows.flatMap((r) => r.audiences?.length ? r.audiences : ['(none recorded)']).reduce((c, a) => ((c[a] = (c[a] ?? 0) + 1), c), {})).sort((a, b) => b[1] - a[1]));
table('Physical pins vs no pin', tally((r) => (r.mode === 'remote' ? 'remote' : r.lat != null ? 'pinned on map' : 'area-wide / confidential (no pin)')));
table('By verification status', tally((r) => r.verification_status));
table('Expired', tally((r) => (r.is_expired ? 'expired' : 'current')));
table('By availability', tally((r) => r.availability));
table('By format', tally((r) => r.mode));
table('By category', tally((r) => r.category));
table('By country', tally((r) => r.country_code));
const text = out.join('\n');
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + '\n');
