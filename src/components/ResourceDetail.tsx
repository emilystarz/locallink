import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Check, ExternalLink, Flag, Link2, Pencil, PenLine, ThumbsUp, TriangleAlert } from 'lucide-react';
import type { Evidence, Resource } from '../lib/types';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { friendlyError } from '../lib/errors';
import { deadlinePassed, formatDate, formatMoney, hostOf, isClosed, languageName, placeLine, safeUrl } from '../lib/format';
import { CategoryTag, SourceBadge, StatusBadge } from './Badges';
import Reviews from './Reviews';
import { CorrectionDialog, ReportDialog } from './Dialogs';
import { Notice } from './ui';

interface Props {
  resource: Resource;
  onBack?: () => void;
  showFullPageLink?: boolean;
}

export default function ResourceDetail({ resource: r, onBack, showFullPageLink }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { organizations, session, displayNames, loadDisplayNames, upsertResource } = useStore();
  const uid = session?.user.id;
  const org = r.organization_id ? organizations.find((o) => o.id === r.organization_id) : null;
  const [reporting, setReporting] = useState(false);
  const [correcting, setCorrecting] = useState(false);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [recommended, setRecommended] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const peopleSent = r.source_type === 'people_sent';
  const relLinks = peopleSent ? 'noopener noreferrer nofollow ugc' : 'noopener noreferrer';

  useEffect(() => {
    if (r.submitted_by) void loadDisplayNames([r.submitted_by]);
  }, [r.submitted_by, loadDisplayNames]);

  useEffect(() => {
    if (!supabase) return;
    let off = false;
    supabase.from('verification_evidence').select('*').eq('resource_id', r.id).order('created_at', { ascending: false }).then(({ data }) => {
      if (!off) setEvidence((data ?? []) as Evidence[]);
    });
    return () => {
      off = true;
    };
  }, [r.id]);

  useEffect(() => {
    if (!supabase || !uid) {
      setRecommended(false);
      return;
    }
    supabase.from('recommendations').select('resource_id').eq('resource_id', r.id).eq('user_id', uid).maybeSingle().then(({ data }) => setRecommended(Boolean(data)));
  }, [r.id, uid]);

  async function toggleRecommend() {
    if (!supabase || !uid) return;
    setRecError(null);
    const { error } = recommended
      ? await supabase.from('recommendations').delete().eq('resource_id', r.id).eq('user_id', uid)
      : await supabase.from('recommendations').insert({ resource_id: r.id });
    if (error) {
      setRecError(friendlyError(error, t).message);
      return;
    }
    setRecommended(!recommended);
    upsertResource({ ...r, recommendation_count: Math.max(0, r.recommendation_count + (recommended ? -1 : 1)) });
  }

  async function copyLink() {
    const url = `${window.location.origin}${import.meta.env.BASE_URL}#/resource/${r.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt(t('detail.share'), url);
    }
  }

  const website = safeUrl(r.website_url);
  const source = safeUrl(r.source_url);
  const ages =
    r.min_age != null && r.max_age != null ? t('detail.ageRange', { min: r.min_age, max: r.max_age })
      : r.min_age != null ? t('detail.ageMin', { min: r.min_age })
        : r.max_age != null ? t('detail.ageMax', { max: r.max_age }) : null;
  const cost =
    r.cost_amount != null && r.cost_currency ? `${t(`cost.${r.cost_type}`)} · ${formatMoney(Number(r.cost_amount), r.cost_currency, lang)}` : t(`cost.${r.cost_type}`);
  const np = <span className="muted">{t('detail.notProvided')}</span>;

  return (
    <article className="detail">
      {onBack && (
        <button type="button" className="link-btn detail__back" onClick={onBack}>
          <ArrowLeft size={15} className="flip-rtl" /> {t('explore.back')}
        </button>
      )}
      {r.hidden && <Notice kind="warn">{t('detail.hiddenNotice')}</Notice>}
      <div className="detail__labels">
        <CategoryTag category={r.category} />
      </div>
      <h2 className="detail__title" lang={r.language} dir="auto">{r.title}</h2>
      <div className="detail__status">
        <span className="kv"><span className="muted small">{t('detail.sourceLabel')}</span> <SourceBadge source={r.source_type} /></span>
        <span className="kv"><span className="muted small">{t('detail.statusLabel')}</span> <StatusBadge status={r.verification_status} /></span>
      </div>
      <p className="hint">{t(`status.${r.verification_status}_help`)}</p>

      {r.category === 'support_service' && (
        <Notice kind="warn">
          <TriangleAlert size={16} aria-hidden /> {t('detail.emergency')}
        </Notice>
      )}

      {r.language && !lang.startsWith(r.language) && (
        <p className="hint">{t('detail.originalLanguage', { language: languageName(r.language, lang) })}</p>
      )}

      <p className="detail__desc" lang={r.language} dir="auto">{r.description}</p>

      <dl className="facts">
        {org && (
          <>
            <dt>{t('detail.organization')}</dt>
            <dd><a href={`#/org/${org.id}`}>{org.name}</a></dd>
          </>
        )}
        <dt>{t('detail.location')}</dt>
        <dd>
          {placeLine(r, lang) || np}
          {r.address_public && <div lang={r.language} dir="auto">{r.address_public}</div>}
          {r.postal_code && <div>{r.postal_code}</div>}
          <div className="muted small">{t(`precision.${r.location_precision}`)}</div>
        </dd>
        <dt>{t('detail.format')}</dt>
        <dd>
          {t(`mode.${r.mode}`)}
          {r.mode === 'remote' && r.lat != null && <div className="muted small">{t('detail.remoteNote')}</div>}
        </dd>
        <dt>{t('detail.eligibility')}</dt>
        <dd lang={r.language} dir="auto">{r.eligibility || np}</dd>
        <dt>{t('detail.ages')}</dt>
        <dd>{ages ?? np}</dd>
        <dt>{t('detail.education')}</dt>
        <dd>{r.education_levels.length ? r.education_levels.map((e) => t(`education.${e}`)).join(', ') : np}</dd>
        <dt>{t('detail.cost')}</dt>
        <dd>{cost}</dd>
        <dt>{t('detail.deadline')}</dt>
        <dd>
          {r.deadline ? (
            <>
              {formatDate(r.deadline, lang)}
              {deadlinePassed(r) && <span className="pill pill--muted"> {t('detail.deadlinePassed')}</span>}
            </>
          ) : np}
        </dd>
        <dt>{t('detail.availability')}</dt>
        <dd>{isClosed(r) && r.availability !== 'closed' ? t('detail.closed') : t(`availability.${r.availability}`)}</dd>
        {website && (
          <>
            <dt>{t('detail.website')}</dt>
            <dd><a href={website} target="_blank" rel={relLinks}>{hostOf(website)} <ExternalLink size={12} aria-hidden /></a></dd>
          </>
        )}
        <dt>{t('detail.source')}</dt>
        <dd>{source ? <a href={source} target="_blank" rel={relLinks}>{hostOf(source)} <ExternalLink size={12} aria-hidden /></a> : np}</dd>
        {(r.contact_email || r.contact_phone) && (
          <>
            <dt>{t('detail.contact')}</dt>
            <dd>
              {r.contact_phone && <div><a href={`tel:${r.contact_phone.replace(/[^+\d]/g, '')}`}>{r.contact_phone}</a></div>}
              {r.contact_email && <div><a href={`mailto:${r.contact_email}`}>{r.contact_email}</a></div>}
            </dd>
          </>
        )}
        {r.details && (
          <>
            <dt>{t('detail.details')}</dt>
            <dd lang={r.language} dir="auto">{r.details}</dd>
          </>
        )}
        <dt>{t('detail.lastChecked')}</dt>
        <dd>{r.last_checked_at ? formatDate(r.last_checked_at, lang) : <span className="muted">{t('detail.neverChecked')}</span>}</dd>
        <dt>{t('detail.added')}</dt>
        <dd>
          {formatDate(r.created_at, lang)}
          {peopleSent && <div className="muted small">{t('detail.sentBy', { name: (r.submitted_by && displayNames[r.submitted_by]) || t('detail.aMember') })}</div>}
        </dd>
      </dl>

      <p className="detail__counts muted small">
        {t('detail.reviewCount', { count: r.review_count })} · {t('detail.recommendations', { count: r.recommendation_count })}
      </p>

      <div className="detail__actions">
        {supabase && (
          uid ? (
            <button type="button" className={`btn btn--small ${recommended ? '' : 'btn--secondary'}`} onClick={() => void toggleRecommend()} aria-pressed={recommended} title={t('detail.recommendHelp')}>
              {recommended ? <Check size={14} /> : <ThumbsUp size={14} />} {recommended ? t('detail.recommended') : t('detail.recommend')}
            </button>
          ) : null
        )}
        {supabase && (
          <>
            <button type="button" className="btn btn--small btn--ghost" onClick={() => setCorrecting(true)}><PenLine size={14} /> {t('detail.suggestCorrection')}</button>
            <button type="button" className="btn btn--small btn--ghost" onClick={() => setReporting(true)}><Flag size={14} /> {t('detail.report')}</button>
          </>
        )}
        {uid && r.submitted_by === uid && (
          <a className="btn btn--small btn--ghost" href={`#/contribute?edit=${r.id}`}><Pencil size={14} /> {t('detail.edit')}</a>
        )}
        <button type="button" className="btn btn--small btn--ghost" onClick={() => void copyLink()}><Link2 size={14} /> {copied ? t('detail.copied') : t('detail.share')}</button>
        {showFullPageLink && <a className="btn btn--small btn--ghost" href={`#/resource/${r.id}`}>{t('detail.openPage')}</a>}
      </div>
      {recError && <Notice kind="error">{recError}</Notice>}

      {evidence.length > 0 && (
        <section className="evidence">
          <h3>{t('detail.evidence')}</h3>
          <ul>
            {evidence.map((e) => (
              <li key={e.id}>
                <StatusBadge status={e.status_set} /> <span className="muted small">{formatDate(e.created_at, lang)}</span>
                {e.note && <div className="small">{e.note}</div>}
                {safeUrl(e.evidence_url) && <a className="small" href={safeUrl(e.evidence_url)!} target="_blank" rel="noopener noreferrer">{hostOf(e.evidence_url)}</a>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Reviews resourceId={r.id} onCountChange={(n) => n !== r.review_count && upsertResource({ ...r, review_count: n })} />

      {reporting && <ReportDialog target="resource" targetId={r.id} onClose={() => setReporting(false)} />}
      {correcting && <CorrectionDialog resourceId={r.id} onClose={() => setCorrecting(false)} />}
    </article>
  );
}
