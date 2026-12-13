// Stages every currently posted US federal funding opportunity from Grants.gov (the official system in which
// federal agencies publish their own funding notices). Read-only, public API (no key), US federal data (public
// domain). Writes research/opportunities/staging/grantsgov.json in batch format 3. Nothing is imported.
//
// Evidence: each record is the agency's own posting, read on the run date → provider, applicant types, eligibility,
// funding instrument, award range (if stated), closing date and application route are Confirmed for that posting.
// Required documents are in the full announcement / application package, which this harvester does not read →
// `documents` stays Unknown, so every record stays Unverified until a documents check is done.
import { writeFileSync, mkdirSync } from 'node:fs';
import { normalize } from './normalize-staging.mjs';
const API = 'https://api.grants.gov/v1/api';
const today = new Date().toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function post(path, body, tries = 3) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(`${API}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'LocalLinkResearch/1.0 (+https://github.com/emilystarz/locallink)' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json(); if (j.errorcode) throw new Error(j.msg); return j.data;
    } catch (e) { if (i + 1 >= tries) throw e; await sleep(2000 * (i + 1)); }
  }
}
const hits = [];
for (let start = 0; ; start += 500) {
  const d = await post('search2', { oppStatuses: 'posted', rows: 500, startRecordNum: start });
  hits.push(...d.oppHits); if (hits.length >= d.hitCount || !d.oppHits.length) break;
}
console.log(`search2: ${hits.length} posted opportunities`);
const strip = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const money = (v) => { const n = Number(String(v ?? '').replace(/[$,]/g, '')); return Number.isFinite(n) && n > 0 ? n : null; };
const usd = (n) => `$${n.toLocaleString('en-US')}`;
const parseDate = (s) => { const m = String(s ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };
const SUBJECT = { ED: 'education', ENV: 'environment', HL: 'health', ST: 'science', AR: 'arts', HU: 'humanities', CD: 'community', ELT: 'employment', ISS: 'social_services', AG: 'agriculture', EN: 'energy', NR: 'environment', T: 'transportation', HO: 'housing', LJL: 'law', BC: 'business', IS: 'information', DPR: 'emergency', FN: 'food', RA: 'recovery', RD: 'regional_development', CP: 'consumer', IIJ: 'infrastructure', ACA: 'health', O: 'other' };
const out = [], problems = [];
let i = 0;
async function worker() {
  while (i < hits.length) {
    const h = hits[i++];
    try {
      const d = await post('fetchOpportunity', { opportunityId: Number(h.id) });
      const s = d.synopsis ?? {};
      const types = (s.applicantTypes ?? []).map((t) => ({ id: t.id, label: t.description }));
      const individuals = types.some((t) => t.id === '21');
      const others = types.filter((t) => t.id !== '21');
      const applicant = individuals && !others.length ? 'individual' : individuals ? 'both' : 'organization';
      const ceil = money(s.awardCeiling), floor = money(s.awardFloor), total = money(s.estimatedFunding);
      const instrument = (s.fundingInstruments ?? []).map((f) => f.description).join(', ') || 'Grant';
      const cats = (s.fundingActivityCategories ?? []).map((c) => c.description);
      const close = parseDate(s.responseDateStr);
      const agency = s.agencyName || h.agency;
      const top = d.topAgencyDetails?.agencyName;
      const award = ceil && floor ? `${usd(floor)} to ${usd(ceil)} per award` : ceil ? `up to ${usd(ceil)} per award` : floor ? `from ${usd(floor)} per award` : null;
      const who = individuals && !others.length ? 'Individuals' : types.slice(0, 6).map((t) => t.label).join('; ') + (types.length > 6 ? `; and ${types.length - 6} more applicant types` : '');
      const url = `https://www.grants.gov/search-results-detail/${h.id}`;
      out.push({
        key: `grantsgov-${h.id}`, status: 'unverified',
        title: `${s.opportunityTitle ?? d.opportunityTitle ?? h.title} (${d.opportunityNumber ?? h.number})`.slice(0, 300),
        category: 'grant_award', subcategory: `US federal ${instrument.toLowerCase()} — ${agency}`, language: 'en',
        subjects: [...new Set(cats.map((c) => SUBJECT[(s.fundingActivityCategories ?? []).find((x) => x.description === c)?.id] ?? 'other'))],
        organization: { name: agency + (top && top !== agency ? ` (${top})` : ''), website_url: /^https?:\/\/\S+$/.test(s.fundingDescLinkUrl ?? '') ? s.fundingDescLinkUrl : 'https://www.grants.gov/', country_code: 'US', city: null },
        description: `US federal funding opportunity ${d.opportunityNumber ?? h.number} from ${agency}${top && top !== agency ? ` (${top})` : ''}: ${instrument.toLowerCase()}${cats.length ? ` in ${cats.slice(0, 3).join(', ').toLowerCase()}` : ''}. Who can apply: ${who}. ${award ? `Award: ${award}.` : 'Award amount not stated in the Grants.gov posting.'} ${close ? `Applications close ${close}.` : (strip(s.responseDateDesc) ? `Deadline: ${strip(s.responseDateDesc).slice(0, 120)}.` : '')} Apply through Grants.gov.`.replace(/\s+/g, ' ').trim(),
        country_code: 'US', location_precision: 'country', mode: 'remote', coverage_level: 'country', eligibility_scope: 'national', eligible_countries: ['US'],
        applicant_type: applicant, audiences: individuals ? ['adults'] : ['organizations'],
        eligibility: [`Eligible applicant types (Grants.gov): ${types.map((t) => t.label).join('; ') || 'not listed'}.`, strip(s.applicantEligibilityDesc).slice(0, 900)].filter(Boolean).join(' '),
        cost_type: 'free', application_fee: 'none', funding_available: 'yes',
        award_min: floor, award_max: ceil, award_currency: (floor || ceil) ? 'USD' : null, award_text: award ?? 'Not stated in the Grants.gov posting (see the full announcement).',
        deadline: close, availability: 'open', recurrence: 'unknown',
        application_url: url, website_url: /^https?:\/\/\S+$/.test(s.fundingDescLinkUrl ?? '') ? s.fundingDescLinkUrl : url, source_url: url,
        documents_status: 'unknown',
        checked_at: today, source_key: 'grants-gov', source_license: 'US federal government data from Grants.gov (public domain, 17 U.S.C. §105); not endorsed by HHS or the issuing agency', checklist_type: 'grant',
        external_id: `grantsgov:${h.id}`,
        evidence: {
          source_kind: 'official_data', url, process: `api:grants.gov fetchOpportunity ${today}`,
          checklist: { provider: 'confirmed', applicant_type: types.length ? 'confirmed' : 'unknown', eligibility: types.length ? 'confirmed' : 'unknown', funding: 'confirmed', application_route: 'confirmed', status_or_cycle: close ? 'confirmed' : 'unknown', deadline: close ? 'confirmed' : 'unknown', documents: 'unknown' },
          sources: [{ url, publisher: `${agency} via Grants.gov`, accessed: today, updated: s.lastUpdatedDate ?? null, claims: ['agency', 'applicant types', 'eligibility text', 'instrument', 'award floor/ceiling', 'close date', 'posted status'], level: 'confirmed', contradictions: null }],
          note: 'Agency posting on Grants.gov read through the official API. Required documents not checked (full announcement / application package).',
        },
      });
    } catch (e) { problems.push(`${h.id}: ${e.message}`); }
    await sleep(250);
  }
}
await Promise.all([worker(), worker(), worker()]);
out.sort((a, b) => a.key.localeCompare(b.key));
mkdirSync('research/opportunities/staging', { recursive: true });
writeFileSync('research/opportunities/staging/grantsgov.json', JSON.stringify({ batch: `staging-grantsgov-${today}`, format: 3, created: today, source: 'Grants.gov (posted opportunities)', source_key: 'grants-gov', listings: out.map(normalize) }, null, 1));
const c = (f) => out.filter(f).length;
console.log(`staged ${out.length}; individuals only ${c((l) => l.applicant_type === 'individual')}; individuals + organisations ${c((l) => l.applicant_type === 'both')}; organisations ${c((l) => l.applicant_type === 'organization')}; with close date ${c((l) => l.deadline)}; with award amount ${c((l) => l.award_max || l.award_min)}; fetch problems ${problems.length}`);
if (problems.length) console.log(problems.slice(0, 10).join('\n'));
