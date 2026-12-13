import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Check, ExternalLink, Flag, Link2, Pencil, PenLine, ThumbsUp, TriangleAlert } from 'lucide-react';
import { kindOf, type Evidence, type Resource } from '../lib/types';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { friendlyError } from '../lib/errors';
import { countryName, deadlinePassed, formatDate, formatMoney, hostOf, isClosed, languageName, placeLine, safeUrl } from '../lib/format';
import { applicationStatus, isExpired } from '../lib/opportunity';
import { CategoryTag, SourceBadge, StatusBadge } from './Badges';
import Reviews from './Reviews';
import { CorrectionDialog, ReportDialog } from './Dialogs';
import { Notice } from './ui';
import { DocumentsSection, FacilitySection, FundingSection, ProvenanceSection } from './DetailExtras';

function FactSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="fact-section">
      <h3>{title}</h3>
      <dl className="facts">{children}</dl>
    </section>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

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
  const appStatus = applicationStatus(r);
  const kind = r.listing_type ?? kindOf(r.category);
  const isOpp = kind === 'opportunity';
  const urgent = ['support_service', 'crisis_helpline', 'family_violence_support', 'mental_health_service', 'substance_use_support'].includes(r.category);
  const audiences = (r.audiences ?? []).map((a) => t(`audience.${a}`)).join(', ');
  const recurrence = r.recurrence && r.recurrence !== 'unknown' ? t(`recurrence.${r.recurrence}`) : null;
  const locationFact = r.location_confidential ? (
    <span>{t('svc.confidentialLocation')}</span>
  ) : r.mode === 'remote' ? null : (
    <>
      {placeLine(r, lang) || np}
      {r.address_public && <div lang={r.language} dir="auto">{r.address_public}</div>}
      {r.postal_code && <div>{r.postal_code}</div>}
      {r.lat != null && <div className="muted small">{t(`precision.${r.location_precision}`)}</div>}
    </>
  );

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
        {isExpired(r) && <span className="badge badge--expired">{t('opp.expired')}</span>}
      </div>
      <p className="hint">{t(`status.${r.verification_status}_help`)}</p>

      {urgent && (
        <Notice kind="warn">
          <TriangleAlert size={16} aria-hidden /> {t('detail.emergency')}
        </Notice>
      )}

      {r.language && !lang.startsWith(r.language) && (
        <p className="hint">{t('detail.originalLanguage', { language: languageName(r.language, lang) })}</p>
      )}

      <p className="detail__desc" lang={r.language} dir="auto">{r.description}</p>

      <FactSection title={t('opp.secOverview')}>
        {org && <Fact label={t('detail.organization')}><a href={`#/org/${org.id}`}>{org.name}</a></Fact>}
        <Fact label={t('opp.type')}>{t(`category.${r.category}`)}{r.subcategory && <span lang={r.language} dir="auto"> · {r.subcategory}</span>}</Fact>
        {isOpp && <Fact label={t('opp.subjects')}>{r.subjects.length ? r.subjects.map((x) => t(`subject.${x}`, { defaultValue: x })).join(', ') : np}</Fact>}
        {(recurrence || !isOpp) && <Fact label={t('svc.recurrence')}>{recurrence ?? np}</Fact>}
        {(audiences || !isOpp) && <Fact label={t('svc.audience')}>{audiences || np}</Fact>}
      </FactSection>

      {!isOpp && (
        <>
          {kind === 'event' && (
            <FactSection title={t('svc.secEvent')}>
              <Fact label={t('svc.eventDate')}>
                {r.event_date ? [formatDate(r.event_date, lang), r.event_end && r.event_end !== r.event_date && formatDate(r.event_end, lang)].filter(Boolean).join(' – ') : np}
              </Fact>
            </FactSection>
          )}
          <FactSection title={t('svc.secWho')}>
            <Fact label={t('detail.ages')}>{ages ?? <span className="muted">{t('opp.noAgeRestriction')}</span>}</Fact>
            <Fact label={t('detail.eligibility')}><span lang={r.language} dir="auto">{r.eligibility || t('detail.notProvided')}</span></Fact>
            {r.access_requirements && <Fact label={t('svc.requirements')}><span lang={r.language} dir="auto">{r.access_requirements}</span></Fact>}
            <Fact label={t('detail.cost')}>{cost}</Fact>
          </FactSection>
          <FactSection title={t('svc.secAccess')}>
            <Fact label={t('svc.howToAccess')}>
              {(r.access_methods ?? []).length ? (r.access_methods ?? []).map((a) => t(`access.${a}`)).join(', ') : t(`mode.${r.mode}`)}
            </Fact>
            {r.mode !== 'remote' && <Fact label={t('detail.location')}>{locationFact}</Fact>}
            <Fact label={t('svc.serviceArea')}>
              {r.service_area ? <span lang={r.language} dir="auto">{r.service_area}</span> : r.coverage_level && r.coverage_level !== 'unknown' ? t(`coverage.${r.coverage_level}`) : r.mode === 'remote' ? <span className="muted">{t('opp.remoteNotGlobal')}</span> : np}
              {r.eligible_countries.length > 0 && <div>{r.eligible_countries.map((c) => countryName(c, lang)).join(', ')}</div>}
            </Fact>
            <Fact label={t('svc.hours')}>
              {r.open_24_7 ? t('svc.open247') : r.hours_text ? <span lang={r.language} dir="auto">{r.hours_text}</span> : np}
            </Fact>
            <Fact label={t('svc.appointment')}>{r.appointment && r.appointment !== 'unknown' ? t(`appointment.${r.appointment}`) : np}</Fact>
            <Fact label={t('svc.accessibility')}>
              {r.accessibility && r.accessibility !== 'unknown' ? t(`accessibility.${r.accessibility}`) : np}
              {r.accessibility_text && <div lang={r.language} dir="auto">{r.accessibility_text}</div>}
            </Fact>
            {(r.languages_served ?? []).length > 0 && <Fact label={t('svc.languages')}>{(r.languages_served ?? []).map((l) => languageName(l, lang)).join(', ')}</Fact>}
            <Fact label={t('detail.availability')}>{isClosed(r) && r.availability !== 'closed' && !String(r.availability).includes('closed') ? t('detail.closed') : t(`availability.${r.availability}`)}</Fact>
          </FactSection>
        </>
      )}

      {isOpp && (<>
      <FactSection title={t('opp.secEligibility')}>
        <Fact label={t('detail.ages')}>{ages ?? <span className="muted">{t('opp.noAgeRestriction')}</span>}</Fact>
        <Fact label={t('opp.grades')}>{r.grade_min != null || r.grade_max != null ? t('opp.gradesLong', { min: r.grade_min ?? '…', max: r.grade_max ?? '…' }) : np}</Fact>
        <Fact label={t('detail.education')}>
          {r.education_levels.length ? r.education_levels.map((e) => t(`education.${e}`)).join(', ') : np}
          {r.education_text && <div lang={r.language} dir="auto">{r.education_text}</div>}
        </Fact>
        <Fact label={t('opp.whoCanApply')}>
          {t(`scope.${r.eligibility_scope}`)}
          {r.eligible_countries.length > 0 && <div>{r.eligible_countries.map((c) => countryName(c, lang)).join(', ')}</div>}
          {r.international_applicants !== 'unknown' && <div className="muted small">{t(`opp.intl_${r.international_applicants}`)}</div>}
        </Fact>
        {r.residency_requirements && <Fact label={t('opp.residency')}><span lang={r.language} dir="auto">{r.residency_requirements}</span></Fact>}
        {r.academic_requirements && <Fact label={t('opp.academic')}><span lang={r.language} dir="auto">{r.academic_requirements}</span></Fact>}
        {r.experience_requirements && <Fact label={t('opp.experience')}><span lang={r.language} dir="auto">{r.experience_requirements}</span></Fact>}
        <Fact label={t('detail.eligibility')}><span lang={r.language} dir="auto">{r.eligibility || t('detail.notProvided')}</span></Fact>
      </FactSection>

      <FactSection title={t('opp.secFormat')}>
        <Fact label={t('detail.format')}>
          {t(`mode.${r.mode}`)}
          {r.mode === 'remote' && <div className="muted small">{r.eligibility_scope === 'worldwide' ? t('scope.worldwide') : t('opp.remoteNotGlobal')}</div>}
        </Fact>
        {r.mode !== 'remote' && <Fact label={t('detail.location')}>{locationFact}</Fact>}
        {r.mode === 'remote' && r.country_code && <Fact label={t('opp.organizerBased')}>{placeLine(r, lang)}</Fact>}
        <Fact label={t('opp.travel')}>{r.travel_required === 'unknown' ? np : t(`common.${r.travel_required}`)}</Fact>
      </FactSection>

      <FactSection title={t('opp.secMoney')}>
        <Fact label={t('opp.compensation')}>
          {t(`comp.${r.compensation}`)}
          {r.compensation_amount != null && r.compensation_currency && (
            <> · {formatMoney(Number(r.compensation_amount), r.compensation_currency, lang)}{r.compensation_period ? ` ${t(`period.${r.compensation_period}`)}` : ''}</>
          )}
        </Fact>
        <Fact label={t('opp.participationCost')}>{cost}</Fact>
        <Fact label={t('opp.applicationFee')}>
          {t(`appFee.${r.application_fee}`)}
          {r.application_fee_amount != null && r.application_fee_currency && <> · {formatMoney(Number(r.application_fee_amount), r.application_fee_currency, lang)}</>}
        </Fact>
        <Fact label={t('opp.funding')}>{r.funding_available === 'unknown' ? np : t(`common.${r.funding_available}`)}</Fact>
      </FactSection>

      <FactSection title={t('opp.secDates')}>
        <Fact label={t('opp.applicationStatus')}><span className={`pill pill--status-${appStatus}`}>{t(`appStatus.${appStatus}`)}</span></Fact>
        {r.application_opens && <Fact label={t('opp.opens')}>{formatDate(r.application_opens, lang)}</Fact>}
        <Fact label={t('detail.deadline')}>
          {r.deadline ? <>{formatDate(r.deadline, lang)}{deadlinePassed(r) && <span className="pill pill--muted"> {t('detail.deadlinePassed')}</span>}</> : np}
        </Fact>
        <Fact label={t('opp.programDates')}>
          {r.program_start || r.program_end ? [r.program_start && formatDate(r.program_start, lang), r.program_end && formatDate(r.program_end, lang)].filter(Boolean).join(' – ') : np}
        </Fact>
        <Fact label={t('opp.duration')}>{r.duration_text ? <span lang={r.language} dir="auto">{r.duration_text}</span> : np}</Fact>
        <Fact label={t('opp.timeCommitment')}>
          {t(`time.${r.time_commitment}`)}{r.hours_per_week != null && <> · {t('opp.hoursPerWeek', { n: r.hours_per_week })}</>}
        </Fact>
        <Fact label={t('detail.availability')}>{isClosed(r) && r.availability !== 'closed' ? t('detail.closed') : t(`availability.${r.availability}`)}</Fact>
      </FactSection>
      </>)}

      {isOpp && <FundingSection r={r} />}
      <DocumentsSection r={r} />
      {(kind === 'place' || kind === 'service') && <FacilitySection r={r} />}

      <FactSection title={t('opp.secLinks')}>
        {safeUrl(r.application_url) && (
          <Fact label={t('opp.apply')}><a href={safeUrl(r.application_url)!} target="_blank" rel={relLinks}>{hostOf(r.application_url)} <ExternalLink size={12} aria-hidden /></a></Fact>
        )}
        {website && <Fact label={t('detail.website')}><a href={website} target="_blank" rel={relLinks}>{hostOf(website)} <ExternalLink size={12} aria-hidden /></a></Fact>}
        <Fact label={t('detail.source')}>{source ? <a href={source} target="_blank" rel={relLinks}>{hostOf(source)} <ExternalLink size={12} aria-hidden /></a> : np}</Fact>
        {r.additional_sources.filter((u) => safeUrl(u)).length > 0 && (
          <Fact label={t('opp.moreSources')}>
            {r.additional_sources.map((u) => safeUrl(u)).filter(Boolean).map((u) => (
              <div key={u}><a href={u!} target="_blank" rel={relLinks}>{hostOf(u)} <ExternalLink size={12} aria-hidden /></a></div>
            ))}
          </Fact>
        )}
        {(r.contact_email || r.contact_phone) && (
          <Fact label={t('detail.contact')}>
            {r.contact_phone && <div><a href={`tel:${r.contact_phone.replace(/[^+\d]/g, '')}`}>{r.contact_phone}</a></div>}
            {r.contact_email && <div><a href={`mailto:${r.contact_email}`}>{r.contact_email}</a></div>}
          </Fact>
        )}
      </FactSection>

      <FactSection title={t('opp.secRecord')}>
        {r.details && <Fact label={t('detail.details')}><span lang={r.language} dir="auto">{r.details}</span></Fact>}
        {r.verification_note && <Fact label={t('opp.notVerified')}><span lang="en" dir="auto">{r.verification_note}</span></Fact>}
        <Fact label={t('detail.lastChecked')}>{r.last_checked_at ? formatDate(r.last_checked_at, lang) : <span className="muted">{t('detail.neverChecked')}</span>}</Fact>
        <Fact label={t('detail.added')}>
          {formatDate(r.created_at, lang)}
          {peopleSent && <div className="muted small">{t('detail.sentBy', { name: (r.submitted_by && displayNames[r.submitted_by]) || t('detail.aMember') })}</div>}
        </Fact>
      </FactSection>

      <ProvenanceSection r={r} />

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
                {e.status_set === 'expired' ? <span className="badge badge--expired">{t('opp.expired')}</span> : <StatusBadge status={e.status_set} />}{' '}
                <span className="muted small">{formatDate(e.checked_at ?? e.created_at, lang)}</span>
                {e.source_kind && <span className="muted small"> · {t(`evidence.${e.source_kind}`)}</span>}
                {e.checklist && Object.keys(e.checklist).length > 0 ? (
                  <ul className="evidence-levels small">
                    {Object.entries(e.checklist).map(([k, v]) => (
                      <li key={k}><span>{t(`evidence.f_${k}`, { defaultValue: k.replace(/_/g, ' ') })}</span>: <span className={`lvl lvl--${v}`}>{t(`evidence.lvl_${v === 'unconfirmed' ? 'unknown' : v}`)}</span></li>
                    ))}
                  </ul>
                ) : (e.checked_fields ?? []).length > 0 && <div className="small">{t('evidence.checked')}: {(e.checked_fields ?? []).map((c) => t(`evidence.f_${c}`, { defaultValue: c })).join(', ')}</div>}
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
