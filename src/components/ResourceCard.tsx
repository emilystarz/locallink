import { useTranslation } from 'react-i18next';
import { CalendarClock, Clock, MapPin, MessageSquare } from 'lucide-react';
import { kindOf, type Resource } from '../lib/types';
import { CategoryTag, Labels } from './Badges';
import { countryName, formatDate, placeLine } from '../lib/format';
import { applicationStatus, moneyTags } from '../lib/opportunity';

interface Props {
  resource: Resource;
  onClick?: () => void;
  href?: string;
  distanceKm?: number | null;
  active?: boolean;
}

export default function ResourceCard({ resource: r, onClick, href, distanceKm, active }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const status = applicationStatus(r);
  const closed = status === 'closed';
  const money = moneyTags(r).filter((m) => m !== 'unknown');
  const kind = r.listing_type ?? kindOf(r.category);
  const isOpp = kind === 'opportunity';
  const area = r.service_area || (r.coverage_level && !['unknown', 'address', 'city', 'neighborhood'].includes(r.coverage_level) ? t(`coverage.${r.coverage_level}`) : '');
  const where = !isOpp && r.mode === 'remote'
    ? [(r.access_methods ?? []).map((a) => t(`access.${a}`)).join(', ') || t('mode.remote'), area || placeLine(r, lang)].filter(Boolean).join(' · ')
    : !isOpp && r.lat == null && area ? `${area}${r.location_confidential ? ' · ' + t('svc.confidentialShort') : ''}`
    : r.mode === 'remote'
    ? `${t('mode.remote')} · ${r.eligibility_scope === 'worldwide' ? t('scope.worldwide') : r.eligible_countries.length ? r.eligible_countries.slice(0, 3).map((c) => countryName(c, lang)).join(', ') + (r.eligible_countries.length > 3 ? '…' : '') : t('scope.unknownShort')}`
    : `${r.mode === 'hybrid' ? t('mode.hybrid') + ' · ' : ''}${placeLine(r, lang) || t('detail.notProvided')}`;
  const ages = r.min_age != null && r.max_age != null ? t('detail.ageRange', { min: r.min_age, max: r.max_age })
    : r.min_age != null ? t('detail.ageMin', { min: r.min_age }) : r.max_age != null ? t('detail.ageMax', { max: r.max_age }) : null;
  const grades = r.grade_min != null || r.grade_max != null ? t('opp.gradesShort', { min: r.grade_min ?? '…', max: r.grade_max ?? '…' }) : null;
  const content = (
    <>
      <div className="card__top">
        <CategoryTag category={r.category} />
        <Labels source={r.source_type} status={r.verification_status} />
      </div>
      <h3 className="card__title" lang={r.language} dir="auto">{r.title}</h3>
      <p className="card__meta">
        <MapPin size={13} aria-hidden />
        <span>{where}</span>
        {distanceKm != null && distanceKm < 20000 && <span className="muted"> · {t('common.km', { n: Math.round(distanceKm) })}</span>}
      </p>
      {r.description ? <p className="card__desc" lang={r.language} dir="auto">{r.description}</p>
        : r.address_public ? <p className="card__desc card__desc--muted" dir="auto">{r.address_public}</p> : null}
      <p className="card__foot">
        {isOpp ? (
          <span className={`pill pill--status-${status}`}>
            <CalendarClock size={12} aria-hidden /> {status === 'open' && r.deadline ? `${t('detail.deadline')}: ${formatDate(r.deadline, lang)}` : status === 'closing_soon' ? `${t('appStatus.closing_soon')} · ${formatDate(r.deadline, lang)}` : t(`appStatus.${status}`)}
          </span>
        ) : kind === 'event' && r.event_date ? (
          <span className={`pill pill--status-${closed ? 'closed' : 'open'}`}><CalendarClock size={12} aria-hidden /> {formatDate(r.event_date, lang)}</span>
        ) : closed ? (
          <span className="pill pill--status-closed">{t(`availability.${r.availability}`)}</span>
        ) : (r.open_24_7 || r.hours_text) ? (
          <span className="pill pill--ghost"><Clock size={12} aria-hidden /> {r.open_24_7 ? t('svc.open247') : r.hours_text!.length > 40 ? r.hours_text!.slice(0, 38) + '…' : r.hours_text}</span>
        ) : null}
        {!isOpp && r.accessibility === 'accessible' && <span className="pill pill--ghost">{t('accessibility.accessible')}</span>}
        {money.slice(0, 2).map((m) => <span key={m} className="pill pill--ghost">{t(`money.${m}`)}</span>)}
        {(ages || grades) && <span className="pill pill--ghost">{[ages && t('opp.agesShort', { v: ages }), grades].filter(Boolean).join(' · ')}</span>}
        {isOpp && r.subjects.slice(0, 2).map((sub) => <span key={sub} className="pill pill--subject">{t(`subject.${sub}`, { defaultValue: sub })}</span>)}
        {r.review_count > 0 && (
          <span className="pill pill--ghost">
            <MessageSquare size={12} aria-hidden /> {r.review_count}
          </span>
        )}
      </p>
    </>
  );
  const cls = `card${active ? ' card--active' : ''}${closed ? ' card--closed' : ''}`;
  if (href)
    return (
      <a className={cls} href={href}>
        {content}
      </a>
    );
  return (
    <button type="button" className={cls} onClick={onClick}>
      {content}
    </button>
  );
}
