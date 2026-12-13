#!/usr/bin/env node
// Builds research batches (format 3) from official open-data sources.
//   node scripts/harvest-open-data.mjs paris-toilets,toronto-libraries
// For each source: checks the licence in the publisher's own catalogue, maps records, applies the
// inclusion policy (scripts/harvest/policy.mjs), records a verification checklist per record, links
// facilities to parent places, and writes research/harvest/<source>.json (count + optional-layer tiers)
// and <source>.queue.json (records kept for follow-up). Prints coverage, reasons and samples.
import { mkdirSync, writeFileSync, appendFileSync, readFileSync } from 'node:fs';
import { SOURCES, monthsSince, getJson } from './harvest/sources.mjs';
import { POLICY, DATASET_FACTS } from './harvest/policy.mjs';
import { validateListing, checklistTypeFor, checklistResult, metres } from './research-lib.mjs';

const registry = JSON.parse(readFileSync(new URL('../research/sources/registry.json', import.meta.url), 'utf8'));
const arg = process.argv[2] ?? '';
const names = arg === 'all' ? Object.keys(SOURCES) : arg.split(',').map((s) => s.trim()).filter(Boolean);
const today = new Date().toISOString().slice(0, 10);
const outDir = new URL('../research/harvest/', import.meta.url);
mkdirSync(outDir, { recursive: true });
const md = [];
const log = (s = '') => { console.log(s); md.push(s); };

// licence as stated by the publisher's own catalogue entry for this exact dataset
async function readLicence(name) {
  try {
    switch (name) {
      case 'paris-toilets': return odsMeta('opendata.paris.fr', 'sanisettesparis');
      case 'paris-fountains': return odsMeta('opendata.paris.fr', 'fontaines-a-boire');
      case 'melbourne-toilets': return odsMeta('data.melbourne.vic.gov.au', 'public-toilets');
      case 'melbourne-fountains': return odsMeta('data.melbourne.vic.gov.au', 'drinking-fountains');
      case 'nyc-computer-centers': { const { data } = await getJson('https://data.cityofnewyork.us/api/views/sejx-2gn3.json'); return { licence: data.license?.name ?? data.licenseId ?? 'not in dataset metadata — portal-wide NYC Open Data terms of use apply', url: data.license?.termsLink ?? 'https://opendata.cityofnewyork.us/overview/', updated: data.rowsUpdatedAt ? new Date(data.rowsUpdatedAt * 1000).toISOString() : null }; }
      case 'toronto-libraries': return ckanMeta('https://ckan0.cf.opendata.inter.prod-toronto.ca', 'library-branch-general-information');
      case 'buenos-aires-libraries': return ckanMeta('https://data.buenosaires.gob.ar', 'bibliotecas');
      case 'australia-toilets': return ckanMeta('https://data.gov.au/data', '553b3049-2b8b-46a2-95e6-640d7986a8c1');
      case 'singapore-community-clubs': case 'singapore-sport-facilities': {
        const id = name === 'singapore-community-clubs' ? 'd_9de02d3fb33d96da1855f4fbef549a0f' : 'd_9b87bab59d036a60fad2a91530e10773';
        const { data } = await getJson(`https://api-open.data.gov.sg/v2/public/api/datasets/${id}/metadata`);
        return { licence: data?.data?.license ?? data?.data?.licence ?? 'not in dataset metadata — portal-wide Singapore Open Data Licence v1.0 applies', url: 'https://data.gov.sg/open-data-licence', raw: JSON.stringify(data?.data ?? {}).slice(0, 300) };
      }
      case 'taipei-toilets': { const { data } = await getJson('https://data.gov.tw/api/v2/rest/dataset/138798'); const code = data.result.license; return { licence: String(code) === '1' ? 'Open Government Data License, version 1.0 (Taiwan)' : `licence code ${code}`, url: 'https://data.gov.tw/license' }; }
    }
  } catch (e) { return { licence: null, error: e.message }; }
  return { licence: null };
}
async function odsMeta(domain, id) { const { data } = await getJson(`https://${domain}/api/explore/v2.1/catalog/datasets/${id}`); const m = data?.metas?.default ?? {}; return { licence: m.license ?? null, url: m.license_url ?? null, publisher: m.publisher ?? null }; }
async function ckanMeta(api, id) { const { data } = await getJson(`${api}/api/3/action/package_show?id=${id}`); const r = data.result; return { licence: r.license_title ?? r.license_id ?? null, url: r.license_url ?? null, publisher: r.organization?.title ?? null }; }

const all = [];   // every mapped record across sources (for parent linking)
const perSource = {};
log(`# Open-data harvest — ${today}`);
for (const name of names) {
  const src = SOURCES[name], pol = POLICY[name];
  if (!src || !pol) { log(`\n## ${name}: unknown source or no policy`); process.exitCode = 1; continue; }
  const reg = registry.sources.find((x) => x.key === pol.registry);
  log(`\n## ${name} — ${src.label}`);
  const lic = await readLicence(name);
  const licOk = pol.licence ? pol.licence.test(lic.licence ?? '') : Boolean(lic.licence);
  log(`- Licence in publisher catalogue: **${lic.licence ?? 'not found'}** ${lic.url ? `(${lic.url})` : ''}${lic.error ? ` — error: ${lic.error}` : ''} → ${licOk ? 'matches registry' : '**MISMATCH — source blocked**'}`);
  log(`- Registry entry: ${reg ? `${reg.key} · ${reg.license} · approval ${reg.approval}` : '**missing**'}`);
  if (!licOk || !reg || !['approved', 'approved_with_conditions'].includes(reg.approval) && reg.approval !== 'pending_review') { log('- Skipped: licence not confirmed or source not approved.'); continue; }
  let rows, modified;
  try { ({ rows, modified } = await src.load()); } catch (e) { log(`- load failed: ${e.message}`); process.exitCode = 1; continue; }
  const age = monthsSince(modified, today);
  const fresh = age != null && age <= 12;
  log(`- Records in dataset: ${rows.length} · dataset updated ${modified ?? 'unknown'}${age != null ? ` (${age.toFixed(1)} months ago)` : ''}`);
  if (rows[0]) log(`- Fields: ${Object.keys(rows[0]).join(', ')}`);
  // coverage profile of the raw data
  for (const f of src.profile ?? []) {
    const c = rows.reduce((a, r) => { const v = String(r[f] ?? '—').slice(0, 40); a[v] = (a[v] ?? 0) + 1; return a; }, {});
    log(`- ${f}: ${Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  }
  const tiers = { count: [], layer: [], queue: [], exclude: [] };
  const reasons = {};
  for (const r of rows) {
    let m;
    try { m = src.map(r); } catch (e) { m = { skip: `mapping error: ${e.message}` }; }
    if (m.skip) { const k = `exclude: ${m.skip}`; reasons[k] = (reasons[k] ?? 0) + 1; tiers.exclude.push({ key: null }); continue; }
    const { tier, reason } = pol.select(m, r);
    reasons[`${tier}: ${reason}`] = (reasons[`${tier}: ${reason}`] ?? 0) + 1;
    const checklist = pol.checklist(m, fresh);
    const l = {
      ...Object.fromEntries(Object.entries(m).filter(([k]) => !k.startsWith('_'))),
      country_code: src.country, mode: 'in_person', recurrence: 'ongoing', coverage_level: 'address', availability: 'ongoing',
      audiences: m.audiences ?? ['all_ages'], appointment: m.appointment ?? (['public_toilet', 'drinking_water'].includes(m.category) ? 'not_needed' : 'unknown'),
      cost_type: m.cost_type ?? 'unknown',
      source_url: m.website_url || src.page, checked_at: today,
      source_key: pol.registry, source_license: reg.license, source_attribution: pol.attribution,
      map_layer: tier === 'layer' ? 'optional' : 'main', public_access: 'public',
      next_review_at: new Date(Date.now() + (m.category === 'public_toilet' || m.category === 'drinking_water' ? 180 : 365) * 86400000).toISOString().slice(0, 10),
      evidence: { source_kind: 'official_dataset', url: src.page, process: `harvest:${name}`, checklist,
        note: `${src.label}; dataset updated ${modified ?? 'unknown'}; licence ${lic.licence}.${(pol.facts ?? []).map((f) => ' ' + DATASET_FACTS[f].note).join('')}` },
    };
    const res = checklistResult(checklistTypeFor(l), checklist);
    l.status = res.ok ? 'verified' : 'unverified';
    if (!res.ok) l.verification_note = `Checklist incomplete: ${res.missing.join(', ')}`;
    l._tier = tier; l._reason = reason; l._name = name;
    tiers[tier].push(l);
    all.push(l);
  }
  perSource[name] = { tiers, reasons, fresh, modified, lic };
}

// ---- parent facilities: a toilet within 30 m of a library / community centre from this run becomes a feature of it ----
const parents = all.filter((l) => ['library', 'community_center'].includes(l.category) && l._tier !== 'exclude');
let merged = 0;
for (const l of all.filter((x) => x.category === 'public_toilet' && x._tier !== 'exclude')) {
  const p = parents.find((p) => metres(l.lat, l.lng, p.lat, p.lng) <= 30);
  if (!p) continue;
  p.facility_features = [...new Set([...(p.facility_features ?? []), 'public_toilet', ...(l.accessibility === 'accessible' ? ['accessible_toilet'] : [])])];
  l._tier = 'merged'; l._reason = `merged into parent ${p.key}`; merged++;
}
if (merged) log(`\nMerged ${merged} toilets into their parent library or community centre.`);

// ---- outputs, summary, samples ----
log('\n## Summary\n');
log('| Source | Records | Count tier | Optional layer | Research queue | Excluded | Verified (count tier) | Licence |');
log('|---|---|---|---|---|---|---|---|');
for (const [name, s] of Object.entries(perSource)) {
  const cur = (t) => s.tiers[t].filter((l) => l._tier === t);
  const count = cur('count'), layer = cur('layer'), queue = cur('queue');
  const verified = count.filter((l) => l.status === 'verified').length;
  log(`| ${name} | ${Object.values(s.tiers).reduce((a, t) => a + t.length, 0)} | ${count.length} | ${layer.length} | ${queue.length} | ${s.tiers.exclude.length} | ${verified} | ${s.lic.licence} |`);
  const strip = (l) => Object.fromEntries(Object.entries(l).filter(([k]) => !k.startsWith('_')));
  const importable = [...count, ...layer].map(strip);
  writeFileSync(new URL(`${name}.json`, outDir), JSON.stringify({ batch: `harvest-${name}-${today}`, format: 3, created: today, source: SOURCES[name].label, source_key: POLICY[name].registry, dataset_modified: s.modified, listings: importable }, null, 1));
  writeFileSync(new URL(`${name}.queue.json`, outDir), JSON.stringify({ source: name, created: today, listings: queue.map((l) => ({ key: l.key, title: l.title, reason: l._reason, missing: l.verification_note ?? null })) }, null, 1));
  const bad = importable.map((l) => [l.key, validateListing(l, { strict: true, format: 3 })]).filter(([, p]) => p.length);
  if (bad.length) log(`\n> ${name}: ${bad.length} records failed validation, e.g. ${bad[0][0]}: ${bad[0][1].join('; ')}`);
}
for (const [name, s] of Object.entries(perSource)) {
  log(`\n### ${name} — inclusion decisions`);
  Object.entries(s.reasons).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => log(`- ${v} × ${k}`));
  for (const t of ['count', 'layer']) {
    const list = s.tiers[t].filter((l) => l._tier === t);
    if (!list.length) continue;
    log(`\nSample (${t} tier, ${list.length} records):`);
    const step = Math.max(1, Math.floor(list.length / 6));
    for (let i = 0; i < list.length && i < step * 6; i += step) {
      const l = list[i];
      log(`- **${l.title}** · ${l.address_public ?? ''} · hours: ${l.hours_text ?? 'not published'} · access: ${l.accessibility} · ${l.status}` +
        `${l.facility_features?.length ? ` · features: ${l.facility_features.join(', ')}` : ''} · [${l.lat?.toFixed(5)}, ${l.lng?.toFixed(5)}] · ${l.source_url}` +
        ` · checklist: ${Object.entries(l.evidence.checklist).map(([k, v]) => `${k}=${v === 'confirmed' ? '✓' : v}`).join(' ')}`);
    }
  }
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md.join('\n') + '\n');
