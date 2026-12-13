import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { CATEGORIES, EDUCATION_LEVELS, SUBJECTS, type Resource } from '../lib/types';
import { CategoryIcon } from '../lib/categories';
import { countryName, sortedCountries } from '../lib/format';
import { optionCounts, type FilterState } from '../lib/filters';
import { APPLICATION_STATUSES, GRADE_OPTIONS, MONEY_TAGS } from '../lib/opportunity';

export type FilterVariant = 'all' | 'remote' | 'map';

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

/** The shared opportunity filters used by Discover, Remote and the map. Option counts come from `list`. */
export default function FilterPanel({ list, f, set, reset, variant, className = '' }: {
  list: Resource[]; f: FilterState; set: (key: keyof FilterState, value: unknown) => void; reset: () => void;
  variant: FilterVariant; className?: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const counts = useMemo(() => optionCounts(list), [list]);
  const allCountries = useMemo(() => sortedCountries(lang), [lang]);
  const presentCountries = useMemo(
    () => [...counts.countries.keys()].map((c) => ({ code: c, name: countryName(c, lang) })).sort((a, b) => a.name.localeCompare(b.name, lang)),
    [counts, lang],
  );
  const num = (v: string) => (v === '' ? null : Math.max(0, Math.min(120, Number(v))));
  return (
  <div className={className}>
    <Group title={t('finder.type')} open={variant !== 'map'}>
      <Chips options={CATEGORIES} selected={f.types} counts={counts.types} label={(o) => t(`category.${o}`)}
        icon={(o) => <CategoryIcon category={o as never} size={13} />} onChange={(v) => set('types', v)} />
    </Group>
    <Group title={t('finder.subject')} open={variant !== 'map'}>
      <Chips options={SUBJECTS} selected={f.subjects} counts={counts.subjects} label={(o) => t(`subject.${o}`)} onChange={(v) => set('subjects', v)} />
    </Group>
    <Group title={t('finder.ageAndEducation')} open={variant !== 'map'}>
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
    <Group title={t('finder.location')} open={variant === 'remote'}>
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
      {variant !== 'remote' && (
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
    {variant !== 'remote' && (
      <Group title={t('filters.mode')} open={variant === 'map'}>
        <Chips options={variant === 'map' ? ['in_person', 'hybrid'] : ['in_person', 'hybrid', 'remote']} selected={f.formats} counts={counts.formats} label={(o) => t(`mode.${o}`)} onChange={(v) => set('formats', v)} />
        {variant === 'map' && <p className="hint">{t('map.remoteNote')}</p>}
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
    <button type="button" className="btn btn--ghost" onClick={reset}>
      <X size={14} /> {t('filters.reset')}
    </button>
  </div>
  );
}
