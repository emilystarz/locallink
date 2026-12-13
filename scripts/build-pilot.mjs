#!/usr/bin/env node
// Builds the controlled pilot proposal from the latest harvest dry run. NEVER imports.
//   node scripts/build-pilot.mjs select              → research/pilot/candidates.json (+ paris-addon-candidates.json)
//   node scripts/build-pilot.mjs finalize <checks>   → research/pilot/pilot-batch.json, paris-addon.json, pilot-report.md
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { checklistResult, checklistTypeFor, validateListing } from './research-lib.mjs';

const dir = new URL('../research/pilot/', import.meta.url); mkdirSync(dir, { recursive: true });
const load = (p) => (existsSync(new URL(p, import.meta.url)) ? JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8')) : { listings: [] });
const [mode, checksFile] = process.argv.slice(2);
const pick = (list, n, pred) => list.filter(pred).slice(0, n);
const uniq = (arr) => [...new Map(arr.map((l) => [l.key, l])).values()];
const today = new Date().toISOString().slice(0, 10);

if (mode === 'select') {
  const tor = load('../research/harvest/toronto-libraries.json').listings.filter((l) => l.map_layer === 'main').sort((a, b) => a.key.localeCompare(b.key));
  const nyc = load('../research/harvest/nyc-computer-centers.json').listings.filter((l) => l.map_layer === 'main').sort((a, b) => a.key.localeCompare(b.key));
  const par = load('../research/harvest/pending/paris-toilets.json').listings.sort((a, b) => a.key.localeCompare(b.key));
  const rule = (l) => l.evidence?.program_rules?.[0]?.key;
  const torSel = uniq([
    ...pick(tor, 4, (l) => l.hours_text && (l.facility_features ?? []).includes('public_toilet')),
    ...pick(tor, 3, (l) => l.hours_text && !(l.facility_features ?? []).length),
    ...pick(tor, 2, (l) => !l.hours_text),
    ...pick(tor, 3, (l) => /Youth Hub|Digital Innovation Hub|KidsStop/.test(l.description)),
    ...tor.filter((_, i) => i % 9 === 4),
  ]).slice(0, 12);
  const nycSel = uniq([
    ...pick(nyc, 3, (l) => rule(l) === 'nypl-computers'), ...pick(nyc, 2, (l) => rule(l) === 'bpl-computers'),
    ...pick(nyc, 2, (l) => rule(l) === 'qpl-computers'), ...pick(nyc, 3, (l) => rule(l) === 'nyc-aging-oac'),
    ...pick(nyc, 2, (l) => rule(l) === 'nyc-parks-rec'), ...pick(nyc, 1, (l) => !l.hours_text || l.accessibility === 'unknown'),
  ]);
  const parSel = uniq([
    ...pick(par, 4, (l) => l.map_layer === 'main' && /Sanisette/.test(l.title)),
    ...pick(par, 2, (l) => l.map_layer === 'main' && /^Toilettes publiques/.test(l.title)),
    ...pick(par, 1, (l) => l.map_layer === 'optional' && l.accessibility !== 'accessible'),
    ...pick(par, 1, (l) => l.map_layer === 'optional' && /urinoir/i.test(l.subcategory ?? '')),
  ]);
  writeFileSync(new URL('candidates.json', dir), JSON.stringify({ batch: `pilot-${today}`, format: 3, created: today, listings: [...torSel, ...nycSel] }, null, 1));
  writeFileSync(new URL('paris-addon-candidates.json', dir), JSON.stringify({ batch: `pilot-paris-${today}`, format: 3, created: today, listings: parSel }, null, 1));
  console.log(`Selected ${torSel.length} Toronto + ${nycSel.length} NYC (pilot) and ${parSel.length} Paris (add-on, pending licence review).`);
  process.exit(0);
}

if (mode !== 'finalize') { console.error('usage: build-pilot.mjs select | finalize <checks.json>'); process.exit(2); }
const checks = new Map(JSON.parse(readFileSync(checksFile, 'utf8')).map((c) => [c.key, c]));
const md = []; const out = (s = '') => md.push(s);
const LV = { confirmed: 'Confirmed', source_reported: 'From official data', not_published: 'Not specified by provider', not_applicable: 'n/a', unknown: 'Unknown', unconfirmed: 'Unknown' };

function finalize(l) {
  const c = checks.get(l.key);
  const ev = { ...l.evidence, checklist: { ...l.evidence.checklist } };
  if (c) ev.page_check = { url: c.final_url ?? c.url, http: c.http ?? null, checked_at: c.checked_at, outcome: c.outcome, name_found: c.name_found ?? null, address_found: c.address_found ?? null, postal_found: c.postal_found ?? null, closure_words: c.closure_words ?? null };
  if (c?.confirms) for (const k of ['exists', 'exact_location', 'operator'] /* status is never set by an automated page check (evidence rule 2026-12-13) */) ev.checklist[k] = 'confirmed';
  const res = checklistResult(checklistTypeFor(l), ev.checklist, { operatorDataset: ev.operator_dataset === true });
  const status = res.ok ? 'verified' : 'unverified';
  const note = res.ok ? null : `Not verified: ${res.missing.join(', ')}.${c ? ` Page check: ${c.outcome}.` : ''}`;
  return { ...l, status, verification_note: note ?? l.verification_note, evidence: { ...ev, url: c?.confirms ? (c.final_url ?? c.url) : ev.url, source_kind: c?.confirms ? 'official_site' : ev.source_kind } };
}
const closed = (l) => Boolean(checks.get(l.key)?.closure_words);
const all = load('../research/pilot/candidates.json').listings.map(finalize);
const heldByCheck = all.filter(closed); // the operator's own page says closed: held, not imported
const cand = all.filter((l) => !closed(l));
const paris = load('../research/pilot/paris-addon-candidates.json').listings.map(finalize);
writeFileSync(new URL('pilot-batch.json', dir), JSON.stringify({ batch: `pilot-${today}`, format: 3, created: today, note: 'PILOT PROPOSAL — not imported. Requires the owner\'s explicit approval.', listings: cand }, null, 1));
writeFileSync(new URL('paris-addon.json', dir), JSON.stringify({ batch: `pilot-paris-${today}`, format: 3, created: today, note: 'OPTIONAL ADD-ON — Paris is pending licence review; not imported.', listings: paris }, null, 1));

const table = (list, title) => {
  out(`\n### ${title}\n`);
  out('| # | Name | Type | Location | Ctry | Operator | Public access | Hours | Accessibility | Cost | Source | Licence | Last checked | Evidence | Classification | Status |');
  out('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  list.forEach((l, i) => {
    const ck = l.evidence.checklist; const pc = l.evidence.page_check;
    const access = `${l.access_requirements ?? (l.public_access === 'public' ? 'Open to the public' : 'Unknown')} — ${LV[ck.public_access]}`;
    const ev = Object.entries(ck).map(([k, v]) => `${k}: ${LV[v] ?? v}`).join('; ') + (pc ? `; page check ${pc.checked_at.slice(0, 10)}: ${pc.outcome}` : '');
    out(`| ${i + 1} | ${l.title} | ${l.category} (${l.map_layer === 'optional' ? 'optional layer' : 'place'}) | ${l.address_public ?? ''} [${l.lat?.toFixed(5)}, ${l.lng?.toFixed(5)}] | ${l.country_code} | ${l.organization?.name ?? 'Unknown'} | ${access} | ${l.hours_text ? `${l.hours_text} — ${LV[ck.hours]}` : 'Unknown'} | ${l.accessibility && l.accessibility !== 'unknown' ? `${l.accessibility} — ${LV[ck.accessibility]}` : 'Unknown'} | ${l.cost_type === 'unknown' ? 'Unknown' : `${l.cost_type} — ${LV[ck.cost]}`} | ${l.source_url} | ${l.source_license} | ${l.checked_at} | ${ev} | ${l.map_layer === 'optional' ? 'optional layer' : 'main directory'} | **${l.status}** |`);
  });
  out(`\nDescriptions:`);
  list.forEach((l, i) => out(`${i + 1}. ${l.description}`));
};
out(`# Controlled pilot proposal — ${today}\n`);
out('**Nothing here is imported.** This is the proposal for the owner\'s review.\n');
const v = (list) => list.filter((l) => l.status === 'verified').length;
out(`| Part | Records | Verified (count toward goal) | Unverified (existence from official data only) | Main | Optional layer |\n|---|---|---|---|---|---|`);
for (const [name, list] of [['Toronto Public Library', cand.filter((l) => l.source_key === 'toronto-libraries')], ['NYC public computer centres', cand.filter((l) => l.source_key === 'nyc-pcc')], ['Paris toilets (optional add-on, licence pending)', paris]])
  out(`| ${name} | ${list.length} | ${v(list)} | ${list.length - v(list)} | ${list.filter((l) => l.map_layer === 'main').length} | ${list.filter((l) => l.map_layer === 'optional').length} |`);
const bad = [...cand, ...paris].map((l) => [l.key, validateListing(l, { strict: true, format: 3 })]).filter(([, p]) => p.length);
out(`\nValidation: ${bad.length ? bad.map(([k, p]) => `${k}: ${p.join('; ')}`).join(' / ') : 'all records pass the format-3 validator.'}`);
table(cand.filter((l) => l.source_key === 'toronto-libraries'), 'Toronto Public Library');
table(cand.filter((l) => l.source_key === 'nyc-pcc'), 'NYC public computer centres');
table(paris, 'Paris toilets — optional add-on (licence pending review)');
out('\n### Held after the page check (operator page shows a closure notice)\n');
for (const l of heldByCheck) out(`- ${l.title} — "${checks.get(l.key).closure_words}" on ${checks.get(l.key).final_url ?? checks.get(l.key).url} (${checks.get(l.key).checked_at.slice(0, 10)}). The dataset did not say this; held, not imported.`);
if (!heldByCheck.length) out('- none');
out('\n### Incomplete information in the sample\n');
for (const l of [...cand, ...paris]) {
  const unknown = Object.entries(l.evidence.checklist).filter(([, val]) => ['unknown', 'unconfirmed'].includes(val)).map(([k]) => k);
  if (unknown.length) out(`- ${l.title}: unknown — ${unknown.join(', ')}`);
}
out('\n### Parent facilities\n');
for (const l of [...cand, ...paris]) if ((l.facility_features ?? []).length || l.parent_key) out(`- ${l.title}: features ${l.facility_features.join(', ')}${l.parent_key ? `; part of ${l.parent_key}` : ''} (toilets recorded on the branch, no separate toilet record)`);
out('- No cross-source parent links (Paris records are never linked to or merged with other sources).');
out('\n### How attribution appears\n');
for (const key of ['toronto-libraries', 'nyc-pcc', 'paris-sanisettes']) {
  const l = [...cand, ...paris].find((x) => x.source_key === key);
  if (l) out(`- **${key}** — listing page "Source and licence" section: dataset link, licence link, and the text: "${l.source_attribution}"${key === 'paris-sanisettes' ? ' + "Download these records (ODbL)" link; map credits add "Contains Ville de Paris data under ODbL".' : '; map credits link to the Data sources & licences page.'}`);
}
writeFileSync(new URL('pilot-report.md', dir), md.join('\n') + '\n');
console.log(md.join('\n'));
