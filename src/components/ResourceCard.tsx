import { useTranslation } from 'react-i18next';
import { CalendarClock, MapPin, MessageSquare } from 'lucide-react';
import type { Resource } from '../lib/types';
import { CategoryTag, Labels } from './Badges';
import { deadlinePassed, formatDate, isClosed, placeLine } from '../lib/format';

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
  const closed = isClosed(r);
  const content = (
    <>
      <div className="card__top">
        <CategoryTag category={r.category} />
        <Labels source={r.source_type} status={r.verification_status} />
      </div>
      <h3 className="card__title" lang={r.language} dir="auto">{r.title}</h3>
      <p className="card__meta">
        <MapPin size={13} aria-hidden />
        <span>{r.mode === 'remote' ? `${t('mode.remote')} · ` : ''}{placeLine(r, lang) || t('detail.notProvided')}</span>
        {distanceKm != null && distanceKm < 20000 && <span className="muted"> · {t('common.km', { n: Math.round(distanceKm) })}</span>}
      </p>
      <p className="card__desc" lang={r.language} dir="auto">{r.description}</p>
      <p className="card__foot">
        {r.deadline && (
          <span className={deadlinePassed(r) ? 'pill pill--muted' : 'pill'}>
            <CalendarClock size={12} aria-hidden /> {deadlinePassed(r) ? t('detail.deadlinePassed') : `${t('detail.deadline')}: ${formatDate(r.deadline, lang)}`}
          </span>
        )}
        {closed && !r.deadline && <span className="pill pill--muted">{t('detail.closed')}</span>}
        <span className="pill pill--ghost">{t(`cost.${r.cost_type}`)}</span>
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
