import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ExternalLink } from 'lucide-react';
import { SOURCES, ODBL_EXTRACT_PATH } from '../lib/sources';
import { useStore } from '../lib/store';
import { formatDate } from '../lib/format';

/** Data sources & licences: every source LocalLink uses or has reviewed, its licence and the credit it asks for. */
export default function Sources() {
  const { t, i18n } = useTranslation();
  const { resources } = useStore();
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of resources) if (r.source_key) c[r.source_key] = (c[r.source_key] ?? 0) + 1;
    return c;
  }, [resources]);
  const used = SOURCES.filter((s) => s.approval === 'approved' || s.approval === 'approved_with_conditions' || s.approval === 'pending_review');
  const other = SOURCES.filter((s) => !used.includes(s));
  const card = (s: (typeof SOURCES)[number]) => (
    <li key={s.key} className="source-card" id={`src-${s.key}`}>
      <h3><a href={s.url} target="_blank" rel="noopener noreferrer">{s.name} <ExternalLink size={13} aria-hidden /></a></h3>
      <dl className="facts">
        <dt>{t('sources.owner')}</dt><dd>{s.owner}</dd>
        <dt>{t('x.licence')}</dt><dd>{s.terms_url ? <a href={s.terms_url} target="_blank" rel="noopener noreferrer">{s.license}</a> : s.license}</dd>
        <dt>{t('x.attribution')}</dt><dd dir="auto">{s.attribution}</dd>
        {s.restrictions && <><dt>{t('sources.conditions')}</dt><dd dir="auto">{s.restrictions}</dd></>}
        <dt>{t('sources.status')}</dt><dd>{t(`sources.approval_${s.approval}`)}</dd>
        <dt>{t('sources.reviewed')}</dt><dd>{formatDate(s.reviewed, i18n.language)}</dd>
        <dt>{t('sources.listings')}</dt><dd>{counts[s.key] ?? 0}</dd>
      </dl>
      {/odbl/i.test(s.license) && (
        <p className="small">
          {t('x.odblNotice', { name: s.name })}{' '}
          <a href={`${import.meta.env.BASE_URL}${ODBL_EXTRACT_PATH}`} download>{t('x.odblDownload')}</a>
        </p>
      )}
    </li>
  );
  return (
    <div className="page page--narrow">
      <h1>{t('sources.title')}</h1>
      <p>{t('sources.intro')}</p>
      <p className="hint">{t('sources.perRecord')}</p>
      <h2>{t('sources.used')}</h2>
      <ul className="source-list">{used.map(card)}</ul>
      <h2>{t('sources.notUsed')}</h2>
      <p className="hint">{t('sources.notUsedHelp')}</p>
      <ul className="source-list">{other.map(card)}</ul>
      <p className="muted small">{t('sources.notLegal')}</p>
    </div>
  );
}
