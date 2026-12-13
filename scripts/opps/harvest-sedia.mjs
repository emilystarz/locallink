// Stages open and forthcoming calls from the European Commission Funding & Tenders Portal (SEDIA search API: the
// same public index the portal uses). Types: 1 = EU calls for proposals (topics), 6 = joint undertaking calls,
// 8 = calls by EU-funded projects for third parties ("cascade funding", e.g. SME vouchers, traineeships).
// Commission content is reusable under Decision 2011/833/EU (CC BY 4.0 since Decision C(2019) 1655) with
// attribution; type-8 calls are published by third-party projects, who are named as the provider.
// Read-only. Writes research/opportunities/staging/sedia.json (format 3). Nothing is imported.
import { writeFileSync, mkdirSync } from 'node:fs';
import { normalize } from './normalize-staging.mjs';
const today = new Date().toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const strip = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const first = (a) => (Array.isArray(a) ? a[0] : a);
async function page(n, types) {
  const q = new URLSearchParams({ apiKey: 'SEDIA', text: '***', pageSize: '100', pageNumber: String(n) });
  const form = new FormData();
  form.append('query', new Blob([JSON.stringify({ bool: { must: [{ terms: { type: types } }, { terms: { status: ['31094501', '31094502'] } }] } })], { type: 'application/json' }));
  form.append('languages', new Blob([JSON.stringify(['en'])], { type: 'application/json' }));
  const r = await fetch(`https://api.tech.ec.europa.eu/search-api/prod/rest/search?${q}`, { method: 'POST', body: form, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`search HTTP ${r.status}`); return r.json();
}
const all = [];
for (let n = 1; ; n++) { const p = await page(n, ['1', '6', '8']); all.push(...p.results); if (all.length >= p.totalResults || !p.results.length) break; await sleep(500); }
console.log(`search: ${all.length} open/forthcoming calls`);
const seen = new Set(), out = [], skipped = {}, full = [];
let shown = false;
for (const r of all) {
  const m = r.metadata, type = first(m.type), id = first(m.identifier);
  const key = `sedia-${String(id ?? r.reference).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`.slice(0, 120);
  if (seen.has(key)) { skipped.duplicate = (skipped.duplicate ?? 0) + 1; continue; } seen.add(key);
  const title = strip(first(m.title) ?? first(m.callTitle) ?? r.summary);
  const deadlines = (m.deadlineDate ?? []).map((d) => String(d).slice(0, 10)).sort();
  const next = deadlines.find((d) => d >= today) ?? null;
  const status = first(m.status) === '31094501' ? 'forthcoming' : 'open';
  if (status === 'open' && deadlines.length && !next) { skipped.past_deadline = (skipped.past_deadline ?? 0) + 1; continue; }
  const budget = Number(first(m.budget)); const info = strip(first(m.furtherInformation) ?? first(m.description));
  let topic = null;
  if ((type === '1' || type === '6') && id) {
    try { const t = await fetch(`https://ec.europa.eu/info/funding-tenders/opportunities/data/topicDetails/${String(id).toLowerCase()}.json`, { signal: AbortSignal.timeout(30000) }); if (t.ok) topic = (await t.json()).TopicDetails ?? null; } catch {}
    if (topic && !shown) { shown = true; console.log('topicDetails keys:', Object.keys(topic).join(', ')); for (const k of Object.keys(topic)) console.log(`  ${k}: ${JSON.stringify(topic[k]).slice(0, 300)}`); }
    await sleep(300);
  }
  const conditions = topic ? strip(topic.conditions ?? topic.topicConditions ?? '') : '';
  if (topic) {
    const raw = String(topic.conditions ?? topic.topicConditions ?? '');
    const links = [...raw.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)].map((m) => ({ url: m[1].replace(/&amp;/g, '&'), text: strip(m[2]) }));
    full.push({ id, title, status, deadlines, conditions, links, description: strip(topic.description ?? ''), budget: topic.budgetOverviewJSONItem ?? null, actions: topic.actions ?? null, supportInfo: strip(topic.supportInfo ?? '') });
  }
  const providerName = type === '8' ? (info.match(/launched solely by ([^.]+)\./i)?.[1] ?? 'EU-funded project (third-party call)') : 'European Commission / EU funding body';
  const url = r.url;
  out.push({
    key, status: 'unverified', type_code: type, call_status: status,
    title: `${title}${id ? ` (${id})` : ''}`.slice(0, 300),
    category: 'grant_award', subcategory: type === '8' ? 'Call by an EU-funded project for third parties' : 'EU call for proposals', language: 'en',
    organization: { name: providerName, website_url: url, country_code: 'EU', city: null },
    description: `${type === '8' ? 'Open call by an EU-funded project' : 'EU funding call'}${id ? ` ${id}` : ''}: ${title}. ${budget > 0 ? `Total budget about €${budget.toLocaleString('en-GB')}. ` : ''}${next ? `Next deadline ${next}. ` : status === 'forthcoming' ? 'Opening soon. ' : ''}Details and conditions on the EU Funding & Tenders Portal.`,
    country_code: null, location_precision: 'region', mode: 'remote', coverage_level: 'international', eligibility_scope: 'unknown',
    applicant_type: 'unknown', funding_available: 'yes', award_text: budget > 0 ? `Call budget €${budget.toLocaleString('en-GB')} (total, not per award)` : 'Not stated in the search index',
    deadline: next, availability: status === 'open' ? 'open' : 'upcoming', recurrence: 'unknown',
    application_url: url, website_url: url, source_url: url, checked_at: today,
    source_key: 'eu-funding-tenders', source_license: 'European Commission, Funding & Tenders Portal — reuse under Commission Decision 2011/833/EU (CC BY 4.0); third-party calls © their publishers (facts only, original summary)', checklist_type: 'grant',
    external_id: `sedia:${id ?? r.reference}`, _conditions_excerpt: conditions.slice(0, 600) || null, _info_excerpt: info.slice(0, 400),
    evidence: { source_kind: 'official_data', url, process: `api:sedia ${today}`,
      checklist: { provider: type === '8' && providerName.startsWith('EU-funded') ? 'unknown' : 'confirmed', applicant_type: 'unknown', eligibility: 'unknown', funding: budget > 0 ? 'confirmed' : 'unknown', application_route: 'confirmed', status_or_cycle: 'confirmed', deadline: next ? 'confirmed' : status === 'forthcoming' ? 'unknown' : 'unknown', documents: 'unknown' },
      sources: [{ url, publisher: 'EU Funding & Tenders Portal', accessed: today, updated: first(m.esDA_IngestDate) ?? null, claims: ['title', 'status', 'deadlines', 'budget'], level: 'confirmed', contradictions: null }],
      note: 'Search-index fields only. Eligibility, applicant type and documents are in the call conditions/documents and are not yet checked.' },
  });
}
mkdirSync('research/opportunities/staging', { recursive: true });
writeFileSync('research/opportunities/staging/sedia.json', JSON.stringify({ batch: `staging-sedia-${today}`, format: 3, created: today, source: 'EU Funding & Tenders Portal (open and forthcoming calls)', source_key: 'eu-funding-tenders', listings: out.map(normalize) }, null, 1));
writeFileSync('research/opportunities/staging/sedia-conditions.json', JSON.stringify({ created: today, note: 'Full topic conditions for open and forthcoming EU calls, with document links (research input, not listings).', topics: full }, null, 1));
const c = (f) => out.filter(f).length;
console.log(`staged ${out.length}: EU topics ${c((l) => l.type_code === '1')}, JU ${c((l) => l.type_code === '6')}, third-party calls ${c((l) => l.type_code === '8')}; open ${c((l) => l.call_status === 'open')}, forthcoming ${c((l) => l.call_status === 'forthcoming')}; with topic conditions ${c((l) => l._conditions_excerpt)}; skipped ${JSON.stringify(skipped)}`);
