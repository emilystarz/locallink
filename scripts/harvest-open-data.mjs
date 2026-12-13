#!/usr/bin/env node
// Builds research batches from official open-data sources (scripts/harvest/sources.mjs).
//   node scripts/harvest-open-data.mjs paris-toilets,paris-fountains   → research/harvest/<source>.json
// Runs in GitHub Actions (the portals are not reachable from every environment).
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { SOURCES, monthsSince } from './harvest/sources.mjs';
import { REQUIRED_CHECKS, validateListing } from './research-lib.mjs';

const arg = process.argv[2] ?? '';
const names = arg === 'all' ? Object.keys(SOURCES).filter((k) => !SOURCES[k].big) : arg.split(',').map((s) => s.trim()).filter(Boolean);
if (!names.length) { console.error(`Usage: harvest-open-data.mjs <${Object.keys(SOURCES).join('|')}|all>[,...]`); process.exit(2); }
const today = new Date().toISOString().slice(0, 10);
const outDir = new URL('../research/harvest/', import.meta.url);
mkdirSync(outDir, { recursive: true });
const summary = [];
const ONGOING_FREE = { public_toilet: 'not_needed', drinking_water: 'not_needed', library: 'walk_in', free_wifi_computers: 'walk_in' };

for (const name of names) {
  const src = SOURCES[name];
  if (!src) { console.error(`unknown source ${name}`); process.exitCode = 1; continue; }
  console.log(`\n# ${name}: ${src.label}`);
  let rows, modified;
  try { ({ rows, modified } = await src.load()); } catch (e) { console.error(`  load failed: ${e.message}`); summary.push({ name, error: e.message }); process.exitCode = 1; continue; }
  const age = monthsSince(modified, today);
  const fresh = age != null && age <= 12;
  console.log(`  ${rows.length} records · dataset updated ${modified ?? 'unknown'}${age != null ? ` (${age.toFixed(1)} months ago)` : ''}`);
  const skipped = {}; const listings = []; const bad = [];
  if (rows[0]) console.log(`  fields: ${Object.keys(rows[0]).join(', ')}`);
  for (const r of rows) {
    let m;
    try { m = src.map(r); } catch (e) { m = { skip: `mapping error: ${e.message}` }; }
    if (m.skip) { skipped[m.skip] = (skipped[m.skip] ?? 0) + 1; continue; }
    const status = m._status ?? (fresh ? 'verified' : 'unverified');
    const checked = [...REQUIRED_CHECKS, m.hours_text && 'hours', m.accessibility && m.accessibility !== 'unknown' && 'accessibility', m.cost_type === 'free' && 'cost'].filter(Boolean);
    const l = {
      status, country_code: src.country, mode: 'in_person', recurrence: 'ongoing', coverage_level: 'address',
      audiences: m.audiences ?? ['all_ages'], appointment: m.appointment ?? ONGOING_FREE[m.category] ?? 'unknown', availability: 'ongoing',
      source_url: m.website_url || src.page, checked_at: today, eligibility: m.eligibility ?? null,
      ...Object.fromEntries(Object.entries(m).filter(([k]) => !k.startsWith('_'))),
      evidence: {
        source_kind: 'official_dataset', url: src.page,
        checked_fields: status === 'verified' ? checked : checked.filter((c) => c !== 'status'),
        note: `Record in ${src.label}; dataset updated ${modified ?? 'date unknown'}${src.statusField ? '' : ''}.`,
      },
    };
    if (status !== 'verified') l.verification_note = m._note ?? `From the official dataset, but the dataset was last updated ${modified ?? 'at an unknown date'}, so current operation is not confirmed.`;
    const problems = validateListing(l, { strict: true });
    if (problems.length) { bad.push(`${l.key}: ${problems.join('; ')}`); continue; }
    listings.push(l);
  }
  const byStatus = listings.reduce((c, l) => ((c[l.status] = (c[l.status] ?? 0) + 1), c), {});
  console.log(`  usable ${listings.length} ${JSON.stringify(byStatus)} · skipped ${JSON.stringify(skipped)} · invalid ${bad.length}`);
  bad.slice(0, 5).forEach((b) => console.log('   ✗ ' + b));
  // a few evenly spread samples for review in the log
  for (const i of [0, Math.floor(listings.length / 3), Math.floor((2 * listings.length) / 3)].filter((x, k, a) => listings[x] && a.indexOf(x) === k)) {
    const x = listings[i];
    console.log('  sample: ' + JSON.stringify({ key: x.key, status: x.status, title: x.title, description: x.description, address: x.address_public, hours: x.hours_text, a11y: x.accessibility, a11yText: x.accessibility_text, phone: x.contact_phone, lat: x.lat, lng: x.lng, url: x.source_url, audiences: x.audiences, appointment: x.appointment }));
  }
  writeFileSync(new URL(`${name}.json`, outDir), JSON.stringify({ batch: `harvest-${name}-${today}`, format: 2, created: today, source: src.label, source_page: src.page, dataset_modified: modified, listings }, null, 1));
  summary.push({ name, records: rows.length, usable: listings.length, byStatus, skipped, invalid: bad.length, modified });
}
const md = ['## Open-data harvest', '', '| Source | Records | Usable | Status | Skipped | Invalid | Dataset updated |', '|---|---|---|---|---|---|---|',
  ...summary.map((s) => s.error ? `| ${s.name} | – | – | – | load failed: ${s.error} | – | – |` : `| ${s.name} | ${s.records} | ${s.usable} | ${JSON.stringify(s.byStatus)} | ${JSON.stringify(s.skipped)} | ${s.invalid} | ${s.modified ?? '?'} |`)].join('\n');
console.log('\n' + md);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
