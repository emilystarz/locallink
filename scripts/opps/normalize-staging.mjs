// Brings staged opportunity records in line with the batch validator (shared by the harvesters and for re-processing
// existing staging files). Pure function of each record: no network, no change to evidence levels.
import { readFileSync, writeFileSync } from 'node:fs';
const SUBJECT_MAP = { health: 'public_health', science: 'general', environment: 'environmental_science', social_services: 'social_science', other: 'general',
  food: 'sustainability', agriculture: 'environmental_science', education: 'education', arts: 'arts', humanities: 'humanities', community: 'social_science',
  employment: 'economics', energy: 'sustainability', transportation: 'engineering', housing: 'social_science', law: 'law', business: 'business',
  information: 'technology', emergency: 'public_health', recovery: 'social_science', regional_development: 'economics', consumer: 'economics', infrastructure: 'engineering' };
const EU27 = ['AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IE','IT','LV','LT','LU','MT','NL','PL','PT','RO','SK','SI','ES','SE'];
export function normalize(l) {
  const out = { ...l };
  out.subjects = [...new Set((l.subjects ?? []).map((s) => SUBJECT_MAP[s] ?? s))];
  if (!out.subjects.length) out.subjects = ['general'];
  out.audiences = (l.audiences ?? []).map((a) => (a === 'organizations' ? 'professionals' : a));
  if (out.evidence?.source_kind === 'official_data') out.evidence = { ...out.evidence, source_kind: 'official_dataset' };
  if (l.source_key === 'eu-funding-tenders') {
    out.country_code = 'BE'; out.city = 'Brussels'; out.location_precision = 'country'; out.coverage_level = 'multi_country';
    if (!out.audiences.length) out.audiences = ['professionals'];
    if (l.call_status === 'forthcoming') { out.availability = 'unknown'; out.next_cycle = 'Forthcoming call: not yet open for submissions (opening date on the portal).'; }
    out.organization = { ...out.organization, country_code: 'BE', city: 'Brussels' };
    out.eligibility = out.eligibility ?? 'Not yet checked: eligibility is set in the call conditions on the EU Funding & Tenders Portal (usually legal entities in EU Member States and associated countries).';
  }
  out.verification_note = out.verification_note ?? (l.source_key === 'grants-gov'
    ? 'Unverified: agency posting on Grants.gov confirms provider, applicant types, eligibility text, funding instrument, award range (where stated) and closing date; required documents (full announcement / application package) not yet checked.'
    : 'Unverified: EU portal search data confirms title, status, deadlines and budget; applicant type, eligibility and required documents are in the call conditions and have not been checked.');
  return out;
}
if (process.argv[2]) {
  for (const f of process.argv.slice(2)) {
    const b = JSON.parse(readFileSync(f, 'utf8'));
    b.listings = b.listings.map(normalize);
    writeFileSync(f, JSON.stringify(b, null, 1));
    console.log(`${f}: normalized ${b.listings.length}`);
  }
}
