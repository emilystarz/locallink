import { useTranslation } from 'react-i18next';
import { ExternalLink } from 'lucide-react';
import type { Resource } from '../lib/types';
import { formatMoney, hostOf, safeUrl } from '../lib/format';
import { useStore } from '../lib/store';
import { usePlaceQuery } from '../lib/mapData';
import { sourceByKey, ODBL_EXTRACT_PATH } from '../lib/sources';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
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

/** Documents, steps and process details (migration 005). Shown only when the record says something about them. */
export function DocumentsSection({ r }: { r: Resource }) {
  const { t } = useTranslation();
  const docs = r.required_documents ?? [];
  const steps = r.application_steps ?? [];
  if (!r.documents_status && !docs.length && !steps.length && !r.waiting_list && !r.appeal_info && !r.renewal_info) return null;
  const status = r.documents_status ?? 'unknown';
  return (
    <Section title={t('x.secDocuments')}>
      <Fact label={t('x.documents')}>
        {status === 'specified' && docs.length ? (
          <ul className="plain-list">
            {docs.map((d, i) => (
              <li key={i} lang={r.language} dir="auto">
                {d.name}
                {d.stage && <span className="muted small"> · {t(`x.stage_${d.stage}`)}</span>}
                {d.note && <div className="small">{d.note}</div>}
                {safeUrl(d.source_url) && <div className="small"><a href={safeUrl(d.source_url)!} target="_blank" rel="noopener noreferrer">{hostOf(d.source_url)}</a></div>}
              </li>
            ))}
          </ul>
        ) : (
          <span className={status === 'none_required' ? '' : 'muted'}>{t(`x.docs_${status}`)}</span>
        )}
        {r.document_rules && <div className="small" lang={r.language} dir="auto">{r.document_rules}</div>}
        <div className="muted small">{t('x.docsPrivacy')}</div>
      </Fact>
      {steps.length > 0 && (
        <Fact label={t('x.steps')}>
          <ol className="plain-list">{steps.map((s, i) => <li key={i} lang={r.language} dir="auto">{s}</li>)}</ol>
        </Fact>
      )}
      {r.waiting_list && <Fact label={t('x.waitingList')}><span lang={r.language} dir="auto">{r.waiting_list}</span></Fact>}
      {r.appeal_info && <Fact label={t('x.appeal')}><span lang={r.language} dir="auto">{r.appeal_info}</span></Fact>}
      {r.renewal_info && <Fact label={t('x.renewal')}><span lang={r.language} dir="auto">{r.renewal_info}</span></Fact>}
    </Section>
  );
}

/** Scholarship / grant details (migration 005). */
export function FundingSection({ r }: { r: Resource }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const covers = r.funding_covers ?? [];
  if (!r.award_text && r.award_min == null && r.award_max == null && !covers.length && !r.applicant_type && !r.selection_criteria && !r.next_cycle) return null;
  const cur = r.award_currency;
  const range =
    cur && (r.award_min != null || r.award_max != null)
      ? [r.award_min != null && formatMoney(Number(r.award_min), cur, lang), r.award_max != null && r.award_max !== r.award_min && formatMoney(Number(r.award_max), cur, lang)].filter(Boolean).join(' – ')
      : null;
  return (
    <Section title={t('x.secFunding')}>
      {r.applicant_type && r.applicant_type !== 'unknown' && <Fact label={t('x.applicant')}>{t(`x.applicant_${r.applicant_type}`)}</Fact>}
      <Fact label={t('x.award')}>
        {range ?? (r.award_text ? null : <span className="muted">{t('x.notSpecified')}</span>)}
        {r.award_text && <div lang={r.language} dir="auto">{r.award_text}</div>}
      </Fact>
      {covers.length > 0 && <Fact label={t('x.covers')}>{covers.map((c) => t(`x.cover_${c}`)).join(', ')}</Fact>}
      {(r.need_based || r.merit_based) && (
        <Fact label={t('x.basis')}>{[r.need_based && t('x.needBased'), r.merit_based && t('x.meritBased')].filter(Boolean).join(' · ')}</Fact>
      )}
      {r.selection_criteria && <Fact label={t('x.selection')}><span lang={r.language} dir="auto">{r.selection_criteria}</span></Fact>}
      {r.next_cycle && <Fact label={t('x.nextCycle')}><span lang={r.language} dir="auto">{r.next_cycle}</span></Fact>}
    </Section>
  );
}

/** Facility features, access and parent place (migration 005). */
export function FacilitySection({ r }: { r: Resource }) {
  const { t } = useTranslation();
  const { resources } = useStore();
  const feats = r.facility_features ?? [];
  const parentQ = usePlaceQuery(r.parent_id ? `id:${r.parent_id}` : null, (q) => q.eq('id', r.parent_id!), 1);
  const childQ = usePlaceQuery(r.listing_type === 'place' && 'parent_id' in r ? `parent:${r.id}` : null, (q) => q.eq('parent_id', r.id).eq('hidden', false), 50);
  const parent = r.parent_id ? resources.find((x) => x.id === r.parent_id) ?? parentQ.rows[0] ?? null : null;
  const children = [...resources.filter((x) => x.parent_id === r.id), ...childQ.rows];
  if (!feats.length && !r.location_note && !parent && !children.length && !r.seasonal_note && (!r.public_access || r.public_access === 'unknown')) return null;
  return (
    <Section title={t('x.secFacility')}>
      {feats.length > 0 && <Fact label={t('x.features')}>{feats.map((f) => t(`x.feat_${f}`)).join(', ')}</Fact>}
      {r.public_access && r.public_access !== 'unknown' && <Fact label={t('x.publicAccess')}>{t(`x.access_${r.public_access}`)}</Fact>}
      {r.location_note && <Fact label={t('x.whereExactly')}><span lang={r.language} dir="auto">{r.location_note}</span></Fact>}
      {r.seasonal_note && <Fact label={t('x.seasonal')}><span lang={r.language} dir="auto">{r.seasonal_note}</span></Fact>}
      {parent && <Fact label={t('x.partOf')}><a href={`#/resource/${parent.id}`} dir="auto">{parent.title}</a></Fact>}
      {children.length > 0 && (
        <Fact label={t('x.facilitiesHere')}>
          {children.map((c) => <div key={c.id}><a href={`#/resource/${c.id}`} dir="auto">{c.title}</a></div>)}
        </Fact>
      )}
    </Section>
  );
}

/** Where the record came from, under which licence, with the attribution the licence asks for. */
export function ProvenanceSection({ r }: { r: Resource }) {
  const { t } = useTranslation();
  if (!r.source_key && !r.source_license) return null;
  const src = r.source_key ? sourceByKey(r.source_key) : null;
  const odbl = /odbl|open database/i.test(r.source_license ?? src?.license ?? '');
  const extract = `${import.meta.env.BASE_URL}${ODBL_EXTRACT_PATH}`;
  return (
    <section className="fact-section provenance">
      <h3>{t('x.secProvenance')}</h3>
      <dl className="facts">
        {src && (
          <Fact label={t('x.dataset')}>
            <a href={src.url} target="_blank" rel="noopener noreferrer">{src.name} <ExternalLink size={12} aria-hidden /></a>
            <div className="muted small">{src.owner}</div>
          </Fact>
        )}
        <Fact label={t('x.licence')}>
          {src?.terms_url ? <a href={src.terms_url} target="_blank" rel="noopener noreferrer">{r.source_license ?? src.license}</a> : r.source_license}
        </Fact>
        {r.source_attribution && <Fact label={t('x.attribution')}><span dir="auto">{r.source_attribution}</span></Fact>}
        {odbl && (
          <Fact label={t('x.odbl')}>
            {t('x.odblNotice', { name: src?.name ?? r.source_key })}{' '}
            <a href={extract} download>{t('x.odblDownload')}</a>
          </Fact>
        )}
      </dl>
      <p className="small"><a href="#/sources">{t('x.allSources')}</a></p>
    </section>
  );
}
