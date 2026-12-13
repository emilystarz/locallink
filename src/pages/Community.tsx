import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, MapPin, Plus } from 'lucide-react';
import { useStore, usePublicResources } from '../lib/store';
import { Labels } from '../components/Badges';
import { countryName, normalizeText, placeLine } from '../lib/format';

export default function Community() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { organizations } = useStore();
  const resources = usePublicResources();
  const [q, setQ] = useState('');
  const [country, setCountry] = useState('');

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of resources) if (r.organization_id) m.set(r.organization_id, (m.get(r.organization_id) ?? 0) + 1);
    return m;
  }, [resources]);

  const visible = useMemo(() => organizations.filter((o) => !o.hidden), [organizations]);
  const countries = useMemo(
    () => [...new Set(visible.map((o) => o.country_code).filter(Boolean) as string[])].map((c) => ({ c, n: countryName(c, lang) })).sort((a, b) => a.n.localeCompare(b.n, lang)),
    [visible, lang],
  );

  const list = useMemo(() => {
    const terms = normalizeText(q).split(/\s+/).filter(Boolean);
    return visible
      .filter((o) => !country || o.country_code === country)
      .filter((o) => {
        if (!terms.length) return true;
        const hay = normalizeText([o.name, o.description, o.services.join(' '), o.city, o.region].join(' '));
        return terms.every((term) => hay.includes(term));
      })
      .sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || a.name.localeCompare(b.name, lang));
  }, [visible, q, country, counts, lang]);

  return (
    <div className="page">
      <header className="page__head">
        <h1>{t('community.title')}</h1>
        <p className="lead">{t('community.intro')}</p>
        <div className="search-row">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('community.search')} aria-label={t('community.search')} />
          <select value={country} onChange={(e) => setCountry(e.target.value)} aria-label={t('filters.country')}>
            <option value="">{t('filters.anyCountry')}</option>
            {countries.map(({ c, n }) => <option key={c} value={c}>{n}</option>)}
          </select>
          <a className="btn btn--secondary" href="#/contribute?type=organization"><Plus size={16} /> <span className="hide-sm">{t('community.addOrg')}</span></a>
        </div>
      </header>
      {list.length === 0 && <p className="muted">{t('community.none')}</p>}
      <div className="card-grid">
        {list.map((o) => (
          <a key={o.id} className="card" href={`#/org/${o.id}`}>
            <div className="card__top">
              <span className="cat-tag"><Building2 size={14} aria-hidden /> {t('detail.organization')}</span>
              <Labels source={o.source_type} status={o.verification_status} />
            </div>
            <h3 className="card__title" lang={o.language} dir="auto">{o.name}</h3>
            <p className="card__meta"><MapPin size={13} aria-hidden /> {placeLine(o, lang)}</p>
            {o.description && <p className="card__desc" lang={o.language} dir="auto">{o.description}</p>}
            {o.services.length > 0 && (
              <p className="card__foot">
                {o.services.slice(0, 4).map((s) => <span key={s} className="pill pill--ghost" lang={o.language} dir="auto">{s}</span>)}
              </p>
            )}
            <p className="small muted">{t('community.linkedCount', { count: counts.get(o.id) ?? 0 })}</p>
          </a>
        ))}
      </div>
    </div>
  );
}
