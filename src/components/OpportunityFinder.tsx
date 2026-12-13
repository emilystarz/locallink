import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SlidersHorizontal, X } from 'lucide-react';
import ResourceCard from './ResourceCard';
import { useStore } from '../lib/store';
import { CATEGORIES, EDUCATION_LEVELS, SUBJECTS, type Resource } from '../lib/types';
import { CategoryIcon } from '../lib/categories';
import { countryName, sortedCountries, todayIso } from '../lib/format';
import { activeFilterCount, applyFilters, optionCounts, readFilters, sortResults, writeFilter, type FilterState } from '../lib/filters';
import { APPLICATION_STATUSES, GRADE_OPTIONS, MONEY_TAGS } from '../lib/opportunity';

interface Props {
  list: Resource[];
  title: string;
  intro?: ReactNode;
  remotePage?: boolean;
}

function Group({ title, children, open = false }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="fgroup" open={open}>
      <summary>{title}</summary>
      <div className="fgroup__body">{children}</div>
    </details>
  );
}

function Chips({ options, selected, counts, label, onChange, icon }: {
  options: readonly string[]; selected: string[]; counts: Map<string, number>; label: (o: string) => string;
  onChange: (next: string[]) => void; icon?: (o: string) => ReactNode;
}) {
  const shown = options.filter((o) => counts.has(o) || selected.includes(o));
  if (!shown.length) return <p className="hint">—</p>;
  return (
    <div className="chips">
      {shown.map((o) => {
        const on = selected.includes(o);
        return (
          <button key={o} type="button" className={`chip${on ? ' chip--on' : ''}`} aria-pressed={on}
            onClick={() => onChange(on ? selected.filter((x) => x !== o) : [...selected, o])}>
            {icon?.(o)} {label(o)} <span className="chip__count">{counts.get(o) ?? 0}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function OpportunityFinder({ list, title, intro, remotePage }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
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
  const counts = useMemo(() => optionCounts(list), [list]);
  const allCountries = useMemo(() => sortedCountries(lang), [lang]);
  const presentCountries = useMemo(
    () => [...counts.countries.keys()].map((c) => ({ code: c, name: countryName(c, lang) })).sort((a, b) => a.name.localeCompare(b.name, lang)),
    [counts, lang],
  );

  const results = useMemo(() => {
    const matched = applyFilters(list, f, { orgName, categoryLabel: (c) => t(`category.${c}`) });
    return sortResults(matched, f.sort, todayIso(), Boolean(f.q.trim()), CATEGORIES);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, params.toString(), orgName, t]);

  const active = activeFilterCount(f) - (remotePage && f.formats.length ? 1 : 0);
  const num = (v: string) => (v === '' ? null : Math.max(0, Math.min(120, Number(v))));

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
        <aside className={`filters${showFilters ? ' filters--open' : ''}`} aria-label={t('filters.showFilters')}>
          <Group title={t('finder.type')} open>
            <Chips options={CATEGORIES} selected={f.types} counts={counts.types} label={(o) => t(`category.${o}`)}
              icon={(o) => <CategoryIcon category={o as never} size={13} />} onChange={(v) => set('types', v)} />
          </Group>
          <Group title={t('finder.subject')} open>
            <Chips options={SUBJECTS} selected={f.subjects} counts={counts.subjects} label={(o) => t(`subject.${o}`)} onChange={(v) => set('subjects', v)} />
          </Group>
          <Group title={t('finder.ageAndEducation')} open>
            <div className="grid-2">
              <label>{t('finder.ageFrom')}
                <input type="number" min={0} max={120} inputMode="numeric" value={f.ageFrom ?? ''} onChange={(e) => set('ageFrom', num(e.target.value))} />
              </label>
              <label>{t('finder.ageTo')}
                <input type="number" min={0} max={120} inputMode="numeric" value={f.ageTo ?? ''} onChange={(e) => set('ageTo', num(e.target.value))} />
              </label>
            </div>
            <label>{t('finder.ageInfo')}
              <select value={f.ageInfo} onChange={(e) => set('ageInfo', e.target.value)}>
                <option value="">{t('finder.ageInfoAny')}</option>
                <option value="published">{t('finder.ageInfoPublished')}</option>
                <option value="none">{t('finder.ageInfoNone')}</option>
              </select>
            </label>
            <label>{t('finder.grade')}
              <select value={f.grade ?? ''} onChange={(e) => set('grade', e.target.value ? Number(e.target.value) : null)}>
                <option value="">{t('finder.anyGrade')}</option>
                {GRADE_OPTIONS.map((g) => <option key={g} value={g}>{g === 13 ? t('finder.grade13') : t('finder.gradeN', { n: g })}</option>)}
              </select>
            </label>
            <p className="hint">{t('finder.gradeHint')}</p>
            <Chips options={EDUCATION_LEVELS} selected={f.edu} counts={counts.edu} label={(o) => t(`education.${o}`)} onChange={(v) => set('edu', v)} />
          </Group>
          <Group title={t('finder.location')} open={remotePage}>
            <label>{t('finder.openTo')}
              <select value={f.openTo} onChange={(e) => set('openTo', e.target.value)}>
                <option value="">{t('finder.openToAny')}</option>
                {allCountries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </label>
            <p className="hint">{t('finder.openToHint')}</p>
            <label className="checkbox">
              <input type="checkbox" checked={f.worldwide} onChange={(e) => set('worldwide', e.target.checked)} /> {t('finder.worldwideOnly')}
            </label>
            {!remotePage && (
              <>
                <label>{t('filters.country')}
                  <select value={f.country} onChange={(e) => set('country', e.target.value)}>
                    <option value="">{t('filters.anyCountry')}</option>
                    {presentCountries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                  </select>
                </label>
                <label>{t('finder.region')}<input type="text" value={f.region} onChange={(e) => set('region', e.target.value)} /></label>
                <label>{t('filters.city')}<input type="text" value={f.city} onChange={(e) => set('city', e.target.value)} /></label>
              </>
            )}
          </Group>
          {!remotePage && (
            <Group title={t('filters.mode')}>
              <Chips options={['in_person', 'hybrid', 'remote']} selected={f.formats} counts={counts.formats} label={(o) => t(`mode.${o}`)} onChange={(v) => set('formats', v)} />
            </Group>
          )}
          <Group title={t('finder.money')}>
            <Chips options={MONEY_TAGS} selected={f.money} counts={counts.money} label={(o) => t(`money.${o}`)} onChange={(v) => set('money', v)} />
          </Group>
          <Group title={t('finder.status')}>
            <Chips options={APPLICATION_STATUSES} selected={f.status} counts={counts.status} label={(o) => t(`appStatus.${o}`)} onChange={(v) => set('status', v)} />
          </Group>
          <Group title={t('finder.time')}>
            <Chips options={['part_time', 'full_time', 'flexible', 'unknown']} selected={f.time} counts={counts.time} label={(o) => t(`time.${o}`)} onChange={(v) => set('time', v)} />
            <label>{t('finder.maxHours')}
              <input type="number" min={1} max={100} inputMode="numeric" value={f.maxHours ?? ''} onChange={(e) => set('maxHours', e.target.value ? Number(e.target.value) : null)} />
            </label>
          </Group>
          <Group title={t('finder.listing')}>
            <label>{t('filters.source')}
              <select value={f.source} onChange={(e) => set('source', e.target.value)}>
                <option value="">{t('filters.anySource')}</option>
                <option value="ai_found">{t('source.ai_found')}</option>
                <option value="people_sent">{t('source.people_sent')}</option>
              </select>
            </label>
            <label>{t('filters.status')}
              <select value={f.verification} onChange={(e) => set('verification', e.target.value)}>
                <option value="">{t('filters.anyStatus')}</option>
                {['verified', 'unverified', 'needs_review', 'people_sent'].map((x) => <option key={x} value={x}>{t(`status.${x}`)}</option>)}
              </select>
            </label>
          </Group>
          <button type="button" className="btn btn--ghost" onClick={() => { setParams(new URLSearchParams(), { replace: true }); setLimit(30); }}>
            <X size={14} /> {t('filters.reset')}
          </button>
        </aside>

        <section className="discover__results" aria-live="polite">
          <div className="results-bar">
            <strong>{t('filters.count', { count: results.length })}</strong>
            <label className="inline-select">{t('filters.sort')}
              <select value={f.sort} onChange={(e) => set('sort', e.target.value)}>
                <option value="relevance">{t('filters.relevance')}</option>
                <option value="recent">{t('filters.recent')}</option>
                <option value="deadline">{t('filters.deadlineSoon')}</option>
              </select>
            </label>
          </div>
          {results.length === 0 && <p className="muted">{t('filters.none')}</p>}
          <div className="card-grid">
            {results.slice(0, limit).map((r) => <ResourceCard key={r.id} resource={r} href={`#/resource/${r.id}`} />)}
          </div>
          {results.length > limit && (
            <div className="center"><button type="button" className="btn btn--secondary" onClick={() => setLimit((n) => n + 30)}>{t('filters.showMore')}</button></div>
          )}
        </section>
      </div>
    </div>
  );
}
