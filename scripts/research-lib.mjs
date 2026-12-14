// Shared rules for LocalLink research batches: validation, normalization, duplicate detection
// and the import plan. Used by validate-batch.mjs (offline) and import-batch.mjs (GitHub Action).
import { createHash } from 'node:crypto';

export const CATEGORIES = [
  'internship', 'research', 'summer_program', 'competition', 'olympiad', 'scholarship', 'volunteering', 'mentorship',
  'fellowship', 'apprenticeship', 'youth_council', 'leadership', 'entrepreneurship', 'career_development', 'workshop',
  'conference', 'education_program', 'tutoring', 'exchange', 'community_project', 'grant_award', 'community_resource',
  'support_service', 'event',
  // migration 005
  'citizen_science', 'public_consultation', 'artist_residency', 'call_for_submissions', 'incubator_accelerator',
  // community services (migration 004)
  'food_assistance', 'basic_needs', 'crisis_helpline', 'mental_health_service', 'peer_support_group', 'health_clinic',
  'substance_use_support', 'housing_assistance', 'family_violence_support', 'legal_aid', 'financial_assistance', 'public_benefits',
  'employment_service', 'small_business_support', 'adult_learning', 'digital_inclusion', 'immigrant_refugee_support',
  'disability_support', 'youth_service', 'older_adult_service', 'family_childcare', 'caregiver_support', 'transport_assistance',
  'disaster_relief', 'civic_consumer_help', 'arts_culture_program', 'sports_recreation_program', 'social_group',
  'environment_conservation', 'animal_welfare', 'paperwork_help', 'tax_help',
  // useful public places
  'community_center', 'library', 'public_toilet', 'drinking_water', 'community_fridge', 'community_garden',
  'park_recreation_facility', 'cooling_warming_center', 'free_wifi_computers', 'charging_station', 'makerspace',
  'study_work_space', 'information_center', 'recycling_facility', 'library_of_things', 'repair_cafe', 'public_shower',
  // organizations
  'community_organization',
];
/** Listing type of each category — mirrors public.categories.kind. */
export const KIND = Object.fromEntries(CATEGORIES.map((c) => [c, 'opportunity']));
for (const c of CATEGORIES.slice(CATEGORIES.indexOf('food_assistance'), CATEGORIES.indexOf('community_center'))) KIND[c] = 'service';
for (const c of CATEGORIES.slice(CATEGORIES.indexOf('community_center'), CATEGORIES.indexOf('community_organization'))) KIND[c] = 'place';
Object.assign(KIND, { support_service: 'service', community_resource: 'service', tutoring: 'service', event: 'event', community_organization: 'organization' });
export const AUDIENCES = ['all_ages', 'children', 'teens', 'young_adults', 'adults', 'older_adults', 'families', 'caregivers',
  'students', 'professionals', 'job_seekers', 'people_with_disabilities', 'women', 'lgbtq', 'refugees_migrants', 'veterans',
  'low_income', 'indigenous', 'entrepreneurs'];
export const ACCESS_METHODS = ['in_person', 'phone', 'text', 'chat', 'online', 'email', 'video'];
const WIDE = ['region', 'country', 'multi_country', 'worldwide'];
const EVIDENCE_KINDS = ['official_site', 'government_directory', 'official_dataset', 'official_document', 'secondary'];
/** What a "verified" record must have been checked for (format-2 batches). */
export const REQUIRED_CHECKS = ['exists', 'operator', 'location_or_coverage', 'eligibility', 'access', 'status'];
export const SUBJECTS = [
  'psychology', 'neuroscience', 'mental_health', 'biology', 'medicine', 'public_health', 'chemistry', 'physics', 'mathematics',
  'engineering', 'computer_science', 'artificial_intelligence', 'technology', 'business', 'finance', 'economics', 'law',
  'political_science', 'international_relations', 'social_science', 'sociology', 'education', 'environmental_science',
  'sustainability', 'architecture', 'arts', 'design', 'writing_journalism', 'humanities', 'history', 'languages',
  'entrepreneurship', 'astronomy_space', 'general',
];
const ENUMS = {
  status: ['verified', 'unverified', 'needs_review', 'expired', 'rejected'],
  mode: ['in_person', 'remote', 'hybrid'],
  location_precision: ['exact', 'approximate', 'city', 'country'],
  eligibility_scope: ['worldwide', 'specific_countries', 'national', 'local', 'unknown'],
  international_applicants: ['yes', 'no', 'unknown'],
  travel_required: ['yes', 'no', 'unknown'],
  compensation: ['paid', 'stipend', 'unpaid', 'not_applicable', 'unknown'],
  compensation_period: ['hour', 'week', 'month', 'year', 'total'],
  cost_type: ['free', 'paid', 'varies', 'unknown'],
  application_fee: ['none', 'required', 'unknown'],
  funding_available: ['yes', 'no', 'unknown'],
  time_commitment: ['full_time', 'part_time', 'flexible', 'unknown'],
  availability: ['open', 'rolling', 'ongoing', 'closed', 'unknown', 'temporarily_closed', 'permanently_closed'],
  recurrence: ['ongoing', 'recurring', 'seasonal', 'annual', 'temporary', 'one_time', 'unknown'],
  coverage_level: ['address', 'neighborhood', 'city', 'region', 'country', 'multi_country', 'worldwide', 'unknown'],
  appointment: ['walk_in', 'appointment', 'referral', 'registration', 'mixed', 'not_needed', 'unknown'],
  accessibility: ['accessible', 'partly_accessible', 'not_accessible', 'unknown'],
};
const EDUCATION = ['primary', 'middle', 'secondary', 'recent_graduate', 'undergraduate', 'graduate', 'adult'];
const DATE_FIELDS = ['application_opens', 'deadline', 'program_start', 'program_end', 'checked_at'];

export function uuidFrom(key) {
  const h = createHash('sha1').update('locallink-seed:' + key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16], 16) & 0x3) | 0x8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
/** Listing ids are derived from research keys exactly like the starter seed, so reusing a starter key updates it. */
export const listingId = (key) => uuidFrom('res:' + key);
export const orgIdFromName = (name) => uuidFrom('org:name:' + normKey(name));

export const normKey = (s) => (s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
// same rule as public.normalize_url in the database
export const normUrl = (u) => {
  const v = (u || '').toLowerCase().trim().replace(/^https?:\/\/(www\.)?/, '').replace(/#.*$/, '').replace(/\/+$/, '');
  return v || null;
};
/** A URL that points at a specific page (not just a homepage) is strong duplicate evidence. */
export const isSpecificUrl = (u) => {
  const n = normUrl(u);
  return Boolean(n && n.includes('/') && n.split('/').slice(1).join('/').length > 1);
};
const words = (s) => new Set((s || '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 3));
export function similarity(a, b) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}
const isUrl = (u) => typeof u === 'string' && /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(u) && u.length <= 500;

/** Returns a list of problems; empty means the listing can be imported. */
export function validateListing(l, { strict = false, format = strict ? 2 : 1 } = {}) {
  const p = [];
  const req = (k) => { if (l[k] == null || l[k] === '') p.push(`missing ${k}`); };
  ['key', 'status', 'title', 'description', 'category', 'country_code', 'mode', 'source_url', 'checked_at'].forEach(req);
  if (l.key && !/^[a-z0-9][a-z0-9-]{2,80}$/.test(l.key)) p.push('key must be lowercase letters, digits and dashes');
  for (const [k, vals] of Object.entries(ENUMS)) if (l[k] != null && !vals.includes(l[k])) p.push(`${k} must be one of ${vals.join('/')}`);
  if (l.category && !CATEGORIES.includes(l.category)) p.push(`unknown category ${l.category}`);
  if (l.subcategory && l.subcategory.length > 80) p.push('subcategory longer than 80 characters (database limit)');
  for (const s of l.subjects ?? []) if (!SUBJECTS.includes(s)) p.push(`unknown subject ${s}`);
  for (const e of l.education_levels ?? []) if (!EDUCATION.includes(e)) p.push(`unknown education level ${e}`);
  if (l.country_code && !/^[A-Z]{2}$/.test(l.country_code)) p.push('country_code must be 2 capital letters');
  for (const c of l.eligible_countries ?? []) if (!/^[A-Z]{2}$/.test(c)) p.push(`bad eligible country ${c}`);
  if (l.eligibility_scope === 'specific_countries' && !(l.eligible_countries ?? []).length) p.push('specific_countries needs eligible_countries');
  for (const k of ['source_url', 'website_url', 'application_url']) if (l[k] && !isUrl(l[k])) p.push(`${k} is not a valid http(s) URL`);
  for (const u of l.additional_sources ?? []) if (!isUrl(u)) p.push(`bad additional source ${u}`);
  for (const k of DATE_FIELDS) if (l[k] && !/^\d{4}-\d{2}-\d{2}$/.test(l[k])) p.push(`${k} must be YYYY-MM-DD`);
  const noPinOk = l.location_confidential || WIDE.includes(l.coverage_level);
  if (l.mode !== 'remote' && !noPinOk && (typeof l.lat !== 'number' || typeof l.lng !== 'number')) p.push('in-person/hybrid listings need lat and lng (or a region/country coverage_level, or location_confidential)');
  if (l.location_confidential && (l.lat != null || l.address_public)) p.push('confidential locations must not have coordinates or an address');
  for (const a of l.audiences ?? []) if (!AUDIENCES.includes(a)) p.push(`unknown audience ${a}`);
  for (const a of l.access_methods ?? []) if (!ACCESS_METHODS.includes(a)) p.push(`unknown access method ${a}`);
  for (const x of l.languages_served ?? []) if (!/^[a-z]{2,3}$/.test(x)) p.push(`languages_served must be ISO codes (${x})`);
  if (KIND[l.category] === 'event' || l.recurrence === 'one_time')
    p.push('one-time events belong in People Sent, not in the researched directory');
  if (l.mode === 'remote' && (l.lat != null || l.lng != null)) p.push('remote listings must not have map coordinates');
  if (l.min_age != null && l.max_age != null && l.min_age > l.max_age) p.push('min_age > max_age');
  if (l.grade_min != null && (l.grade_min < 1 || l.grade_min > 13)) p.push('grade_min out of 1–13');
  if (l.grade_max != null && (l.grade_max < 1 || l.grade_max > 13)) p.push('grade_max out of 1–13');
  // Chinese, Japanese and Korean say the same in far fewer characters
  const minDesc = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(l.description ?? '') ? 30 : 80;
  if (l.description && l.description.length < minDesc) p.push(`description too short to be useful (< ${minDesc} chars)`);
  if (l.description && l.description.length > 3000) p.push('description too long');
  if (l.status === 'verified' && !l.checked_at) p.push('verified listings need checked_at');
  if (l.status === 'unverified' && !l.verification_note) p.push('unverified listings should explain what is unconfirmed (verification_note)');
  if (l.status === 'rejected' && !l.rejection_reason) p.push('rejected listings need rejection_reason');
  if (l.compensation_amount != null && !l.compensation_currency) p.push('compensation_amount needs compensation_currency');
  if (!l.organization?.name) p.push('missing organization.name');
  if (strict) {
    // format-2 batches: every listing records how it was checked; "verified" needs an official source checked for the essentials
    if (!l.recurrence || l.recurrence === 'unknown') { if (l.status === 'verified') p.push('verified listings need a known recurrence (ongoing/recurring/seasonal/annual)'); }
    if (!(l.audiences ?? []).length) p.push('missing audiences');
    const ev = l.evidence;
    if (l.status === 'verified') {
      if (!ev) p.push('verified listings need evidence');
      else {
        if (!EVIDENCE_KINDS.includes(ev.source_kind) || ev.source_kind === 'secondary') p.push('verified listings need an official source (evidence.source_kind)');
        if (!isUrl(ev.url)) p.push('evidence.url must be the official page that was opened');
        const miss = format >= 3 ? [] : REQUIRED_CHECKS.filter((c) => !(ev.checked_fields ?? []).includes(c));
        if (miss.length) p.push(`evidence.checked_fields missing ${miss.join(', ')}`);
      }
    }
    if (ev?.source_kind && !EVIDENCE_KINDS.includes(ev.source_kind)) p.push(`bad evidence.source_kind ${ev.source_kind}`);
  }
  if (format >= 3) {
    const type = checklistTypeFor(l);
    const cl = l.evidence?.checklist;
    if (!cl) p.push('format-3 records need evidence.checklist');
    else {
      for (const [k, v] of Object.entries(cl)) if (!CHECK_VALUES.includes(v)) p.push(`checklist ${k}: bad value ${v}`);
      const r = checklistResult(type, cl, { operatorDataset: l.evidence?.operator_dataset === true });
      if (l.status === 'verified' && !r.ok) p.push(`verified but checklist "${type}" incomplete: ${r.missing.join(', ')}`);
    }
    if (!l.source_key) p.push('format-3 records need source_key (research/sources/registry.json)');
  }
  return p;
}

/** Converts a batch listing into a database row for public.resources. */
export function toRow(l, orgId, today) {
  // 'expired' in a batch means the cycle has ended; the database keeps verification and expiry separately.
  const expired = l.status === 'expired' || Boolean(l.deadline && l.deadline < today && !['rolling', 'ongoing'].includes(l.availability));
  return {
    id: listingId(l.key),
    research_key: l.key,
    title: l.title, description: l.description, category: l.category, subcategory: l.subcategory ?? null, subjects: l.subjects ?? [],
    organization_id: orgId,
    country_code: l.country_code, region: l.region ?? null, city: l.city ?? null, postal_code: l.postal_code ?? null,
    address_public: l.address_public ?? null, lat: l.mode === 'remote' ? null : l.lat, lng: l.mode === 'remote' ? null : l.lng,
    location_precision: l.location_precision ?? (l.mode === 'remote' ? 'country' : 'city'), mode: l.mode,
    eligibility: l.eligibility ?? null, min_age: l.min_age ?? null, max_age: l.max_age ?? null,
    grade_min: l.grade_min ?? null, grade_max: l.grade_max ?? null, education_levels: l.education_levels ?? [], education_text: l.education_text ?? null,
    eligibility_scope: l.eligibility_scope ?? 'unknown', eligible_countries: l.eligible_countries ?? [],
    residency_requirements: l.residency_requirements ?? null, academic_requirements: l.academic_requirements ?? null,
    experience_requirements: l.experience_requirements ?? null, international_applicants: l.international_applicants ?? 'unknown',
    travel_required: l.travel_required ?? 'unknown',
    compensation: l.compensation ?? 'unknown', compensation_amount: l.compensation_amount ?? null,
    compensation_currency: l.compensation_currency ?? null, compensation_period: l.compensation_period ?? null,
    cost_type: l.cost_type ?? 'unknown', cost_amount: l.cost_amount ?? null, cost_currency: l.cost_currency ?? null,
    application_fee: l.application_fee ?? 'unknown', application_fee_amount: l.application_fee_amount ?? null,
    application_fee_currency: l.application_fee_currency ?? null, funding_available: l.funding_available ?? 'unknown',
    application_opens: l.application_opens ?? null, deadline: l.deadline ?? null, program_start: l.program_start ?? null,
    program_end: l.program_end ?? null, duration_text: l.duration_text ?? null, time_commitment: l.time_commitment ?? 'unknown',
    hours_per_week: l.hours_per_week ?? null, availability: expired ? 'closed' : l.availability ?? 'unknown', is_expired: expired,
    website_url: l.website_url ?? null, application_url: l.application_url ?? null, source_url: l.source_url,
    additional_sources: l.additional_sources ?? [], contact_email: l.contact_email ?? null, contact_phone: l.contact_phone ?? null,
    details: l.details ?? null, language: l.language ?? 'en',
    source_type: 'ai_found', verification_status: l.status === 'expired' ? (l.verified_before_expiry ? 'verified' : 'unverified') : l.status, verification_note: l.verification_note ?? null,
    last_checked_at: l.checked_at ? `${l.checked_at}T12:00:00Z` : null, check_failures: 0,
    ...(l.recurrence || l.audiences || l.access_methods || l.coverage_level ? {
      recurrence: l.recurrence ?? 'unknown', audiences: l.audiences ?? [], access_methods: l.access_methods ?? [],
      coverage_level: l.coverage_level ?? 'unknown', service_area: l.service_area ?? null, hours_text: l.hours_text ?? null,
      open_24_7: l.open_24_7 ?? null, appointment: l.appointment ?? 'unknown', access_requirements: l.access_requirements ?? null,
      accessibility: l.accessibility ?? 'unknown', accessibility_text: l.accessibility_text ?? null,
      languages_served: l.languages_served ?? [], location_confidential: Boolean(l.location_confidential),
    } : {}),
    // migration 005 fields (only sent when the batch uses them)
    ...(l.source_key ? {
      source_key: l.source_key, source_record_id: l.external_id ?? null, source_license: l.source_license ?? null,
      source_attribution: l.source_attribution ?? null, next_review_at: l.next_review_at ?? null, tags: l.tags ?? [],
      map_layer: l.map_layer ?? 'main', facility_features: l.facility_features ?? [], public_access: l.public_access ?? 'unknown',
      location_note: l.location_note ?? null, seasonal_note: l.seasonal_note ?? null,
      parent_id: l.parent_key ? listingId(l.parent_key) : null,
      documents_status: l.documents_status ?? 'unknown', required_documents: l.required_documents ?? [], document_rules: l.document_rules ?? null,
      application_steps: l.application_steps ?? [], waiting_list: l.waiting_list ?? null, appeal_info: l.appeal_info ?? null, renewal_info: l.renewal_info ?? null,
      applicant_type: l.applicant_type ?? 'unknown', award_text: l.award_text ?? null, award_min: l.award_min ?? null, award_max: l.award_max ?? null,
      award_currency: l.award_currency ?? null, funding_covers: l.funding_covers ?? [], need_based: l.need_based ?? null, merit_based: l.merit_based ?? null,
      selection_criteria: l.selection_criteria ?? null, next_cycle: l.next_cycle ?? null,
    } : {}),
  };
}

/**
 * Decides, for each listing, whether to create it, update an existing AI Found listing, or skip it.
 * Community (People Sent) listings are never modified.
 */
/** Sources whose licence is share-alike (ODbL). Records from them are never de-duplicated against, merged with or
 *  linked to records from other sources automatically (research/sources/ODBL-PARIS.md). */
export const ODBL_SOURCES = new Set(['paris-sanisettes', 'paris-fontaines']);
const isOdbl = (k) => ODBL_SOURCES.has(k ?? '');

export function buildPlan(listings, existing, { strict = false, format = strict ? 2 : 1 } = {}) {
  const byId = new Map(existing.map((r) => [r.id, r]));
  const byKey = new Map(existing.filter((r) => r.research_key).map((r) => [r.research_key, r]));
  const plan = [];
  const seenInBatch = [];
  // spatial index (~1 km cells) so large place batches don't compare every pair
  const cell = (lat, lng) => `${Math.floor(lat * 100)}:${Math.floor(lng * 100)}`;
  const near = (grid, l) => {
    const out = [];
    const cy = Math.floor(l.lat * 100), cx = Math.floor(l.lng * 100);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out.push(...(grid.get(`${cy + dy}:${cx + dx}`) ?? []));
    return out;
  };
  const existingPlaces = new Map(), batchPlaces = new Map();
  const existingOther = [];
  for (const r of existing) {
    const x = rowAsListing(r);
    if (typeof r.lat === 'number' && KIND[r.category] === 'place') { const k = cell(r.lat, r.lng); existingPlaces.set(k, [...(existingPlaces.get(k) ?? []), [r, x]]); }
    else existingOther.push([r, x]);
  }
  for (const l of listings) {
    if (l.status === 'rejected') { plan.push({ action: 'reject', listing: l, reason: l.rejection_reason }); continue; }
    const problems = validateListing(l, { strict, format });
    if (problems.length) { plan.push({ action: 'invalid', listing: l, reason: problems.join('; ') }); continue; }
    const place = isPlace(l);
    const inBatch = place ? near(batchPlaces, l).find((o) => o.key !== l.key && duplicateReason(l, o)) : seenInBatch.find((o) => duplicateReason(l, o));
    if (inBatch) { plan.push({ action: 'duplicate', listing: l, reason: `duplicate of ${inBatch.key} in this batch (${duplicateReason(l, inBatch)})` }); continue; }
    if (place) { const k = cell(l.lat, l.lng); batchPlaces.set(k, [...(batchPlaces.get(k) ?? []), l]); }
    else seenInBatch.push(l);

    const own = byKey.get(l.key) ?? byId.get(listingId(l.key));
    if (own) {
      if (own.source_type !== 'ai_found') { plan.push({ action: 'skip', listing: l, reason: 'id belongs to a community listing' }); continue; }
      plan.push({ action: 'update', listing: l, targetId: own.id, reason: own.research_key === l.key ? 'same research key' : 'starter listing with this key' });
      continue;
    }
    let match = null, why = '';
    for (const [r, x] of place ? near(existingPlaces, l) : existingOther) {
      const reason = duplicateReason(l, x);
      if (reason) { match = r; why = reason; break; }
    }
    if (match && isOdbl(match.source_key) !== isOdbl(l.source_key)) {
      plan.push({ action: 'review', listing: l, targetId: match.id, reason: `possible duplicate across an ODbL boundary (${why}); needs a manual decision — not merged or dropped automatically` });
      continue;
    }
    if (match) {
      if (match.source_type === 'people_sent') plan.push({ action: 'duplicate', listing: l, targetId: match.id, reason: `already listed by the community (${why})` });
      else if (match.research_key && match.research_key !== l.key) plan.push({ action: 'duplicate', listing: l, targetId: match.id, reason: `matches AI listing ${match.research_key} (${why}); reuse that key to update it` });
      else plan.push({ action: 'update', listing: l, targetId: match.id, reason: `matches existing AI listing (${why})` });
      continue;
    }
    plan.push({ action: 'create', listing: l });
  }
  return plan;
}

function rowAsListing(r) {
  return { key: r.research_key ?? r.id, title: r.title, description: r.description, country_code: r.country_code, city: r.city,
    category: r.category, lat: r.lat, lng: r.lng, source_key: r.source_key ?? null,
    source_url: r.source_url, website_url: r.website_url, application_url: r.application_url, organization: { name: r._org_name ?? '' } };
}

/** Why two listings look like the same opportunity, or '' if they don't.
 *  A shared *source* page is not enough on its own (one news article or directory can list many programmes),
 *  so it only counts together with a similar title. A shared specific *application* link is strong evidence. */
/** Distance in metres between two points. */
export function metres(aLat, aLng, bLat, bLng) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const isPlace = (l) => KIND[l.category] === 'place' && typeof l.lat === 'number' && typeof l.lng === 'number';
/** Physical places are compared by position: same kind of place within 25 m is the same place.
 *  Text similarity is not used for them (two toilets on the same street have near-identical names). */
// unnamed street furniture: position alone identifies it
const ANONYMOUS_PLACES = ['public_toilet', 'drinking_water', 'charging_station', 'community_fridge', 'recycling_facility'];
export function placeDuplicateReason(a, b) {
  if (a.category !== b.category || typeof b.lat !== 'number') return '';
  const d = metres(a.lat, a.lng, b.lat, b.lng);
  if (ANONYMOUS_PLACES.includes(a.category)) return d <= 20 ? `same kind of place ${Math.round(d)} m away` : '';
  // named places (libraries, community centres…): several can share a building, so the names must match too
  const sim = similarity(a.title, b.title);
  if ((d <= 60 && sim >= 0.5) || (d <= 5 && sim >= 0.2) || (d <= 100 && normKey(a.title) === normKey(b.title))) return `same place ${Math.round(d)} m away with a similar name`;
  return '';
}

export function duplicateReason(a, b) {
  if (isPlace(a) && (isPlace(b) || (typeof b.lat === 'number' && KIND[b.category] === 'place'))) return placeDuplicateReason(a, b);
  if (a.external_id && b.external_id) return a.external_id === b.external_id ? 'same source record' : '';
  const titleSim = similarity(a.title, b.title);
  if (isSpecificUrl(a.application_url) && normUrl(a.application_url) === normUrl(b.application_url)) return 'same application link';
  for (const [ka, kb] of [['source_url', 'source_url'], ['application_url', 'source_url'], ['source_url', 'application_url']]) {
    if (isSpecificUrl(a[ka]) && normUrl(a[ka]) === normUrl(b[kb]) && titleSim >= 0.7) return `same ${ka.replace('_url', '')} link and similar title`;
  }
  if (normKey(a.title) === normKey(b.title) && a.country_code === b.country_code && normKey(a.city) === normKey(b.city)) return 'same title and place';
  const sameOrg = a.organization?.name && b.organization?.name && normKey(a.organization.name) === normKey(b.organization.name);
  if (sameOrg && titleSim >= 0.85) return 'same organization, near-identical title';
  if (sameOrg && titleSim >= 0.4 && similarity(a.description, b.description) >= 0.55) return 'same organization, very similar title and description';
  return '';
}

// ---------------------------------------------------------------------------------------------
// Type-specific verification checklists (research/VERIFICATION.md explains each check and value).
//
// Values:
//   confirmed        record-specific evidence: the provider's/operator's own page or document for THIS
//                    record states it (URL + date recorded), or for remote services the provider's page.
//   source_reported  stated for this record in a field of an official dataset (dataset + date recorded);
//                    not independently confirmed. Never enough for operating status.
//   not_published    the provider's own source was checked and does not state it ("Not specified by provider").
//   not_applicable   the check does not apply.
//   unknown          not checked, nothing found, or only secondary sources (legacy value: "unconfirmed").
//
// Facility checklists have three parts:
//   existence  exists, exact_location, operator, public_access — "source-verified existence": each must be
//              confirmed, or source_reported by the operator's/responsible authority's OWN dataset.
//   core       must be confirmed (record-specific). For facilities this is the current operating status:
//              a dataset row saying "in service" does not prove the facility is functioning today.
//   detail     hours, accessibility, cost, services… never block counting, but each is displayed with its
//              evidence level; a missing field is "unknown", never assumed (unknown cost is not "free").
// Other checklists (services, funding, programmes) keep: every core check confirmed; every detail check
// confirmed, not_published or not_applicable.
export const CHECK_VALUES = ['confirmed', 'source_reported', 'not_published', 'not_applicable', 'unknown', 'unconfirmed'];
const FACILITY_EXISTENCE = ['exists', 'exact_location', 'operator', 'public_access'];
export const CHECKLISTS = {
  restroom:        { facility: true, existence: FACILITY_EXISTENCE, core: ['status'], detail: ['hours', 'accessibility', 'cost', 'access_restrictions', 'seasonal', 'contact'] },
  drinking_water:  { facility: true, existence: FACILITY_EXISTENCE, core: ['status'], detail: ['hours', 'seasonal'] },
  public_place:    { facility: true, existence: FACILITY_EXISTENCE, core: ['status'], detail: ['hours', 'accessibility', 'cost', 'services', 'access_restrictions', 'contact'] },
  computer_access: { facility: true, existence: FACILITY_EXISTENCE, core: ['status'], detail: ['hours', 'accessibility', 'cost', 'access_restrictions', 'contact'], existence_extra: ['services'] },
  helpline:        { core: ['operator', 'access_channel', 'coverage', 'status'], detail: ['hours', 'cost', 'audience', 'languages'] },
  service:         { core: ['operator', 'service_offered', 'coverage', 'access_route', 'status'], detail: ['eligibility', 'cost', 'hours', 'documents', 'appointment', 'languages'] },
  scholarship:     { core: ['provider', 'eligibility', 'funding', 'application_route', 'official_link', 'status_or_cycle'], detail: ['deadline', 'documents', 'education_level', 'nationality_residency', 'selection_criteria'] },
  grant:           { core: ['provider', 'applicant_type', 'eligibility', 'funding', 'application_route', 'status_or_cycle'], detail: ['deadline', 'documents'] },
  program:         { core: ['provider', 'eligibility', 'format_location', 'application_route', 'status_or_cycle'], detail: ['dates_deadline', 'cost_compensation', 'documents', 'age_education'] },
  organization:    { core: ['exists', 'public_offering', 'participation_route', 'coverage', 'status'], detail: ['membership', 'contact'] },
};
/** Which checklist applies to a listing (a batch can override with `checklist_type`). */
export function checklistTypeFor(l) {
  if (l.checklist_type) return l.checklist_type;
  const c = l.category;
  if (c === 'public_toilet' || c === 'public_shower') return 'restroom';
  if (c === 'drinking_water') return 'drinking_water';
  if (c === 'free_wifi_computers') return 'computer_access';
  if (c === 'scholarship') return 'scholarship';
  if (c === 'grant_award') return 'grant';
  if (c === 'community_organization') return 'organization';
  if (c === 'crisis_helpline') return 'helpline';
  if (KIND[c] === 'place') return 'public_place';
  if (KIND[c] === 'service') return (l.mode === 'remote' && (l.access_methods ?? []).some((a) => ['phone', 'text', 'chat'].includes(a)) && !(l.access_methods ?? []).includes('in_person')) ? 'helpline' : 'service';
  return 'program';
}
/**
 * Does the evidence allow this record to count toward the verified goal?
 * Returns { ok, missing, existence, levels } — `existence` is true when existence/location/operator/public
 * access are source-verified (facilities only); `levels` maps every check to its recorded value.
 * `opts.operatorDataset` must be true for source_reported values to satisfy the existence group: the dataset
 * is published by the operator or the authority responsible for the facilities (not a third-party aggregator).
 */
export function checklistResult(type, checklist = {}, opts = {}) {
  const def = CHECKLISTS[type];
  if (!def) return { ok: false, missing: [`unknown checklist ${type}`], existence: false, levels: {} };
  const v = (k) => (checklist[k] === 'unconfirmed' ? 'unknown' : checklist[k] ?? 'unknown');
  const levels = Object.fromEntries([...(def.existence ?? []), ...(def.existence_extra ?? []), ...def.core, ...def.detail].map((k) => [k, v(k)]));
  if (def.facility) {
    const okEx = (k) => v(k) === 'confirmed' || (v(k) === 'source_reported' && opts.operatorDataset === true);
    const exMissing = [...def.existence, ...(def.existence_extra ?? [])].filter((k) => !okEx(k)).map((k) => `${k} (existence)`);
    const coreMissing = def.core.filter((k) => v(k) !== 'confirmed').map((k) => `${k} (${v(k) === 'source_reported' ? 'only dataset-reported' : 'core'})`);
    const missing = [...exMissing, ...coreMissing];
    return { ok: missing.length === 0, missing, existence: exMissing.length === 0, levels };
  }
  const missing = [
    ...def.core.filter((k) => v(k) !== 'confirmed').map((k) => `${k} (core)`),
    ...def.detail.filter((k) => !['confirmed', 'not_published', 'not_applicable'].includes(v(k))).map((k) => k),
  ];
  return { ok: missing.length === 0, missing, existence: null, levels };
}
