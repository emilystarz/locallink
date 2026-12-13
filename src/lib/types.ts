export type SourceType = 'ai_found' | 'people_sent';
export type VerificationStatus = 'verified' | 'people_sent' | 'unverified' | 'needs_review';
export type Mode = 'in_person' | 'remote' | 'hybrid';
export type CostType = 'free' | 'paid' | 'varies' | 'unknown';
export type Availability = 'open' | 'rolling' | 'ongoing' | 'closed' | 'unknown';
export type EducationLevel = 'primary' | 'middle' | 'secondary' | 'recent_graduate' | 'undergraduate' | 'graduate' | 'adult';
export type LocationPrecision = 'exact' | 'approximate' | 'city' | 'country';

export const CATEGORIES = [
  'internship', 'research', 'summer_program', 'competition', 'olympiad', 'scholarship', 'volunteering',
  'mentorship', 'fellowship', 'apprenticeship', 'youth_council', 'leadership', 'entrepreneurship',
  'career_development', 'workshop', 'conference', 'education_program', 'tutoring', 'exchange',
  'community_project', 'grant_award', 'community_resource', 'support_service', 'event',
] as const;
export type Category = (typeof CATEGORIES)[number];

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
  status_set: VerificationStatus;
  evidence_url: string | null;
  note: string | null;
  created_at: string;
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
