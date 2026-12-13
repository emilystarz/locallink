import { kindOf, type Organization, type Resource } from './types';
import { normalizeText } from './format';
import {
  applicationStatus, fitsAgeRange, fitsGrade, hasPublishedAge, moneyTags, openToCountry,
  type ApplicationStatus, type MoneyTag,
} from './opportunity';

/** Every filter lives in the URL so searches can be shared and bookmarked. */
export interface FilterState {
  q: string;
  kinds: string[];
  types: string[];
  subjects: string[];
  ageFrom: number | null;
  ageTo: number | null;
  ageInfo: '' | 'published' | 'none';
  edu: string[];
  grade: number | null;
  country: string;
  region: string;
  city: string;
  openTo: string; // country code the visitor lives in
  worldwide: boolean;
  formats: string[];
  money: string[];
  status: string[];
  time: string[];
  maxHours: number | null;
  source: string;
  verification: string;
  audiences: string[];
  access: string[];
  recurrence: string[];
  appointment: string[];
  accessible: boolean;
  open247: boolean;
  layers: boolean; // show the optional map layer (drinking fountains, other public toilets); hidden by default
  sort: 'relevance' | 'recent' | 'deadline';
}

const LIST_KEYS = ['kinds', 'types', 'subjects', 'edu', 'formats', 'money', 'status', 'time', 'audiences', 'access', 'recurrence', 'appointment'] as const;

export function readFilters(p: URLSearchParams): FilterState {
  const list = (k: string) => (p.get(k) ? p.get(k)!.split(',').filter(Boolean) : []);
  const num = (k: string) => {
    const v = p.get(k);
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  return {
    q: p.get('q') ?? '',
    kinds: list('kinds'),
    types: list('types'),
    subjects: list('subjects'),
    ageFrom: num('ageFrom'),
    ageTo: num('ageTo'),
    ageInfo: (p.get('ageInfo') as FilterState['ageInfo']) ?? '',
    edu: list('edu'),
    grade: num('grade'),
    country: p.get('country') ?? '',
    region: p.get('region') ?? '',
    city: p.get('city') ?? '',
    openTo: p.get('openTo') ?? '',
    worldwide: p.get('worldwide') === '1',
    formats: list('formats'),
    money: list('money'),
    status: list('status'),
    time: list('time'),
    maxHours: num('maxHours'),
    source: p.get('source') ?? '',
    verification: p.get('verification') ?? '',
    audiences: list('audiences'),
    access: list('access'),
    recurrence: list('recurrence'),
    appointment: list('appointment'),
    accessible: p.get('accessible') === '1',
    open247: p.get('open247') === '1',
    layers: p.get('layers') === '1',
    sort: (p.get('sort') as FilterState['sort']) || 'relevance',
  };
}

export function writeFilter(p: URLSearchParams, key: keyof FilterState, value: unknown): URLSearchParams {
  const next = new URLSearchParams(p);
  let v: string;
  if (Array.isArray(value)) v = value.join(',');
  else if (typeof value === 'boolean') v = value ? '1' : '';
  else v = value == null ? '' : String(value);
  if (v) next.set(key, v);
  else next.delete(key);
  return next;
}

export function activeFilterCount(f: FilterState): number {
  let n = 0;
  for (const k of LIST_KEYS) n += f[k].length ? 1 : 0;
  for (const v of [f.ageFrom, f.ageTo, f.grade, f.maxHours]) n += v != null ? 1 : 0;
  for (const v of [f.ageInfo, f.country, f.region, f.city, f.openTo, f.source, f.verification]) n += v ? 1 : 0;
  return n + (f.worldwide ? 1 : 0) + (f.accessible ? 1 : 0) + (f.open247 ? 1 : 0);
}

export interface MatchContext {
  orgName: Map<string, string>;
  categoryLabel: (c: string) => string;
}

/** Applies every filter; returns matches with a relevance score. */
export function applyFilters(list: Resource[], f: FilterState, ctx: MatchContext): { r: Resource; score: number }[] {
  const terms = normalizeText(f.q).split(/\s+/).filter(Boolean);
  const region = normalizeText(f.region.trim());
  const city = normalizeText(f.city.trim());
  const out: { r: Resource; score: number }[] = [];
  for (const r of list) {
    if (!f.layers && r.map_layer === 'optional') continue;
    if (f.kinds.length && !f.kinds.includes(r.listing_type ?? kindOf(r.category))) continue;
    if (f.types.length && !f.types.includes(r.category)) continue;
    if (f.audiences.length && !f.audiences.some((a) => (r.audiences ?? []).includes(a as never) || (a !== 'all_ages' && (r.audiences ?? []).includes('all_ages')))) continue;
    if (f.access.length && !f.access.some((a) => (r.access_methods ?? []).includes(a as never))) continue;
    if (f.recurrence.length && !f.recurrence.includes(r.recurrence ?? 'unknown')) continue;
    if (f.appointment.length && !f.appointment.includes(r.appointment ?? 'unknown')) continue;
    if (f.accessible && r.accessibility !== 'accessible') continue;
    if (f.open247 && !r.open_24_7) continue;
    if (f.subjects.length && !f.subjects.some((s) => r.subjects.includes(s))) continue;
    if (f.ageInfo === 'published' && !hasPublishedAge(r)) continue;
    if (f.ageInfo === 'none' && hasPublishedAge(r)) continue;
    if (!fitsAgeRange(r, f.ageFrom, f.ageTo)) continue;
    if (f.edu.length && !(r.education_levels.length === 0 ? false : f.edu.some((e) => r.education_levels.includes(e as never)))) continue;
    if (f.grade != null && !fitsGrade(r, f.grade)) continue;
    if (f.country && r.country_code !== f.country) continue;
    if (region && !normalizeText(r.region ?? '').includes(region)) continue;
    if (city && !normalizeText([r.city, r.address_public, r.postal_code].filter(Boolean).join(' ')).includes(city)) continue;
    if (f.openTo && openToCountry(r, f.openTo) === 'no') continue;
    if (f.worldwide && r.eligibility_scope !== 'worldwide') continue;
    if (f.formats.length && !f.formats.includes(r.mode)) continue;
    if (f.money.length) {
      const tags = moneyTags(r);
      if (!f.money.some((m) => tags.includes(m as MoneyTag))) continue;
    }
    const st = applicationStatus(r);
    if (f.status.length && !f.status.includes(st)) continue;
    if (f.time.length && !f.time.includes(r.time_commitment)) continue;
    if (f.maxHours != null && r.hours_per_week != null && r.hours_per_week > f.maxHours) continue;
    if (f.source && r.source_type !== f.source) continue;
    if (f.verification && r.verification_status !== f.verification) continue;

    let score = 0;
    if (terms.length) {
      const title = normalizeText(r.title);
      const hay = normalizeText([
        r.description, r.eligibility, r.details, r.city, r.region, r.subcategory, ctx.orgName.get(r.organization_id ?? '') ?? '',
        r.service_area, r.address_public, r.hours_text, r.access_requirements,
        ctx.categoryLabel(r.category), r.subjects.join(' '),
      ].join(' '));
      let all = true;
      for (const term of terms) {
        if (title.includes(term)) score += 3;
        else if (hay.includes(term)) score += 1;
        else all = false;
      }
      if (!all) continue;
    }
    if (r.verification_status === 'verified') score += 0.5;
    if (r.verification_status === 'needs_review') score -= 0.5;
    if (st === 'closed') score -= 2;
    out.push({ r, score });
  }
  return out;
}

export function sortResults(items: { r: Resource; score: number }[], sort: FilterState['sort'], today: string, hasQuery: boolean, categories: readonly string[]): Resource[] {
  const arr = [...items];
  if (sort === 'recent') arr.sort((a, b) => b.r.created_at.localeCompare(a.r.created_at));
  else if (sort === 'deadline')
    arr.sort((a, b) => {
      const da = a.r.deadline && a.r.deadline >= today ? a.r.deadline : '9999';
      const db = b.r.deadline && b.r.deadline >= today ? b.r.deadline : '9999';
      return da.localeCompare(db) || b.score - a.score;
    });
  else arr.sort((a, b) => b.score - a.score || b.r.recommendation_count - a.r.recommendation_count || a.r.title.localeCompare(b.r.title));
  const list = arr.map((x) => x.r);
  if (sort !== 'relevance' || hasQuery) return list;
  // No search term: mix opportunity types so the first page shows variety; closed listings last.
  const open = list.filter((r) => applicationStatus(r) !== 'closed');
  const closed = list.filter((r) => applicationStatus(r) === 'closed');
  const buckets = new Map<string, Resource[]>();
  for (const r of open) buckets.set(r.category, [...(buckets.get(r.category) ?? []), r]);
  const queues = categories.map((c) => buckets.get(c) ?? []).filter((q) => q.length);
  const mixed: Resource[] = [];
  while (queues.some((q) => q.length)) for (const q of queues) if (q.length) mixed.push(q.shift()!);
  return [...mixed, ...closed];
}

/** Counts per option, from the listings that are actually in the database. Filters never offer options with no listings. */
export function optionCounts(list: Resource[]) {
  const inc = (m: Map<string, number>, k: string | null | undefined) => {
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  };
  const kinds = new Map<string, number>();
  const audiences = new Map<string, number>();
  const access = new Map<string, number>();
  const recurrence = new Map<string, number>();
  const appointment = new Map<string, number>();
  let accessible = 0;
  let open247 = 0;
  let optional = 0;
  const types = new Map<string, number>();
  const subjects = new Map<string, number>();
  const countries = new Map<string, number>();
  const edu = new Map<string, number>();
  const formats = new Map<string, number>();
  const money = new Map<string, number>();
  const status = new Map<string, number>();
  const time = new Map<string, number>();
  for (const r of list) {
    inc(kinds, r.listing_type ?? kindOf(r.category));
    (r.audiences ?? []).forEach((a) => inc(audiences, a));
    (r.access_methods ?? []).forEach((a) => inc(access, a));
    if (r.recurrence && r.recurrence !== 'unknown') inc(recurrence, r.recurrence);
    if (r.appointment && r.appointment !== 'unknown') inc(appointment, r.appointment);
    if (r.accessibility === 'accessible') accessible++;
    if (r.open_24_7) open247++;
    if (r.map_layer === 'optional') optional++;
    inc(types, r.category);
    r.subjects.forEach((s) => inc(subjects, s));
    inc(countries, r.country_code);
    r.education_levels.forEach((e) => inc(edu, e));
    inc(formats, r.mode);
    moneyTags(r).forEach((m) => inc(money, m));
    if ((r.listing_type ?? kindOf(r.category)) === 'opportunity') {
      inc(status, applicationStatus(r) as ApplicationStatus);
      if (r.time_commitment !== 'unknown') inc(time, r.time_commitment);
    }
  }
  return { kinds, types, subjects, countries, edu, formats, money, status, time, audiences, access, recurrence, appointment, accessible, open247, optional };
}

export type { Organization };
