import type { Resource } from './types';
import { todayIso } from './format';

export type ApplicationStatus = 'open' | 'closing_soon' | 'rolling' | 'upcoming' | 'closed' | 'unknown';
export const APPLICATION_STATUSES: ApplicationStatus[] = ['open', 'closing_soon', 'rolling', 'upcoming', 'closed', 'unknown'];

const CLOSING_SOON_DAYS = 21;

function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b + 'T00:00:00Z').getTime() - new Date(a + 'T00:00:00Z').getTime()) / 86400000);
}

/** Works out where applications stand from the dates and availability we actually have. Never guesses. */
export function applicationStatus(r: Resource, today = todayIso()): ApplicationStatus {
  if (r.is_expired || r.availability === 'closed' || r.availability === 'permanently_closed' || r.availability === 'temporarily_closed') return 'closed';
  if (eventPassed(r, today)) return 'closed';
  if (r.application_opens && r.application_opens > today) return 'upcoming';
  if (r.deadline) {
    if (r.deadline < today) return r.availability === 'rolling' ? 'rolling' : 'closed';
    return daysBetween(today, r.deadline) <= CLOSING_SOON_DAYS ? 'closing_soon' : 'open';
  }
  if (r.availability === 'rolling') return 'rolling';
  if (r.availability === 'open' || r.availability === 'ongoing') return 'open';
  return 'unknown';
}

/** One-time events disappear from active results once their (last) date has passed. */
export function eventPassed(r: Pick<Resource, 'event_date' | 'event_end'>, today = todayIso()): boolean {
  const last = r.event_end ?? r.event_date;
  return Boolean(last && last < today);
}

/** "Expired" is shown when the application period has clearly ended. */
export function isExpired(r: Resource): boolean {
  return applicationStatus(r) === 'closed';
}

/** Should this listing appear on the physical map? Remote listings get their own page. */
export function isMappable(r: Resource): boolean {
  return r.mode !== 'remote' && r.lat != null && r.lng != null;
}

/** Can someone living in `country` take part, based on the stored eligibility? */
export function openToCountry(r: Resource, country: string): 'yes' | 'no' | 'unknown' {
  switch (r.eligibility_scope) {
    case 'worldwide':
      return 'yes';
    case 'specific_countries':
      return r.eligible_countries.includes(country) ? 'yes' : 'no';
    case 'national':
    case 'local':
      return r.country_code === country || r.eligible_countries.includes(country) ? 'yes' : 'no';
    default:
      if (r.eligible_countries.length) return r.eligible_countries.includes(country) ? 'yes' : 'no';
      if (r.international_applicants === 'yes') return 'yes';
      if (r.international_applicants === 'no') return r.country_code === country ? 'yes' : 'no';
      return 'unknown';
  }
}

export type MoneyTag = 'paid' | 'stipend' | 'unpaid' | 'free' | 'fee' | 'funding' | 'unknown';
export const MONEY_TAGS: MoneyTag[] = ['paid', 'stipend', 'free', 'fee', 'funding', 'unpaid', 'unknown'];

export function moneyTags(r: Resource): MoneyTag[] {
  const tags: MoneyTag[] = [];
  if (r.compensation === 'paid') tags.push('paid');
  if (r.compensation === 'stipend') tags.push('stipend');
  if (r.compensation === 'unpaid') tags.push('unpaid');
  const fee = r.cost_type === 'paid' || r.application_fee === 'required';
  if (fee) tags.push('fee');
  if (r.cost_type === 'free' && r.application_fee !== 'required') tags.push('free');
  if (r.funding_available === 'yes') tags.push('funding');
  if (!tags.length) tags.push('unknown');
  return tags;
}

export type AgeInfo = 'published' | 'none';
export function hasPublishedAge(r: Resource): boolean {
  return r.min_age != null || r.max_age != null;
}

/** US-style grade equivalents used for the grade filter (13 = recent secondary graduate). */
export const GRADE_OPTIONS = [6, 7, 8, 9, 10, 11, 12, 13];

export function fitsGrade(r: Resource, grade: number): boolean {
  if (r.grade_min != null || r.grade_max != null) {
    return (r.grade_min ?? 1) <= grade && grade <= (r.grade_max ?? 13);
  }
  const level = grade <= 8 ? 'middle' : grade <= 12 ? 'secondary' : 'recent_graduate';
  return r.education_levels.includes(level);
}

export function fitsAgeRange(r: Resource, from: number | null, to: number | null): boolean {
  if (from == null && to == null) return true;
  if (!hasPublishedAge(r)) return true; // no published restriction: may still be open; the "Age info" filter can exclude these
  const lo = r.min_age ?? 0;
  const hi = r.max_age ?? 120;
  return lo <= (to ?? 120) && hi >= (from ?? 0);
}
