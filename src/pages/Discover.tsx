import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SlidersHorizontal } from 'lucide-react';
import ResourceCard from '../components/ResourceCard';
import { useStore, usePublicResources } from '../lib/store';
import { CATEGORIES, EDUCATION_LEVELS, type Resource } from '../lib/types';
import { countryName, isClosed, normalizeText, todayIso } from '../lib/format';

const COSTS = ['free', 'paid', 'varies', 'unknown'];
const MODES = ['in_person', 'remote', 'hybrid'];
const AVAIL = ['open', 'rolling', 'ongoing', 'closed', 'unknown'];
const STATUSES = ['verified', 'people_sent', 'unverified', 'needs_review'];

/** Without a search term, mix categories so the first page shows a variety instead of one category. */
function interleaveByCategory(list: Resource[]): Resource[] {
  const open = list.filter((r) => !isClosed(r));
  const closed = list.filter((r) => isClosed(r));
  const buckets = new Map<string, Resource[]>();
  for (const r of open) buckets.set(r.category, [...(buckets.get(r.category) ?? []), r]);
  const queues = CATEGORIES.map((c) => buckets.get(c) ?? []);
  const out: Resource[] = [];
  while (queues.some((q) => q.length)) for (const q of queues) if (q.length) out.push(q.shift()!);
  return [...out, ...closed];
}

export default function Discover() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { organizations } = useStore();
  const resources = usePublicResources();
  const [params, setParams] = useSearchParams();
  const [limit, setLimit] = useState(30);
  const [showFilters, setShowFilters] = useState(false);

  const get = (k: string) => params.get(k) ?? '';
  function set(k: string, v: string) {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
    setLimit(30);
  }

  const q = get('q');
  const country = get('country');
  const city = get('city');
  const category = get('category');
  const age = get('age');
  const edu = get('edu');
  const cost = get('cost');
  const mode = get('mode');
  const deadline = get('deadline');
  const before = get('before');
  const avail = get('avail');
  const source = get('source');
  const status = get('status');
  const sort = get('sort') || 'relevance';

  const orgName = useMemo(() => new Map(organizations.map((o) => [o.id, o.name])), [organizations]);

  const countries = useMemo(() => {
    const codes = [...new Set(resources.map((r) => r.country_code).filter(Boolean) as string[])];
    return codes.map((c) => ({ code: c, name: countryName(c, lang) })).sort((a, b) => a.name.localeCompare(b.name, lang));
  }, [resources, lang]);

  const results = useMemo(() => {
    const today = todayIso();
    const terms = normalizeText(q).split(/\s+/).filter(Boolean);
    const cityN = normalizeText(city.trim());
    const ageN = age ? Number(age) : null;
    const scored: { r: Resource; score: number }[] = [];
    for (const r of resources) {
      if (country && r.country_code !== country) continue;
      if (cityN && !normalizeText([r.city, r.region, r.address_public, r.postal_code].filter(Boolean).join(' ')).includes(cityN)) continue;
      if (category && r.category !== category) continue;
      if (ageN != null && !Number.isNaN(ageN) && ((r.min_age != null && ageN < r.min_age) || (r.max_age != null && ageN > r.max_age))) continue;
      if (edu && r.education_levels.length > 0 && !r.education_levels.includes(edu as Resource['education_levels'][number])) continue;
      if (cost && r.cost_type !== cost) continue;
      if (mode && r.mode !== mode) continue;
      if (deadline === 'upcoming' && !(r.deadline && r.deadline >= today)) continue;
      if (deadline === 'none' && r.deadline) continue;
      if (before && !(r.deadline && r.deadline <= before)) continue;
      if (avail === 'closed' ? !isClosed(r) : avail && (r.availability !== avail || isClosed(r))) continue;
      if (source && r.source_type !== source) continue;
      if (status && r.verification_status !== status) continue;
      let score = 0;
      if (terms.length) {
        const title = normalizeText(r.title);
        const hay = normalizeText([r.description, r.eligibility, r.details, r.city, r.region, orgName.get(r.organization_id ?? '') ?? '', t(`category.${r.category}`)].join(' '));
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
      if (isClosed(r)) score -= 1;
      scored.push({ r, score });
    }
    if (sort === 'recent') scored.sort((a, b) => b.r.created_at.localeCompare(a.r.created_at));
    else if (sort === 'deadline')
      scored.sort((a, b) => {
        const da = a.r.deadline && a.r.deadline >= today ? a.r.deadline : '9999';
        const db = b.r.deadline && b.r.deadline >= today ? b.r.deadline : '9999';
        return da.localeCompare(db) || b.score - a.score;
      });
    else scored.sort((a, b) => b.score - a.score || b.r.recommendation_count - a.r.recommendation_count || b.r.created_at.localeCompare(a.r.created_at) || a.r.title.localeCompare(b.r.title));
    if (sort === 'relevance' && !terms.length) return interleaveByCategory(scored.map((s) => s.r));
    return scored.map((s) => s.r);
  }, [resources, q, country, city, category, age, edu, cost, mode, deadline, before, avail, source, status, sort, orgName, t]);

  const activeCount = [country, city, category, age, edu, cost, mode, deadline, before, avail, source, status].filter(Boolean).length;

  return (
    <div className="page discover">
      <header className="page__head">
        <h1>{t('nav.discover')}</h1>
        <div className="search-row">
          <input type="search" value={q} onChange={(e) => set('q', e.target.value)} placeholder={t('filters.keywordPlaceholder')} aria-label={t('filters.keyword')} />
          <button type="button" className="btn btn--secondary filters-toggle" aria-expanded={showFilters} onClick={() => setShowFilters((v) => !v)}>
            <SlidersHorizontal size={16} /> {t('filters.showFilters')}{activeCount ? ` (${activeCount})` : ''}
          </button>
        </div>
      </header>

      <div className="discover__layout">
        <aside className={`filters${showFilters ? ' filters--open' : ''}`} aria-label={t('filters.showFilters')}>
          <label>{t('filters.country')}
            <select value={country} onChange={(e) => set('country', e.target.value)}>
              <option value="">{t('filters.anyCountry')}</option>
              {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </label>
          <label>{t('filters.city')}
            <input type="text" value={city} onChange={(e) => set('city', e.target.value)} />
          </label>
          <label>{t('filters.category')}
            <select value={category} onChange={(e) => set('category', e.target.value)}>
              <option value="">{t('filters.anyCategory')}</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{t(`category.${c}`)}</option>)}
            </select>
          </label>
          <label>{t('filters.age')}
            <input type="number" min={0} max={120} inputMode="numeric" placeholder={t('filters.agePlaceholder')} value={age} onChange={(e) => set('age', e.target.value)} />
          </label>
          <label>{t('filters.education')}
            <select value={edu} onChange={(e) => set('edu', e.target.value)}>
              <option value="">{t('filters.anyEducation')}</option>
              {EDUCATION_LEVELS.map((x) => <option key={x} value={x}>{t(`education.${x}`)}</option>)}
            </select>
          </label>
          <label>{t('filters.cost')}
            <select value={cost} onChange={(e) => set('cost', e.target.value)}>
              <option value="">{t('filters.anyCost')}</option>
              {COSTS.map((x) => <option key={x} value={x}>{t(`cost.${x}`)}</option>)}
            </select>
          </label>
          <label>{t('filters.mode')}
            <select value={mode} onChange={(e) => set('mode', e.target.value)}>
              <option value="">{t('filters.anyMode')}</option>
              {MODES.map((x) => <option key={x} value={x}>{t(`mode.${x}`)}</option>)}
            </select>
          </label>
          <label>{t('filters.deadline')}
            <select value={deadline} onChange={(e) => set('deadline', e.target.value)}>
              <option value="">{t('filters.anyDeadline')}</option>
              <option value="upcoming">{t('filters.upcomingDeadline')}</option>
              <option value="none">{t('filters.noDeadline')}</option>
            </select>
          </label>
          <label>{t('filters.deadlineBefore')}
            <input type="date" value={before} onChange={(e) => set('before', e.target.value)} />
          </label>
          <label>{t('filters.availability')}
            <select value={avail} onChange={(e) => set('avail', e.target.value)}>
              <option value="">{t('filters.anyAvailability')}</option>
              {AVAIL.map((x) => <option key={x} value={x}>{t(`availability.${x}`)}</option>)}
            </select>
          </label>
          <label>{t('filters.source')}
            <select value={source} onChange={(e) => set('source', e.target.value)}>
              <option value="">{t('filters.anySource')}</option>
              <option value="ai_found">{t('source.ai_found')}</option>
              <option value="people_sent">{t('source.people_sent')}</option>
            </select>
          </label>
          <label>{t('filters.status')}
            <select value={status} onChange={(e) => set('status', e.target.value)}>
              <option value="">{t('filters.anyStatus')}</option>
              {STATUSES.map((x) => <option key={x} value={x}>{t(`status.${x}`)}</option>)}
            </select>
          </label>
          <button type="button" className="btn btn--ghost" onClick={() => { setParams(new URLSearchParams(), { replace: true }); setLimit(30); }}>{t('filters.reset')}</button>
        </aside>

        <section className="discover__results" aria-live="polite">
          <div className="results-bar">
            <strong>{t('filters.count', { count: results.length })}</strong>
            <label className="inline-select">{t('filters.sort')}
              <select value={sort} onChange={(e) => set('sort', e.target.value)}>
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
