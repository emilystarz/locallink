// Imports a research batch into Supabase. Run by .github/workflows/import-listings.yml.
//
//   node scripts/import-batch.mjs <batch.json>                 -> DRY RUN (default): reads the database, writes nothing
//   node scripts/import-batch.mjs <batch.json> --apply --limit 5 -> writes at most 5 listings
//   --only key1,key2                                             -> restrict to these research keys
//
// Safety rules (enforced here, not just documented):
//  - Community (People Sent) listings and organizations are never modified or deleted.
//  - Nothing is ever deleted. Rejected candidates are only reported.
//  - A candidate that matches a community listing is skipped and reported as a duplicate.
//  - A candidate that matches an existing AI Found listing updates that listing (same id), so
//    reviews, recommendations and history attached to it are kept.
//  - After writing, every row is read back and compared; only rows that read back correctly are
//    counted as imported.
import { createClient } from '@supabase/supabase-js';
import { readFileSync, appendFileSync } from 'node:fs';
import { buildPlan, toRow, orgIdFromName, normKey, normUrl, KIND, checklistTypeFor, checklistResult, listingId } from './research-lib.mjs';

const args = process.argv.slice(2);
const file = args.find((a) => a.endsWith('.json'));
const APPLY = args.includes('--apply');
const limitIdx = args.indexOf('--limit');
const LIMIT = limitIdx >= 0 ? Number(args[limitIdx + 1]) : Infinity;
const onlyIdx = args.indexOf('--only');
const ONLY = onlyIdx >= 0 ? new Set(args[onlyIdx + 1].split(',').map((s) => s.trim()).filter(Boolean)) : null;
const URL_ = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const out = [];
const log = (s = '') => { console.log(s); out.push(s); };
const fail = (m) => { console.log(`::error::${m}`); process.exit(1); };

if (!file) fail('Give the batch file, e.g. research/batches/2026-12-hs-01.json');
// A local disposable database (tests only) is allowed when the URL is on this machine; anything else must be a Supabase project URL.
const LOCAL_TEST_DB = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(URL_);
if (!LOCAL_TEST_DB && !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(URL_)) fail('SUPABASE_URL is missing or not a valid project URL.');
if (!KEY || /\s/.test(KEY)) fail('SUPABASE_SERVICE_ROLE_KEY is missing or contains spaces/line breaks.');
if (APPLY && !Number.isFinite(LIMIT)) fail('--apply needs --limit N, so large batches are never published by accident.');

const db = createClient(URL_, KEY, { auth: { persistSession: false } });
const batch = JSON.parse(readFileSync(file, 'utf8'));
let listings = batch.listings;
if (ONLY) listings = listings.filter((l) => ONLY.has(l.key));
// A record is importable only when its source is approved in research/sources/registry.json (research/VERIFICATION.md).
// TEST_DISPOSABLE_DB=1 is set only by the CI job that writes to a throwaway local database.
{
  const reg = JSON.parse(readFileSync(new URL('../research/sources/registry.json', import.meta.url), 'utf8'));
  const ok = new Set(reg.sources.filter((s) => ['approved', 'approved_with_conditions'].includes(s.approval)).map((s) => s.key));
  const pending = listings.filter((l) => l.summary_pending).length;
  if (pending && APPLY && process.env.TEST_DISPOSABLE_DB !== '1') fail(`${pending} record(s) still carry copied text awaiting a LocalLink summary (summary_pending).`);
  const blocked = [...new Set(listings.filter((l) => l.source_key && !ok.has(l.source_key)).map((l) => l.source_key))];
  if (blocked.length) {
    const msg = `Source(s) not approved in research/sources/registry.json: ${blocked.join(', ')}.`;
    if (APPLY && process.env.TEST_DISPOSABLE_DB !== '1') fail(msg + ' The owner must approve these sources before import.');
    console.log(`Warning: ${msg}`);
  }
}
const today = new Date().toISOString().slice(0, 10);

async function fetchAll(table, cols, soft = false) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select(cols).range(from, from + 999);
    if (error && soft) throw new Error(error.message);
    if (error) fail(`Reading ${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}
const orgs = await fetchAll('organizations', 'id,name,source_type,website_url,country_code');
const orgById = new Map(orgs.map((o) => [o.id, o]));
const BASE_COLS = 'id,research_key,title,description,country_code,city,source_url,website_url,application_url,source_type,organization_id,category,lat,lng';
// source_key exists from migration 005; before that every existing row has no source (and none is ODbL-derived)
const existing = (await fetchAll('resources', `${BASE_COLS},source_key`, true).catch(() => fetchAll('resources', BASE_COLS)))
  .map((r) => ({ ...r, _org_name: orgById.get(r.organization_id)?.name ?? '' }));
const peopleSentBefore = existing.filter((r) => r.source_type === 'people_sent').length;

const strict = (batch.format ?? 1) >= 2;
const plan = buildPlan(listings, existing, { strict, format: batch.format ?? 1 });
const counts = plan.reduce((c, p) => ((c[p.action] = (c[p.action] ?? 0) + 1), c), {});
log(`## LocalLink import — ${APPLY ? `APPLY (limit ${LIMIT})` : 'DRY RUN (nothing written)'}`);
log(`Batch: \`${file}\` — ${listings.length} candidates. Database before: ${existing.length} listings (${peopleSentBefore} from the community).`);
log('');
const byStatus = listings.reduce((c, l) => ((c[l.status] = (c[l.status] ?? 0) + 1), c), {});
log(`Candidates by status: ${Object.entries(byStatus).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
log('');
const tallyBy = (f) => Object.entries(listings.filter((l) => l.status !== 'rejected').reduce((c, l) => { const k = f(l) ?? '—'; c[k] = (c[k] ?? 0) + 1; return c; }, {})).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · ');
log(`By listing type: ${tallyBy((l) => KIND[l.category])}`);
log(`By format: ${tallyBy((l) => l.mode)}`);
log(`By country: ${tallyBy((l) => l.country_code)}`);
log(`By category: ${tallyBy((l) => l.category)}`);
log('');
log('| Plan | Count |'); log('|---|---|');
for (const [k, v] of Object.entries(counts)) log(`| ${k} | ${v} |`);
log('');
log('| Action | Key | Status | Title | Reason |'); log('|---|---|---|---|---|');
// large batches: list every non-create row (duplicates, rejects…) but only the first 100 creates
const shown = [...plan.filter((p) => p.action !== 'create').slice(0, 400), ...plan.filter((p) => p.action === 'create').slice(0, 100)];
for (const p of shown) log(`| ${p.action} | ${p.listing.key ?? ''} | ${p.listing.status ?? ''} | ${(p.listing.title ?? '').replace(/\|/g, '/')} | ${(p.reason ?? '').replace(/\|/g, '/')} |`);
if (shown.length < plan.length) log(`| … | ${plan.length - shown.length} more rows not shown | | | |`);

const writable = plan.filter((p) => p.action === 'create' || p.action === 'update');
const existingIds = new Set(existing.map((r) => r.id));
const batchIds = new Set(listings.map((l) => listingId(l.key)));
const sample = writable.slice(0, 3).map((p) => toRow(p.listing, '(org id)', today));
log(''); log('<details><summary>Sample rows that would be written</summary>'); log(''); log('```json'); log(JSON.stringify(sample, null, 2)); log('```'); log('</details>');

let imported = 0; const errors = []; const verifiedIds = [];
if (APPLY) {
  for (const p of writable.slice(0, LIMIT)) {
    const l = p.listing;
    for (let attempt = 1; attempt <= 3; attempt++) try {
      // organization: reuse a matching one (by name + country, or same website), else create an AI Found one
      const o = l.organization;
      let org = orgs.find((x) => normKey(x.name) === normKey(o.name) && (!x.country_code || x.country_code === (o.country_code ?? l.country_code)))
        ?? (o.website_url && orgs.find((x) => x.website_url && normUrl(x.website_url) === normUrl(o.website_url)));
      if (!org) {
        const row = { id: orgIdFromName(o.name), name: o.name, description: o.description ?? null, website_url: o.website_url ?? null,
          source_url: o.website_url ?? l.source_url, country_code: o.country_code ?? l.country_code, city: o.city ?? null,
          location_precision: 'city', language: o.language ?? 'en', source_type: 'ai_found', verification_status: 'unverified',
          last_checked_at: `${l.checked_at}T12:00:00Z` };
        const { data, error } = await db.from('organizations').upsert(row, { onConflict: 'id' }).select('id,name,source_type,website_url,country_code').single();
        if (error) throw new Error(`organization: ${error.message}`);
        org = data; orgs.push(org);
      }
      const row = toRow(l, org.id, today);
      // link to a parent facility only if the parent exists (in the database or earlier in this batch)
      if (row.parent_id && !existingIds.has(row.parent_id) && !batchIds.has(row.parent_id)) row.parent_id = null;
      if (p.action === 'update') row.id = p.targetId;
      // never touch a community row, even if something above went wrong
      const target = existing.find((r) => r.id === row.id);
      if (target && target.source_type !== 'ai_found') throw new Error('refusing to modify a community listing');
      const { error } = await db.from('resources').upsert(row, { onConflict: 'id' });
      if (error) throw new Error(error.message);
      const { data: back, error: e2 } = await db.from('resources').select('id,title,research_key,source_type,verification_status,source_url').eq('id', row.id).single();
      if (e2 || !back || back.title !== row.title || back.research_key !== row.research_key || back.source_type !== 'ai_found') throw new Error('read-back check failed');
      // audit trail: record how and when this listing was checked (once per source + date)
      if (l.evidence) {
        const ev = { resource_id: row.id, status_set: l.status === 'expired' ? 'expired' : row.verification_status, evidence_url: l.evidence.url,
          note: l.evidence.note ?? l.verification_note ?? null, source_kind: l.evidence.source_kind ?? null,
          checked_fields: l.evidence.checked_fields ?? Object.keys(l.evidence.checklist ?? {}).filter((k) => l.evidence.checklist[k] === 'confirmed'),
          checked_at: l.checked_at,
          ...(l.evidence.checklist ? {
            checklist_type: checklistTypeFor(l), checklist: l.evidence.checklist, process: l.evidence.process ?? null,
            counts_toward_goal: l.status === 'verified' && (l.map_layer ?? 'main') === 'main' && checklistResult(checklistTypeFor(l), l.evidence.checklist, { operatorDataset: l.evidence.operator_dataset === true }).ok,
          } : {}) };
        const { data: prior } = await db.from('verification_evidence').select('id').eq('resource_id', row.id).eq('evidence_url', ev.evidence_url).eq('checked_at', ev.checked_at).limit(1);
        if (!prior?.length) {
          const { error: e3 } = await db.from('verification_evidence').insert(ev);
          if (e3) throw new Error(`evidence: ${e3.message}`);
        }
      }
      imported++; verifiedIds.push(row.id);
      break;
    } catch (e) {
      // network blips are retried (the write is an idempotent upsert); data errors are reported at once
      if (/fetch failed|ECONNRESET|socket hang up|timeout/i.test(e.message) && attempt < 3) { await new Promise((r) => setTimeout(r, 1000 * attempt)); continue; }
      errors.push(`${l.key}: ${e.message}`); break;
    }
  }
  const after = await fetchAll('resources', 'id,source_type');
  const peopleSentAfter = after.filter((r) => r.source_type === 'people_sent').length;
  log(''); log(`### Result`);
  log(`Saved and read back: **${imported}**. Errors: ${errors.length}. Listings in database now: ${after.length}. Community listings before/after: ${peopleSentBefore}/${peopleSentAfter}.`);
  for (const e of errors) log(`- ${e}`);
  if (peopleSentAfter < peopleSentBefore) log('::error::Community listing count went down — investigate immediately.');
  await db.from('update_runs').insert({ finished_at: new Date().toISOString(), status: errors.length ? (imported ? 'partial' : 'failed') : 'success',
    summary: { kind: 'import', batch: file, candidates: listings.length, plan: counts, imported, errors, ids: verifiedIds } });
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, out.join('\n') + '\n');
process.exit(errors.length ? 1 : 0);
