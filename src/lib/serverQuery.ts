// Server-side filtering for Discover and Remote (see research/PAGINATION-PLAN.md).
//
// The browser filter (applyFilters in filters.ts) stays the single definition of what a filter means. This module
// turns the filters that map one-to-one onto database columns into PostgREST conditions, so the database returns a
// SUPERSET of the matches: every row the browser filter would keep, and possibly a few more. The browser filter is then
// applied to what comes back. Because of that, results are identical to today's, whatever the server can or cannot do.
//
// When every active filter is "exact" (the server condition keeps exactly the rows the browser filter keeps), the
// database count is the true result count and pages can be fetched 24 at a time. When a filter can only be done in the
// browser (keyword search, money tags, application status, age, "open to my country", region and city text), the
// caller pages through the superset until it has enough matches, and the count is shown as "at least N".
import { CATEGORIES, PLACE_CATEGORIES, kindOf } from './types';
import type { FilterState } from './filters';

export interface Condition { kind: 'eq' | 'in' | 'nin' | 'ov' | 'is' | 'or'; column: string; value: string | string[] | boolean | null }

export interface ServerPlan {
  conditions: Condition[];
  /** True when the server conditions reproduce the browser filter exactly, so the server count is the result count. */
  exact: boolean;
  /** Filters that only the browser can apply (for diagnostics and tests). */
  clientOnly: string[];
}

export interface SchemaCaps {
  /** Columns from migrations 004/005 exist (listing_type, audiences, access_methods, recurrence, appointment, accessibility, open_24_7, map_layer). */
  v4: boolean;
}

const pgList = (xs: string[]) => xs.map((x) => `"${x.replace(/"/g, '')}"`).join(',');

export function planServerQuery(f: FilterState, caps: SchemaCaps, opts: { remotePage?: boolean } = {}): ServerPlan {
  const c: Condition[] = [];
  const clientOnly: string[] = [];
  c.push({ kind: 'eq', column: 'hidden', value: false });
  // Places are loaded by the map, never by Discover or Remote (same rule as the store).
  c.push({ kind: 'nin', column: 'category', value: [...PLACE_CATEGORIES] });
  if (opts.remotePage) c.push({ kind: 'eq', column: 'mode', value: 'remote' });

  if (caps.v4 && !f.layers) c.push({ kind: 'or', column: 'map_layer', value: 'map_layer.is.null,map_layer.neq.optional' });
  if (f.kinds.length) {
    if (caps.v4) c.push({ kind: 'in', column: 'listing_type', value: f.kinds });
    else c.push({ kind: 'in', column: 'category', value: CATEGORIES.filter((x) => f.kinds.includes(kindOf(x))) });
  }
  if (f.types.length) c.push({ kind: 'in', column: 'category', value: f.types });
  if (f.formats.length) c.push({ kind: 'in', column: 'mode', value: f.formats });
  if (f.subjects.length) c.push({ kind: 'ov', column: 'subjects', value: f.subjects });
  // Browser rule: an empty education list never matches an education filter, so overlap is exact.
  if (f.edu.length) c.push({ kind: 'ov', column: 'education_levels', value: f.edu });
  if (f.country) c.push({ kind: 'eq', column: 'country_code', value: f.country });
  if (f.worldwide) c.push({ kind: 'eq', column: 'eligibility_scope', value: 'worldwide' });
  if (f.source) c.push({ kind: 'eq', column: 'source_type', value: f.source });
  if (f.verification) c.push({ kind: 'eq', column: 'verification_status', value: f.verification });
  if (f.time.length) c.push({ kind: 'in', column: 'time_commitment', value: f.time });

  if (caps.v4) {
    // "all_ages" listings match any specific audience in the browser filter.
    if (f.audiences.length) c.push({ kind: 'ov', column: 'audiences', value: [...new Set([...f.audiences, 'all_ages'])] });
    if (f.access.length) c.push({ kind: 'ov', column: 'access_methods', value: f.access });
    // A missing value counts as 'unknown' in the browser.
    if (f.recurrence.length) c.push({ kind: 'or', column: 'recurrence', value: `recurrence.in.(${pgList(f.recurrence)})${f.recurrence.includes('unknown') ? ',recurrence.is.null' : ''}` });
    if (f.appointment.length) c.push({ kind: 'or', column: 'appointment', value: `appointment.in.(${pgList(f.appointment)})${f.appointment.includes('unknown') ? ',appointment.is.null' : ''}` });
    if (f.accessible) c.push({ kind: 'eq', column: 'accessibility', value: 'accessible' });
    if (f.open247) c.push({ kind: 'is', column: 'open_24_7', value: true });
  } else {
    // Old schema: these columns don't exist; the browser filter (which treats them as empty) decides.
    for (const [k, on] of [['audiences', f.audiences.length], ['access', f.access.length], ['recurrence', f.recurrence.length], ['appointment', f.appointment.length], ['accessible', f.accessible], ['open247', f.open247]] as const) if (on) clientOnly.push(k);
  }

  if (f.q.trim()) clientOnly.push('q');
  if (f.money.length) clientOnly.push('money');
  if (f.status.length) clientOnly.push('status');
  if (f.ageFrom != null || f.ageTo != null || f.ageInfo) clientOnly.push('age');
  if (f.grade != null) clientOnly.push('grade');
  if (f.openTo) clientOnly.push('openTo');
  if (f.region.trim()) clientOnly.push('region');
  if (f.city.trim()) clientOnly.push('city');
  if (f.maxHours != null) clientOnly.push('maxHours');
  // Sorting by relevance also reorders by status and verification, which only the browser knows; the deadline and
  // recency sorts are reproduced on the server.
  return { conditions: c, exact: clientOnly.length === 0, clientOnly };
}

/** Applies a plan to a supabase-js / postgrest-js filter builder. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyPlan<Q extends { eq: any; in: any; not: any; overlaps: any; is: any; or: any }>(q: Q, plan: ServerPlan): Q {
  let b = q;
  for (const x of plan.conditions) {
    if (x.kind === 'eq') b = b.eq(x.column, x.value);
    else if (x.kind === 'in') b = b.in(x.column, x.value as string[]);
    else if (x.kind === 'nin') b = b.not(x.column, 'in', `(${(x.value as string[]).join(',')})`);
    else if (x.kind === 'ov') b = b.overlaps(x.column, x.value as string[]);
    else if (x.kind === 'is') b = b.is(x.column, x.value);
    else b = b.or(x.value as string);
  }
  return b;
}

/** Server ordering for the non-relevance sorts; always ends with id so pages never repeat or skip rows. */
export function serverOrder(sort: FilterState['sort']): { column: string; ascending: boolean; nullsFirst?: boolean }[] {
  if (sort === 'deadline') return [{ column: 'deadline', ascending: true, nullsFirst: false }, { column: 'id', ascending: true }];
  return [{ column: 'created_at', ascending: false }, { column: 'id', ascending: true }];
}
