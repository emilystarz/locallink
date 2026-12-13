import { useTranslation } from 'react-i18next';
import { useStore } from '../lib/store';
import { SourceBadge, StatusBadge } from '../components/Badges';
import { formatDate } from '../lib/format';

export default function About() {
  const { t, i18n } = useTranslation();
  const { lastRun } = useStore();
  return (
    <div className="page page--narrow prose">
      <h1>{t('about.title')}</h1>
      <p className="lead">{t('app.tagline')}</p>
      <p>{t('about.mission')}</p>

      <h2>{t('about.sourceTitle')}</h2>
      <dl className="label-list">
        {(['ai_found', 'people_sent'] as const).map((s) => (
          <div key={s}><dt><SourceBadge source={s} /></dt><dd>{t(`source.${s}_help`)}</dd></div>
        ))}
      </dl>

      <p><a href="#/sources">{t('sources.title')}</a></p>

      <h2>{t('about.labelsTitle')}</h2>
      <dl className="label-list">
        {(['verified', 'people_sent', 'unverified', 'needs_review'] as const).map((s) => (
          <div key={s}><dt><StatusBadge status={s} /></dt><dd>{t(`status.${s}_help`)}</dd></div>
        ))}
      </dl>
      <p className="hint">{t('detail.recommendHelp')} {t('reviews.disclaimer')}</p>

      <h2>{t('about.updatesTitle')}</h2>
      <p>{t('about.updates')}</p>
      <p className="muted">
        {lastRun ? t('about.lastRun', { date: formatDate(lastRun.finished_at ?? lastRun.started_at, i18n.language), status: lastRun.status }) : t('about.noRun')}
      </p>

      <h2>{t('about.privacyTitle')}</h2>
      <ul>
        <li>{t('about.privacy1')}</li>
        <li>{t('about.privacy2')}</li>
        <li>{t('about.privacy3')}</li>
        <li>{t('about.privacy4')}</li>
      </ul>

      <h2>{t('about.limitsTitle')}</h2>
      <p>{t('about.limits')}</p>

      <h2>{t('about.mapTitle')}</h2>
      <p>{t('about.map')}</p>
    </div>
  );
}
