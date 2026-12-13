import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ExternalLink, Flag, Pencil, Plus } from 'lucide-react';
import { useStore, usePublicResources } from '../lib/store';
import { usePlaceQuery } from '../lib/mapData';
import { supabase } from '../lib/supabase';
import MapView from '../components/MapView';
import ResourceCard from '../components/ResourceCard';
import { Labels } from '../components/Badges';
import { ReportDialog } from '../components/Dialogs';
import { Notice } from '../components/ui';
import { formatDate, hostOf, placeLine, safeUrl } from '../lib/format';

export default function OrganizationPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { organizations, mode, session, displayNames, loadDisplayNames } = useStore();
  const resources = usePublicResources();
  const [reporting, setReporting] = useState(false);
  const o = organizations.find((x) => x.id === id);

  useEffect(() => {
    if (o?.submitted_by) void loadDisplayNames([o.submitted_by]);
  }, [o?.submitted_by, loadDisplayNames]);

  const orgPlaces = usePlaceQuery(id ? `org:${id}` : null, (q) => q.eq('organization_id', id!).eq('hidden', false).order('title'), 300);
  const linked = useMemo(() => [...resources.filter((r) => r.organization_id === id), ...orgPlaces.rows.filter((r) => !r.hidden)], [resources, id, orgPlaces.rows]);
  const events = linked.filter((r) => r.category === 'event');
  const volunteer = linked.filter((r) => r.category === 'volunteering');
  const other = linked.filter((r) => r.category !== 'event' && r.category !== 'volunteering');

  if (!o) return <div className="page page--narrow"><p className="muted">{mode === 'loading' ? t('common.loading') : t('community.notFound')}</p></div>;

  const website = safeUrl(o.website_url);
  const source = safeUrl(o.source_url);
  const rel = o.source_type === 'people_sent' ? 'noopener noreferrer nofollow ugc' : 'noopener noreferrer';

  const section = (title: string, list: typeof linked) =>
    list.length > 0 && (
      <section>
        <h2 className="results-title">{title}</h2>
        <div className="card-grid">{list.map((r) => <ResourceCard key={r.id} resource={r} href={`#/resource/${r.id}`} />)}</div>
      </section>
    );

  return (
    <div className="page page--detail">
      <a className="link-btn detail__back" href="#/community"><ArrowLeft size={15} className="flip-rtl" /> {t('nav.community')}</a>
      <div className="detail-layout">
        <article className="detail">
          {o.hidden && <Notice kind="warn">{t('detail.hiddenNotice')}</Notice>}
          <Labels source={o.source_type} status={o.verification_status} />
          <h1 className="detail__title" lang={o.language} dir="auto">{o.name}</h1>
          <p className="muted">{placeLine(o, lang)}</p>
          {o.description && <p className="detail__desc" lang={o.language} dir="auto">{o.description}</p>}
          <dl className="facts">
            {o.services.length > 0 && (
              <>
                <dt>{t('community.services')}</dt>
                <dd><ul className="plain-list">{o.services.map((s) => <li key={s} lang={o.language} dir="auto">{s}</li>)}</ul></dd>
              </>
            )}
            {o.get_involved && (
              <>
                <dt>{t('community.getInvolved')}</dt>
                <dd lang={o.language} dir="auto">{o.get_involved}</dd>
              </>
            )}
            {o.address_public && (
              <>
                <dt>{t('detail.location')}</dt>
                <dd>{o.address_public}</dd>
              </>
            )}
            {website && (
              <>
                <dt>{t('detail.website')}</dt>
                <dd><a href={website} target="_blank" rel={rel}>{hostOf(website)} <ExternalLink size={12} aria-hidden /></a></dd>
              </>
            )}
            {source && source !== website && (
              <>
                <dt>{t('detail.source')}</dt>
                <dd><a href={source} target="_blank" rel={rel}>{hostOf(source)} <ExternalLink size={12} aria-hidden /></a></dd>
              </>
            )}
            {(o.contact_email || o.contact_phone) && (
              <>
                <dt>{t('detail.contact')}</dt>
                <dd>
                  {o.contact_phone && <div><a href={`tel:${o.contact_phone.replace(/[^+\d]/g, '')}`}>{o.contact_phone}</a></div>}
                  {o.contact_email && <div><a href={`mailto:${o.contact_email}`}>{o.contact_email}</a></div>}
                </dd>
              </>
            )}
            <dt>{t('detail.lastChecked')}</dt>
            <dd>{o.last_checked_at ? formatDate(o.last_checked_at, lang) : <span className="muted">{t('detail.neverChecked')}</span>}</dd>
            {o.source_type === 'people_sent' && (
              <>
                <dt>{t('detail.added')}</dt>
                <dd>{formatDate(o.created_at, lang)} · {t('detail.sentBy', { name: (o.submitted_by && displayNames[o.submitted_by]) || t('detail.aMember') })}</dd>
              </>
            )}
          </dl>
          <div className="detail__actions">
            <a className="btn btn--small btn--secondary" href={`#/contribute?org=${o.id}`}><Plus size={14} /> {t('community.addOpportunity')}</a>
            {supabase && <button type="button" className="btn btn--small btn--ghost" onClick={() => setReporting(true)}><Flag size={14} /> {t('detail.report')}</button>}
            {session && o.submitted_by === session.user.id && <a className="btn btn--small btn--ghost" href={`#/contribute?type=organization&edit=${o.id}`}><Pencil size={14} /> {t('detail.edit')}</a>}
          </div>
        </article>
        {o.lat != null && o.lng != null && (
          <aside className="detail-map">
            <MapView key={o.id} markers={[{ id: o.id, lat: o.lat, lng: o.lng, color: '#0f766e', title: o.name, hollow: o.source_type === 'people_sent' }]} cluster={false} initialCenter={[o.lat, o.lng]} initialZoom={12} className="map map--small" ariaLabel={o.name} />
          </aside>
        )}
      </div>

      <h2>{t('community.opportunities')}</h2>
      {linked.length === 0 && <p className="muted">{t('community.noLinked')}</p>}
      {section(t('community.events'), events)}
      {section(t('community.volunteer'), volunteer)}
      {section(t('community.other'), other)}
      {reporting && <ReportDialog target="organization" targetId={o.id} onClose={() => setReporting(false)} />}
    </div>
  );
}
