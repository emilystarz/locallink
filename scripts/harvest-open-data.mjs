#!/usr/bin/env node
// Builds research batches (format 3) from official open-data sources. DRY RUN ONLY: writes files, never the DB.
//   node scripts/harvest-open-data.mjs paris-toilets,toronto-libraries
// For each source: reads the licence and dataset version from the publisher's own catalogue entry, maps records,
// applies the inclusion policy (scripts/harvest/policy.mjs) → main / optional / held / excluded, records an
// evidence checklist per record (research/VERIFICATION.md), counts in-dataset duplicates, links facilities to
// parent places, and writes research/harvest/<source>.json (main + optional, only for importable sources) and
// <source>.held.json. Prints coverage, reasons, distributions and samples.
import { mkdirSync, writeFileSync, appendFileSync, readFileSync } from 'node:fs';
import { SOURCES, monthsSince, getJson } from './harvest/sources.mjs';
import { POLICY, PROGRAM_RULES, auHoursPublished } from './harvest/policy.mjs';
import { validateListing, checklistTypeFor, checklistResult, metres, placeDuplicateReason } from './research-lib.mjs';

const registry = JSON.parse(readFileSync(new URL('../research/sources/registry.json', import.meta.url), 'utf8'));
const arg = process.argv[2] ?? '';
const names = arg === 'all' ? Object.keys(SOURCES).filter((k) => POLICY[k]) : arg.split(',').map((s) => s.trim()).filter(Boolean);
const today = new Date().toISOString().slice(0, 10);
const outDir = new URL('../research/harvest/', import.meta.url);
mkdirSync(outDir, { recursive: true });
const md = [];
const log = (s = '') => { console.log(s); md.push(s); };
const IMPORTABLE = ['approved', 'approved_with_conditions'];

// Licence and dataset version as stated by the publisher's own catalogue entry for this exact dataset.
async function readMeta(name) {
  try {
    switch (name) {
      case 'paris-toilets': return odsMeta('opendata.paris.fr', 'sanisettesparis');
      case 'paris-fountains': return odsMeta('opendata.paris.fr', 'fontaines-a-boire');
      case 'melbourne-toilets': return odsMeta('data.melbourne.vic.gov.au', 'public-toilets');
      case 'melbourne-fountains': return odsMeta('data.melbourne.vic.gov.au', 'drinking-fountains');
      case 'nyc-computer-centers': {
        const { data } = await getJson('https://data.cityofnewyork.us/api/views/sejx-2gn3.json');
        return { licence: data.license?.name ?? data.licenseId ?? 'NYC Open Data (no licence field in the dataset metadata; NYC Open Data terms of use and Local Law 11 apply)',
          url: data.license?.termsLink ?? 'https://www.nyc.gov/html/data/terms.html', publisher: data.attribution ?? data.owner?.displayName ?? null,
          version: data.rowsUpdatedAt ? new Date(data.rowsUpdatedAt * 1000).toISOString() : null, download: 'https://data.cityofnewyork.us/resource/sejx-2gn3.json' };
      }
      case 'toronto-libraries': return ckanMeta('https://ckan0.cf.opendata.inter.prod-toronto.ca', 'library-branch-general-information');
      case 'buenos-aires-libraries': return ckanMeta('https://data.buenosaires.gob.ar', 'bibliotecas');
      case 'australia-toilets': return ckanMeta('https://data.gov.au/data', '553b3049-2b8b-46a2-95e6-640d7986a8c1', true);
      case 'singapore-community-clubs': case 'singapore-sport-facilities': {
        const id = name === 'singapore-community-clubs' ? 'd_9de02d3fb33d96da1855f4fbef549a0f' : 'd_9b87bab59d036a60fad2a91530e10773';
        const { data } = await getJson(`https://api-open.data.gov.sg/v2/public/api/datasets/${id}/metadata`);
        const d = data?.data ?? {};
        return { licence: d.license ?? d.licence ?? 'Singapore Open Data Licence v1.0 (no licence field in the dataset metadata; data.gov.sg terms say datasets on the portal are governed by it)',
          url: 'https://data.gov.sg/open-data-licence', publisher: d.managedByAgencyName ?? d.managedBy ?? null, version: d.lastUpdatedAt ?? null };
      }
      case 'taipei-toilets': {
        const { data } = await getJson('https://data.gov.tw/api/v2/rest/dataset/138798');
        const r = data.result; const code = r.license;
        return { licence: String(code) === '1' || /政府資料開放授權條款/.test(String(code)) ? 'Open Government Data License, version 1.0 (Taiwan)' : `licence value "${code}"`,
          url: 'https://data.gov.tw/license', publisher: r.agency ?? r.publisher ?? null, version: r.modifiedDate ?? null,
          download: (r.distribution ?? []).map((d) => d.resourceDownloadUrl).join(' ') };
      }
    }
  } catch (e) { return { licence: null, error: e.message }; }
  return { licence: null };
}
async function odsMeta(domain, id) {
  const { data } = await getJson(`https://${domain}/api/explore/v2.1/catalog/datasets/${id}`);
  const m = data?.metas?.default ?? {};
  return { licence: m.license ?? null, url: m.license_url ?? null, publisher: m.publisher ?? null, version: m.data_processed ?? m.modified ?? null,
    download: `https://${domain}/api/explore/v2.1/catalog/datasets/${id}/exports/json` };
}
async function ckanMeta(api, id, full = false) {
  const { data } = await getJson(`${api}/api/3/action/package_show?id=${id}`);
  const r = data.result;
  const res = (r.resources ?? []).filter((x) => /csv|json|geojson/i.test(x.format ?? ''));
  const out = { licence: r.license_title ?? r.license_id ?? null, url: r.license_url ?? null, publisher: r.organization?.title ?? null,
    version: res[0]?.last_modified ?? r.metadata_modified ?? null, download: res.map((x) => `${x.name ?? ''} ${x.url}`).join(' | ') };
  if (full) {
    const notes = String(r.notes ?? '');
    out.notesTerms = /terms and conditions|exclusion of liability|derivative product|intellectual property/i.test(notes);
    out.notesExcerpt = notes.replace(/\s+/g, ' ').slice(0, 600);
    out.licenceId = r.license_id; out.resources = (r.resources ?? []).map((x) => ({ name: x.name, format: x.format, url: x.url, modified: x.last_modified, licence: x.license_id ?? null }));
  }
  return out;
}

const tally = (rows, f) => rows.reduce((a, x) => { const k = f(x) || '—'; a[k] = (a[k] ?? 0) + 1; return a; }, {});
const top = (o, n = 20) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} ${v}`).join(' · ');

const all = []; const perSource = {};
log(`# Open-data harvest (dry run) — ${today}`);
for (const name of names) {
  const src = SOURCES[name], pol = POLICY[name];
  if (!src || !pol) { log(`\n## ${name}: unknown source or no policy`); process.exitCode = 1; continue; }
  const reg = registry.sources.find((x) => x.key === pol.registry);
  log(`\n## ${name} — ${src.label}`);
  const meta = await readMeta(name);
  const licOk = pol.licence.test(meta.licence ?? '');
  log(`- Licence on the publisher's catalogue entry: **${meta.licence ?? 'not found'}** ${meta.url ? `(${meta.url})` : ''}${meta.error ? ` — error: ${meta.error}` : ''} → ${licOk ? 'matches the registry' : '**MISMATCH**'}`);
  if (meta.publisher) log(`- Publisher: ${meta.publisher}`);
  if (meta.version) log(`- Dataset version / last modified: ${meta.version}`);
  if (meta.download) log(`- Download: ${meta.download}`);
  if (meta.notesTerms != null) log(`- Description contains its own terms and conditions: **${meta.notesTerms ? 'YES' : 'no'}** — "${meta.notesExcerpt}"`);
  if (meta.resources) for (const x of meta.resources) log(`  - resource: ${x.name} · ${x.format} · modified ${x.modified} · resource licence ${x.licence ?? 'not set'} · ${x.url}`);
  log(`- Registry: ${reg ? `${reg.key} · ${reg.license} · **${reg.approval}**` : '**missing**'}`);
  const importable = licOk && reg && IMPORTABLE.includes(reg.approval) && !pol.reportOnly;
  if (!importable) log(`- ${pol.reportOnly || reg?.approval?.startsWith('blocked') ? 'BLOCKED — report only; no batch file is written.' : 'Not importable (licence or approval); report only.'}`);
  let rows, modified;
  try { ({ rows, modified } = await src.load()); } catch (e) { log(`- load failed: ${e.message}`); process.exitCode = 1; continue; }
  const age = monthsSince(modified, today);
  log(`- Records in dataset: ${rows.length} · dataset updated ${modified ?? 'unknown'}${age != null ? ` (${age.toFixed(1)} months ago)` : ''}`);
  if (rows[0]) log(`- Fields: ${Object.keys(rows[0]).join(', ')}`);
  for (const f of src.profile ?? []) log(`- ${f}: ${top(tally(rows, (r) => String(r[f] ?? '—').slice(0, 40)), 15)}`);

  const tiers = { main: [], optional: [], held: [], excluded: [] };
  const reasons = {};
  for (const r of rows) {
    let m;
    try { m = src.map(r); } catch (e) { m = { skip: `mapping error: ${e.message}` }; }
    if (m.skip) { const k = `excluded: ${m.skip}`; reasons[k] = (reasons[k] ?? 0) + 1; tiers.excluded.push({ _raw: r, _reason: m.skip }); continue; }
    if (pol.enrich) m = pol.enrich(m, r);
    const { tier, reason } = pol.select(m, r);
    reasons[`${tier}: ${reason}`] = (reasons[`${tier}: ${reason}`] ?? 0) + 1;
    const checklist = pol.checklist(m, r);
    const rules = (pol.programRules?.(m, r) ?? []).map((k) => ({ key: k, ...PROGRAM_RULES[k] }));
    const l = {
      ...Object.fromEntries(Object.entries(m).filter(([k]) => !k.startsWith('_'))),
      country_code: src.country, mode: 'in_person', recurrence: 'ongoing', coverage_level: 'address', availability: 'ongoing',
      audiences: m.audiences ?? ['all_ages'], appointment: m.appointment ?? 'unknown', cost_type: m.cost_type ?? 'unknown',
      source_url: m.website_url || src.page, checked_at: today, status: 'unverified',
      verification_note: 'Existence and location from the operator\'s official data; current operation not yet confirmed on the operator\'s own page.',
      source_key: pol.registry, source_record_id: m.external_id ?? null, source_license: reg?.license ?? meta.licence, source_attribution: pol.attribution.replace('{date}', today),
      map_layer: tier === 'optional' ? 'optional' : 'main', public_access: checklist.public_access === 'unknown' ? 'unknown' : 'public',
      next_review_at: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
      evidence: { source_kind: 'official_dataset', url: src.page, process: `harvest:${name}`, operator_dataset: pol.operatorDataset === true, checklist,
        dataset: { version: meta.version ?? modified ?? null, download: meta.download ?? null, licence: meta.licence, retrieved: today },
        program_rules: rules.length ? rules : undefined,
        note: `${src.label}; dataset updated ${modified ?? 'unknown'}.${rules.map((x) => ` ${x.applies}: ${x.rule} (${x.url})`).join('')}` },
    };
    const res = checklistResult(checklistTypeFor(l), checklist, { operatorDataset: pol.operatorDataset === true });
    l._existence = res.existence; l._missing = res.missing;
    l._tier = tier; l._reason = reason; l._name = name; l._raw = r;
    tiers[tier].push(l);
    if (tier === 'main' || tier === 'optional') all.push(l);
  }
  // in-dataset duplicates among main + optional (same rules the importer uses), via a ~200 m grid
  const grid = new Map(); let dups = 0; const dupExamples = [];
  for (const l of [...tiers.main, ...tiers.optional]) {
    const gk = (a, b) => `${Math.floor(a * 500)}:${Math.floor(b * 500)}`;
    const cx = Math.floor(l.lat * 500), cy = Math.floor(l.lng * 500);
    let hit = null;
    for (let i = -1; i <= 1 && !hit; i++) for (let j = -1; j <= 1 && !hit; j++) for (const o of grid.get(`${cx + i}:${cy + j}`) ?? []) { const why = placeDuplicateReason(l, o); if (why) { hit = [o, why]; break; } }
    if (hit) { l._tier = 'duplicate'; l._reason = `duplicate of ${hit[0].key} (${hit[1]})`; dups++; if (dupExamples.length < 5) dupExamples.push(`${l.title} → ${hit[0].title} (${hit[1]})`); continue; }
    const k = gk(l.lat, l.lng); grid.set(k, [...(grid.get(k) ?? []), l]);
  }
  perSource[name] = { tiers, reasons, modified, meta, reg, importable, dups, dupExamples, total: rows.length };
}

// ---- parent facilities: a toilet within 30 m of a library / community centre from the SAME source becomes a
// feature of it. Cross-source links are not made automatically (ODbL sources must not be merged with others).
let merged = 0;
for (const l of all.filter((x) => x.category === 'public_toilet' && ['main', 'optional'].includes(x._tier))) {
  const p = all.find((p) => p._name === l._name && ['library', 'community_center'].includes(p.category) && p._tier === 'main' && metres(l.lat, l.lng, p.lat, p.lng) <= 30);
  if (!p) continue;
  p.facility_features = [...new Set([...(p.facility_features ?? []), 'public_toilet', ...(l.accessibility === 'accessible' ? ['accessible_toilet'] : [])])];
  l._tier = 'merged'; l._reason = `merged into parent ${p.key}`; merged++;
}
log(`\nParent facilities: ${merged} toilet records merged into a library or community centre from the same source. Toronto branch washrooms are recorded as a feature of the branch (no separate toilet records).`);

// ---- summary table ----
log('\n## Summary (after in-dataset duplicates)\n');
log('| Source | Licence status | Records | Main | Optional | Held | Excluded | Duplicates | Main with existence source-verified | Verified (counts) |');
log('|---|---|---|---|---|---|---|---|---|---|');
const strip = (l) => Object.fromEntries(Object.entries(l).filter(([k]) => !k.startsWith('_')));
for (const [name, s] of Object.entries(perSource)) {
  const cur = (t) => s.tiers[t].filter((l) => l._tier === t);
  const main = cur('main'), opt = cur('optional'), held = s.tiers.held, exc = s.tiers.excluded;
  log(`| ${name} | ${s.reg?.approval ?? '—'} | ${s.total} | ${main.length} | ${opt.length} | ${held.length} | ${exc.length} | ${s.dups} | ${main.filter((l) => l._existence).length} | 0 |`);
  if (s.importable || s.reg?.approval === 'pending_review') {
    // pending-review sources are written to research/harvest/pending/ for review samples only (never imported by the workflow)
    const dir = s.importable ? outDir : new URL('pending/', outDir);
    mkdirSync(dir, { recursive: true });
    const batch = [...main, ...opt].map(strip);
    writeFileSync(new URL(`${name}.json`, dir), JSON.stringify({ batch: `harvest-${name}-${today}`, format: 3, created: today, source: SOURCES[name].label, source_key: POLICY[name].registry, dataset: s.meta, listings: batch }, null, 1));
    const bad = batch.map((l) => [l.key, validateListing(l, { strict: true, format: 3 })]).filter(([, p]) => p.length);
    if (bad.length) log(`\n> ${name}: ${bad.length} records failed validation, e.g. ${bad[0][0]}: ${bad[0][1].join('; ')}`);
  }
  writeFileSync(new URL(`${name}.held.json`, outDir), JSON.stringify({ source: name, created: today, listings: held.map((l) => ({ key: l.key, title: l.title, reason: l._reason })) }, null, 1));
}
log('\n"Verified (counts)" is 0 for every source: a dataset row never confirms current operation. Records count only after a record-specific check (research/VERIFICATION.md).');

// ---- per-source decisions and samples ----
for (const [name, s] of Object.entries(perSource)) {
  log(`\n### ${name} — classification reasons`);
  Object.entries(s.reasons).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => log(`- ${v} × ${k}`));
  if (s.dups) log(`- ${s.dups} × duplicate within the dataset, e.g. ${s.dupExamples.join('; ')}`);
  for (const t of ['main', 'optional', 'held', 'excluded']) {
    const list = (t === 'excluded' || t === 'held') ? s.tiers[t] : s.tiers[t].filter((l) => l._tier === t);
    if (!list.length) continue;
    log(`\nSample — ${t} (${list.length}):`);
    const step = Math.max(1, Math.floor(list.length / 5));
    for (let i = 0; i < list.length && i < step * 5; i += step) {
      const l = list[i];
      if (!l.title) { log(`- (not mapped) ${l._reason}: ${JSON.stringify(l._raw).slice(0, 160)}`); continue; }
      log(`- **${l.title}** · ${l.address_public ?? ''} · hours: ${l.hours_text ?? 'unknown'} · accessibility: ${l.accessibility ?? 'unknown'} · cost: ${l.cost_type}` +
        `${l.access_requirements ? ` · access: ${l.access_requirements}` : ''}${l.facility_features?.length ? ` · features: ${l.facility_features.join(', ')}` : ''}` +
        ` · [${l.lat?.toFixed(5)}, ${l.lng?.toFixed(5)}] · ${l.source_url} · reason: ${l._reason}` +
        ` · evidence: ${Object.entries(l.evidence.checklist).map(([k, v]) => `${k}=${{ confirmed: 'C', source_reported: 'SR', unknown: '?', not_applicable: 'n/a', not_published: 'NP' }[v] ?? v}`).join(' ')}`);
    }
  }
}

// ---- Australia: full distribution report (the source is blocked; this is for review only) ----
if (perSource['australia-toilets']) {
  const s = perSource['australia-toilets'];
  const yes = (v) => /^(1|y|yes|true)$/i.test(String(v ?? '').trim());
  const byTier = { main: s.tiers.main.filter((l) => l._tier === 'main'), optional: s.tiers.optional.filter((l) => l._tier === 'optional'), excluded: s.tiers.excluded, held: s.tiers.held };
  const raws = (t) => byTier[t].map((l) => l._raw);
  log('\n## Australia — National Public Toilet Map, narrowed criteria (BLOCKED: report only)\n');
  log(`Original source count: ${s.total} · in-dataset duplicates: ${s.dups} · main: ${byTier.main.length} · optional: ${byTier.optional.length} · excluded: ${byTier.excluded.length}`);
  log('\n| State/territory | Main | Optional | Excluded |\n|---|---|---|---|');
  const states = [...new Set(s.tiers.excluded.concat(byTier.main, byTier.optional).map((l) => String(l._raw?.State ?? '—')))].sort();
  for (const st of states) log(`| ${st || '—'} | ${raws('main').filter((r) => r.State === st).length} | ${raws('optional').filter((r) => r.State === st).length} | ${raws('excluded').filter((r) => r.State === st).length} |`);
  for (const t of ['main', 'optional', 'excluded']) log(`\nFacility types — ${t}: ${top(tally(raws(t), (r) => r.FacilityType), 25)}`);
  const cov = (t) => { const r = raws(t); const n = r.length || 1; return `accessibility stated ${r.filter((x) => /true|false/i.test(x.Accessible ?? '')).length}/${r.length} (accessible ${r.filter((x) => yes(x.Accessible)).length}); published hours ${r.filter((x) => auHoursPublished(x.OpeningHours)).length}/${r.length}; hours field blank ${r.filter((x) => !String(x.OpeningHours ?? '').trim()).length}; cost unknown (PaymentRequired blank) ${r.filter((x) => !/true|false/i.test(x.PaymentRequired ?? '')).length}; payment required ${r.filter((x) => yes(x.PaymentRequired)).length}; key required ${r.filter((x) => yes(x.KeyRequired)).length}; ${Math.round((r.filter((x) => yes(x.Accessible)).length / n) * 100)}% accessible`; };
  for (const t of ['main', 'optional', 'excluded']) log(`- Coverage — ${t}: ${cov(t)}`);
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md.join('\n') + '\n');
