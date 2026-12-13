// Server-paged results for Discover and Remote (behind VITE_PAGED_FINDER=1 until the store stops loading every listing).
// Uses planServerQuery: exact plans fetch 24 rows a page with a true total; plans with browser-only filters fetch the
// superset page by page and keep only rows the browser filter accepts, until enough matches are found.
// Equivalence with the browser filter is tested in tests/paging/equivalence.ts.
import { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import { applyFilters, sortResults, type FilterState, type MatchContext } from './filters';
import { applyPlan, planServerQuery, serverOrder } from './serverQuery';
import { CATEGORIES, type Resource } from './types';
import { todayIso } from './format';

const PAGE = 24;
const SCAN = 200; // superset rows read per request when browser-only filters are active

export interface PagedResults { items: Resource[]; total: number | null; atLeast: boolean; loading: boolean; error: boolean; more: () => void; hasMore: boolean }

export function usePagedResults(f: FilterState, ctx: MatchContext, opts: { remotePage?: boolean; v4: boolean; enabled: boolean }): PagedResults {
  const key = JSON.stringify([f, opts.remotePage, opts.v4]);
  const [state, setState] = useState<{ key: string; items: Resource[]; total: number | null; atLeast: boolean; offset: number; done: boolean; loading: boolean; error: boolean }>(
    { key: '', items: [], total: null, atLeast: false, offset: 0, done: false, loading: false, error: false });
  const want = useRef(PAGE);

  async function load(fresh: boolean) {
    if (!supabase || !opts.enabled) return;
    const plan = planServerQuery(f, { v4: opts.v4 }, { remotePage: opts.remotePage });
    // Relevance needs every match scored in the browser; only the recency and deadline sorts are server-ordered.
    const serverSorted = f.sort !== 'relevance' && !f.q.trim();
    const base = fresh ? { items: [] as Resource[], offset: 0 } : { items: state.items, offset: state.offset };
    setState((s) => ({ ...s, key, loading: true, error: false, ...(fresh ? { items: [], offset: 0, done: false, total: null } : {}) }));
    try {
      let { items, offset } = base;
      let total: number | null = null, done = false;
      const step = plan.exact && serverSorted ? PAGE : SCAN;
      while (items.length < want.current && !done) {
        let q = applyPlan(supabase.from('resources').select('*', { count: offset === 0 ? 'exact' : undefined }), plan);
        for (const o of serverOrder(f.sort)) q = q.order(o.column, { ascending: o.ascending, nullsFirst: o.nullsFirst });
        const { data, error, count } = await q.range(offset, offset + step - 1);
        if (error) throw error;
        if (offset === 0) total = count;
        const rows = (data ?? []) as Resource[];
        offset += rows.length;
        done = rows.length < step;
        const kept = plan.exact ? rows : applyFilters(rows, f, ctx).map((x) => x.r);
        items = [...items, ...kept];
        if (!serverSorted) { if (done) break; continue; } // relevance: read everything, then sort once
      }
      if (!serverSorted) items = sortResults(applyFilters(items, f, ctx), f.sort, todayIso(), Boolean(f.q.trim()), CATEGORIES);
      setState({ key, items, total: plan.exact ? (total ?? state.total) : null, atLeast: !plan.exact && !done, offset, done, loading: false, error: false });
    } catch {
      setState((s) => ({ ...s, loading: false, error: true }));
    }
  }

  useEffect(() => { want.current = PAGE; void load(true); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [key, opts.enabled]);

  return {
    items: state.key === key ? state.items.slice(0, want.current) : [],
    total: state.total ?? (state.done ? state.items.length : null),
    atLeast: state.atLeast,
    loading: state.loading,
    error: state.error,
    hasMore: state.items.length > want.current || !state.done,
    more: () => { want.current += PAGE; if (state.items.length >= want.current) setState((s) => ({ ...s })); else void load(false); },
  };
}
