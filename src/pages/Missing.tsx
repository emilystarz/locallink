import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Lightbulb, MapPin, Plus, ThumbsUp } from 'lucide-react';
import { useStore } from '../lib/store';
import MapView from '../components/MapView';
import NeedForm from '../components/NeedForm';
import { Notice } from '../components/ui';
import { NEED_TYPES } from '../lib/types';
import { countryName, formatDate } from '../lib/format';

const NEED_COLORS: Record<string, string> = { missing_resource: '#b45309', unmet_need: '#be123c', initiative: '#4d7c0f', neighborhood_idea: '#6d28d9' };

export default function Missing() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { needs, mode } = useStore();
  const [type, setType] = useState('');
  const [country, setCountry] = useState('');
  const [adding, setAdding] = useState(false);

  const visible = useMemo(() => needs.filter((n) => !n.hidden), [needs]);
  const list = useMemo(
    () => visible.filter((n) => (!type || n.need_type === type) && (!country || n.country_code === country)).sort((a, b) => b.support_count - a.support_count || b.created_at.localeCompare(a.created_at)),
    [visible, type, country],
  );
  const countries = useMemo(
    () => [...new Set(visible.map((n) => n.country_code))].map((c) => ({ c, n: countryName(c, lang) })).sort((a, b) => a.n.localeCompare(b.n, lang)),
    [visible, lang],
  );
  const markers = useMemo(
    () => list.filter((n) => n.lat != null && n.lng != null).map((n) => ({ id: n.id, lat: n.lat!, lng: n.lng!, color: NEED_COLORS[n.need_type], title: n.title })),
    [list],
  );

  return (
    <div className="page">
      <header className="page__head">
        <h1>{t('missing.title')}</h1>
        <p className="lead">{t('missing.intro')}</p>
        <Notice kind="info"><Lightbulb size={16} aria-hidden /> {t('missing.careful')}</Notice>
        <div className="search-row">
          <select value={type} onChange={(e) => setType(e.target.value)} aria-label={t('missing.type')}>
            <option value="">{t('missing.anyType')}</option>
            {NEED_TYPES.map((x) => <option key={x} value={x}>{t(`missing.type_${x}`)}</option>)}
          </select>
          <select value={country} onChange={(e) => setCountry(e.target.value)} aria-label={t('filters.country')}>
            <option value="">{t('filters.anyCountry')}</option>
            {countries.map(({ c, n }) => <option key={c} value={c}>{n}</option>)}
          </select>
          <button type="button" className="btn" onClick={() => setAdding((v) => !v)} aria-expanded={adding}><Plus size={16} /> {t('missing.add')}</button>
        </div>
      </header>

      {adding && (
        <section className="panel">
          <h2>{t('missing.add')}</h2>
          <NeedForm />
        </section>
      )}

      <div className="missing-layout">
        <MapView markers={markers} onSelect={(id) => (window.location.hash = `#/needs/${id}`)} className="map map--medium" ariaLabel={t('missing.title')} />
        <div>
          <p className="hint">{t('missing.approx')}</p>
          {mode === 'offline' && <p className="muted">{t('errors.offline')}</p>}
          {mode !== 'offline' && list.length === 0 && <p className="muted">{t('missing.none')}</p>}
          <div className="card-list">
            {list.map((n) => (
              <a key={n.id} className="card" href={`#/needs/${n.id}`}>
                <div className="card__top">
                  <span className="cat-tag" style={{ color: NEED_COLORS[n.need_type] }}>{t(`missing.type_${n.need_type}`)}</span>
                  <span className="pill pill--ghost"><ThumbsUp size={12} aria-hidden /> {n.support_count}</span>
                </div>
                <h3 className="card__title" lang={n.language} dir="auto">{n.title}</h3>
                <p className="card__meta"><MapPin size={13} aria-hidden /> {[n.city, n.region, countryName(n.country_code, lang)].filter(Boolean).join(', ')} · {formatDate(n.created_at, lang)}</p>
                <p className="card__desc" lang={n.language} dir="auto">{n.description}</p>
              </a>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
