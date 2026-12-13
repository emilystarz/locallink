import { useMemo, useState, type ReactNode } from 'react';
import FilterPanel from './FilterPanel';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SlidersHorizontal } from 'lucide-react';
import ResourceCard from './ResourceCard';
import { useStore } from '../lib/store';
import { CATEGORIES, type Resource } from '../lib/types';
import { todayIso } from '../lib/format';
import { activeFilterCount, applyFilters, readFilters, sortResults, writeFilter, type FilterState } from '../lib/filters';
import { usePagedResults } from '../lib/usePagedResults';

/** Server-side paging (research/PAGINATION-PLAN.md). Off until the store stops loading every listing and migration 007 is live. */
const PAGED = import.meta.env.VITE_PAGED_FINDER === '1';

interface Props {
  list: Resource[];
  title: string;
  intro?: ReactNode;
  remotePage?: boolean;
}

export default function OpportunityFinder({ list, title, intro, remotePage }: Props) {
  const { t } = useTranslation();
  const { organizations } = useStore();
  const [params, setParams] = useSearchParams();
  const [limit, setLimit] = useState(30);
  const [showFilters, setShowFilters] = useState(false);
  const f = readFilters(params);
  const set = (key: keyof FilterState, value: unknown) => {
    setParams(writeFilter(params, key, value), { replace: true });
    setLimit(30);
  };

  const orgName = useMemo(() => new Map(organizations.map((o) => [o.id, o.name])), [organizations]);

  const ctx = useMemo(() => ({ orgName, categoryLabel: (c: string) => t(`category.${c}`) }), [orgName, t]);
  const local = useMemo(() => {
    if (PAGED) return [];
    const matched = applyFilters(list, f, ctx);
    return sortResults(matched, f.sort, todayIso(), Boolean(f.q.trim()), CATEGORIES);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, params.toString(), ctx]);
  const v4 = list.some((r) => r.listing_type != null);
  const paged = usePagedResults(f, ctx, { remotePage, v4, enabled: PAGED });
  const results = PAGED ? paged.items : local;
  const resultCount = PAGED ? (paged.total ?? paged.items.length) : local.length;

  const active = activeFilterCount(f) - (remotePage && f.formats.length ? 1 : 0);

  return (
    <div className="page discover">
      <header className="page__head">
        <h1>{title}</h1>
        {intro}
        <div className="search-row">
          <input type="search" value={f.q} onChange={(e) => set('q', e.target.value)} placeholder={t('filters.keywordPlaceholder')} aria-label={t('filters.keyword')} />
          <button type="button" className="btn btn--secondary filters-toggle" aria-expanded={showFilters} onClick={() => setShowFilters((v) => !v)}>
            <SlidersHorizontal size={16} /> {t('filters.showFilters')}{active ? ` (${active})` : ''}
          </button>
        </div>
      </header>

      <div className="discover__layout">
        <FilterPanel className={`filters${showFilters ? ' filters--open' : ''}`} list={list} f={f} set={set} variant={remotePage ? 'remote' : 'all'}
          reset={() => { setParams(new URLSearchParams(), { replace: true }); setLimit(30); }} />

        <section className="discover__results" aria-live="polite">
          <div className="results-bar">
            <strong>{t('filters.count', { count: resultCount })}{PAGED && paged.atLeast ? '+' : ''}</strong>
            <label className="inline-select">{t('filters.sort')}
              <select value={f.sort} onChange={(e) => set('sort', e.target.value)}>
                <option value="relevance">{t('filters.relevance')}</option>
                <option value="recent">{t('filters.recent')}</option>
                <option value="deadline">{t('filters.deadlineSoon')}</option>
              </select>
            </label>
          </div>
          {results.length === 0 && !(PAGED && paged.loading) && <p className="muted">{t('filters.none')}</p>}
          <div className="card-grid">
            {(PAGED ? results : results.slice(0, limit)).map((r) => <ResourceCard key={r.id} resource={r} href={`#/resource/${r.id}`} />)}
          </div>
          {(PAGED ? paged.hasMore : results.length > limit) && (
            <div className="center"><button type="button" className="btn btn--secondary" disabled={PAGED && paged.loading} onClick={() => (PAGED ? paged.more() : setLimit((n) => n + 30))}>{t('filters.showMore')}</button></div>
          )}
        </section>
      </div>
    </div>
  );
}
