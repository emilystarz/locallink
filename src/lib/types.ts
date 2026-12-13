export type SourceType = 'ai_found' | 'people_sent';
export type VerificationStatus = 'verified' | 'people_sent' | 'unverified' | 'needs_review';
export type Mode = 'in_person' | 'remote' | 'hybrid';
export type CostType = 'free' | 'paid' | 'varies' | 'unknown';
export type Availability = 'open' | 'rolling' | 'ongoing' | 'closed' | 'unknown' | 'temporarily_closed' | 'permanently_closed';
export type EducationLevel = 'primary' | 'middle' | 'secondary' | 'recent_graduate' | 'undergraduate' | 'graduate' | 'adult';
export type LocationPrecision = 'exact' | 'approximate' | 'city' | 'country';

export const CATEGORIES = [
  'internship', 'research', 'summer_program', 'competition', 'olympiad', 'scholarship', 'volunteering',
  'mentorship', 'fellowship', 'apprenticeship', 'youth_council', 'leadership', 'entrepreneurship',
  'career_development', 'workshop', 'conference', 'education_program', 'tutoring', 'exchange',
  'community_project', 'grant_award', 'community_resource', 'support_service', 'event',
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
] as const;
export type Category = (typeof CATEGORIES)[number];

/** What kind of listing a category is — mirrors public.categories.kind. */
export type ListingType = 'opportunity' | 'service' | 'place' | 'organization' | 'event';
export const LISTING_TYPES: ListingType[] = ['opportunity', 'service', 'place', 'organization', 'event'];
const FIRST_SERVICE = CATEGORIES.indexOf('food_assistance');
const FIRST_PLACE = CATEGORIES.indexOf('community_center');
export function kindOf(c: string): ListingType {
  if (c === 'event') return 'event';
  if (c === 'community_organization') return 'organization';
  if (c === 'support_service' || c === 'community_resource' || c === 'tutoring') return 'service';
  const i = CATEGORIES.indexOf(c as Category);
  if (i >= FIRST_PLACE) return 'place';
  if (i >= FIRST_SERVICE) return 'service';
  return 'opportunity';
}
export const categoriesOfKind = (k: ListingType) => CATEGORIES.filter((c) => kindOf(c) === k);
/** Place categories: loaded by visible map area (lib/mapData), never all at once. */
export const PLACE_CATEGORIES = categoriesOfKind('place');

export type Recurrence = 'ongoing' | 'recurring' | 'seasonal' | 'annual' | 'temporary' | 'one_time' | 'unknown';
export const RECURRENCES: Recurrence[] = ['ongoing', 'recurring', 'seasonal', 'annual', 'temporary', 'one_time', 'unknown'];
export const AUDIENCES = ['all_ages', 'children', 'teens', 'young_adults', 'adults', 'older_adults', 'families', 'caregivers',
  'students', 'professionals', 'job_seekers', 'people_with_disabilities', 'women', 'lgbtq', 'refugees_migrants', 'veterans',
  'low_income', 'indigenous', 'entrepreneurs'] as const;
export type Audience = (typeof AUDIENCES)[number];
export const ACCESS_METHODS = ['in_person', 'phone', 'text', 'chat', 'online', 'email', 'video'] as const;
export type AccessMethod = (typeof ACCESS_METHODS)[number];
export type CoverageLevel = 'address' | 'neighborhood' | 'city' | 'region' | 'country' | 'multi_country' | 'worldwide' | 'unknown';
export const COVERAGE_LEVELS: CoverageLevel[] = ['address', 'neighborhood', 'city', 'region', 'country', 'multi_country', 'worldwide', 'unknown'];
export type Appointment = 'walk_in' | 'appointment' | 'referral' | 'registration' | 'mixed' | 'not_needed' | 'unknown';
export const APPOINTMENTS: Appointment[] = ['walk_in', 'appointment', 'referral', 'registration', 'mixed', 'not_needed', 'unknown'];
export type Accessibility = 'accessible' | 'partly_accessible' | 'not_accessible' | 'unknown';
export const ACCESSIBILITY: Accessibility[] = ['accessible', 'partly_accessible', 'not_accessible', 'unknown'];

export const EDUCATION_LEVELS: EducationLevel[] = ['primary', 'middle', 'secondary', 'recent_graduate', 'undergraduate', 'graduate', 'adult'];

/** Mirrors the public.subjects table (migration 003). */
export const SUBJECTS = [
  'psychology', 'neuroscience', 'mental_health', 'biology', 'medicine', 'public_health', 'chemistry', 'physics',
  'mathematics', 'engineering', 'computer_science', 'artificial_intelligence', 'technology', 'business', 'finance',
  'economics', 'law', 'political_science', 'international_relations', 'social_science', 'sociology', 'education',
  'environmental_science', 'sustainability', 'architecture', 'arts', 'design', 'writing_journalism', 'humanities',
  'history', 'languages', 'entrepreneurship', 'astronomy_space', 'general',
] as const;
export type Subject = (typeof SUBJECTS)[number];

export type EligibilityScope = 'worldwide' | 'specific_countries' | 'national' | 'local' | 'unknown';
export type YesNoUnknown = 'yes' | 'no' | 'unknown';
export type Compensation = 'paid' | 'stipend' | 'unpaid' | 'not_applicable' | 'unknown';
export type TimeCommitment = 'full_time' | 'part_time' | 'flexible' | 'unknown';

export interface Resource {
  id: string;
  title: string;
  description: string;
  category: Category;
  organization_id: string | null;
  country_code: string | null;
  region: string | null;
  city: string | null;
  postal_code: string | null;
  address_public: string | null;
  lat: number | null;
  lng: number | null;
  location_precision: LocationPrecision;
  mode: Mode;
  eligibility: string | null;
  min_age: number | null;
  max_age: number | null;
  education_levels: EducationLevel[];
  cost_type: CostType;
  cost_amount: number | null;
  cost_currency: string | null;
  deadline: string | null;
  availability: Availability;
  website_url: string | null;
  source_url: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  details: string | null;
  language: string;
  source_type: SourceType;
  verification_status: VerificationStatus;
  last_checked_at: string | null;
  is_expired: boolean;
  review_count: number;
  recommendation_count: number;
  report_count: number;
  hidden: boolean;
  submitted_by: string | null;
  created_at: string;
  updated_at: string;
  // migration 003
  subcategory: string | null;
  subjects: string[];
  grade_min: number | null;
  grade_max: number | null;
  education_text: string | null;
  eligibility_scope: EligibilityScope;
  eligible_countries: string[];
  residency_requirements: string | null;
  academic_requirements: string | null;
  experience_requirements: string | null;
  international_applicants: YesNoUnknown;
  travel_required: YesNoUnknown;
  compensation: Compensation;
  compensation_amount: number | null;
  compensation_currency: string | null;
  compensation_period: 'hour' | 'week' | 'month' | 'year' | 'total' | null;
  funding_available: YesNoUnknown;
  application_fee: 'none' | 'required' | 'unknown';
  application_fee_amount: number | null;
  application_fee_currency: string | null;
  application_opens: string | null;
  program_start: string | null;
  program_end: string | null;
  duration_text: string | null;
  time_commitment: TimeCommitment;
  hours_per_week: number | null;
  application_url: string | null;
  additional_sources: string[];
  verification_note: string | null;
  research_key: string | null;
  // migration 004 (optional so the site keeps working before the migration is applied)
  listing_type?: ListingType;
  recurrence?: Recurrence;
  audiences?: Audience[];
  access_methods?: AccessMethod[];
  coverage_level?: CoverageLevel;
  service_area?: string | null;
  hours_text?: string | null;
  open_24_7?: boolean | null;
  appointment?: Appointment;
  access_requirements?: string | null;
  accessibility?: Accessibility;
  accessibility_text?: string | null;
  languages_served?: string[];
  event_date?: string | null;
  event_end?: string | null;
  location_confidential?: boolean;
  // migration 005 — documents, funding, facilities, provenance
  documents_status?: DocumentsStatus | null;
  required_documents?: RequiredDocument[] | null;
  document_rules?: string | null;
  application_steps?: string[] | null;
  waiting_list?: string | null;
  appeal_info?: string | null;
  renewal_info?: string | null;
  applicant_type?: 'individual' | 'organization' | 'both' | 'unknown' | null;
  award_text?: string | null;
  award_min?: number | null;
  award_max?: number | null;
  award_currency?: string | null;
  funding_covers?: string[] | null;
  need_based?: boolean | null;
  merit_based?: boolean | null;
  selection_criteria?: string | null;
  next_cycle?: string | null;
  parent_id?: string | null;
  location_note?: string | null;
  facility_features?: string[] | null;
  public_access?: string | null;
  seasonal_note?: string | null;
  map_layer?: 'main' | 'optional' | null;
  source_key?: string | null;
  source_record_id?: string | null;
  source_license?: string | null;
  source_attribution?: string | null;
  next_review_at?: string | null;
}
export type DocumentsStatus = 'specified' | 'not_specified' | 'none_required' | 'not_applicable' | 'unknown';
export interface RequiredDocument {
  name: string;
  stage?: 'application' | 'after_selection' | 'optional' | 'at_visit';
  note?: string | null;
  source_url?: string | null;
}

export interface Organization {
  id: string;
  name: string;
  description: string | null;
  services: string[];
  get_involved: string | null;
  website_url: string | null;
  source_url: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  address_public: string | null;
  city: string | null;
  region: string | null;
  postal_code: string | null;
  country_code: string | null;
  lat: number | null;
  lng: number | null;
  location_precision: LocationPrecision;
  language: string;
  source_type: SourceType;
  verification_status: VerificationStatus;
  last_checked_at: string | null;
  hidden: boolean;
  submitted_by: string | null;
  created_at: string;
  updated_at: string;
}

export type NeedType = 'missing_resource' | 'unmet_need' | 'initiative' | 'neighborhood_idea';
export const NEED_TYPES: NeedType[] = ['missing_resource', 'unmet_need', 'initiative', 'neighborhood_idea'];

export interface CommunityNeed {
  id: string;
  need_type: NeedType;
  title: string;
  description: string;
  category: Category | null;
  country_code: string;
  region: string | null;
  city: string;
  lat: number | null;
  lng: number | null;
  language: string;
  support_count: number;
  response_count: number;
  hidden: boolean;
  user_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Review {
  id: string;
  resource_id: string;
  user_id: string;
  experience: 'applied' | 'participated' | 'visited' | 'other';
  body: string;
  hidden: boolean;
  created_at: string;
  updated_at: string;
  profiles?: { display_name: string } | null;
}

export interface NeedResponse {
  id: string;
  need_id: string;
  user_id: string;
  body: string;
  link_url: string | null;
  hidden: boolean;
  created_at: string;
  profiles?: { display_name: string } | null;
}

export interface Evidence {
  id: string;
  resource_id: string;
  status_set: VerificationStatus | 'expired';
  evidence_url: string | null;
  note: string | null;
  created_at: string;
  source_kind?: 'official_site' | 'government_directory' | 'official_dataset' | 'official_document' | 'secondary' | null;
  checked_fields?: string[];
  checked_at?: string | null;
  checklist?: Record<string, string> | null; // migration 005: evidence level per check (research/VERIFICATION.md)
  counts_toward_goal?: boolean;
}

export interface UpdateRun {
  id: string;
  started_at: string;
  finished_at: string | null;
  status: 'running' | 'success' | 'partial' | 'failed';
  summary: Record<string, unknown>;
}

export type ReportTarget = 'resource' | 'organization' | 'review' | 'need' | 'need_response';
export type ReportReason = 'spam' | 'misleading' | 'outdated' | 'personal_info' | 'inappropriate' | 'other';
export const REPORT_REASONS: ReportReason[] = ['misleading', 'outdated', 'spam', 'personal_info', 'inappropriate', 'other'];
