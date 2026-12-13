import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Check, ExternalLink, Flag, ThumbsUp, Trash2 } from 'lucide-react';
import { useStore, usePublicResources } from '../lib/store';
import { usePlaceQuery } from '../lib/mapData';
import { supabase } from '../lib/supabase';
import { friendlyError } from '../lib/errors';
import { countryName, formatDate, hostOf, isClosed, safeUrl } from '../lib/format';
import { distanceKm } from '../lib/geo';
import type { NeedResponse } from '../lib/types';
import ResourceCard from '../components/ResourceCard';
import MapView from '../components/MapView';
import { ReportDialog } from '../components/Dialogs';
import { Field, Notice, RequireAuth } from '../components/ui';
import { CategoryTag } from '../components/Badges';

export default function NeedPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const { needs, mode, session, upsertNeed, removeNeed, displayNames, loadDisplayNames } = useStore();
  const resources = usePublicResources();
  const uid = session?.user.id;
  const need = needs.find((n) => n.id === id);
  const [supported, setSupported] = useState(false);
  const [responses, setResponses] = useState<NeedResponse[]>([]);
  const [body, setBody] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState<{ type: 'need' | 'need_response'; id: string } | null>(null);

  const load = useCallback(async () => {
    if (!supabase || !id) return;
    const { data } = await supabase.from('need_responses').select('id, need_id, user_id, body, link_url, hidden, created_at, profiles(display_name)').eq('need_id', id).order('created_at');
    setResponses((data ?? []) as unknown as NeedResponse[]);
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (need?.user_id) void loadDisplayNames([need.user_id]);
  }, [need?.user_id, loadDisplayNames]);

  useEffect(() => {
    if (!supabase || !uid || !id) return setSupported(false);
    supabase.from('need_supports').select('need_id').eq('need_id', id).eq('user_id', uid).maybeSingle().then(({ data }) => setSupported(Boolean(data)));
  }, [id, uid]);

  // places near the need (±0.5°, about 50 km) come from the database; other listings from the store
  const near = usePlaceQuery(need?.lat != null && need?.lng != null ? `near:${need.lat.toFixed(2)},${need.lng.toFixed(2)}` : null,
    (q) => {
      const box = q.gte('lat', need!.lat! - 0.5).lte('lat', need!.lat! + 0.5).gte('lng', need!.lng! - 0.7).lte('lng', need!.lng! + 0.7).eq('hidden', false);
      return need!.category ? box.eq('category', need!.category) : box;
    }, 300);
  const nearby = useMemo(() => {
    if (!need || need.lat == null || need.lng == null) return { list: [], sameCategory: false };
    const close = [...resources, ...near.rows]
      .filter((r) => r.lat != null && r.lng != null && !isClosed(r))
      .map((r) => ({ r, d: distanceKm(need.lat!, need.lng!, r.lat!, r.lng!) }))
      .filter((x) => x.d <= 50)
      .sort((a, b) => a.d - b.d);
    if (need.category) {
      const same = close.filter((x) => x.r.category === need.category);
      return { list: same.slice(0, 6), sameCategory: true };
    }
    return { list: close.slice(0, 6), sameCategory: false };
  }, [need, resources, near.rows]);

  if (!need) return <div className="page page--narrow"><p className="muted">{mode === 'loading' ? t('common.loading') : t('missing.notFound')}</p></div>;

  async function toggleSupport() {
    if (!supabase || !uid || !need) return;
    setError(null);
    const { error } = supported
      ? await supabase.from('need_supports').delete().eq('need_id', need.id).eq('user_id', uid)
      : await supabase.from('need_supports').insert({ need_id: need.id });
    if (error) return setError(friendlyError(error, t).message);
    setSupported(!supported);
    upsertNeed({ ...need, support_count: Math.max(0, need.support_count + (supported ? -1 : 1)) });
  }

  async function respond(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !need) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.from('need_responses').insert({ need_id: need.id, body: body.trim(), link_url: link.trim() || null });
    setBusy(false);
    if (error) return setError(friendlyError(error, t).message);
    setBody('');
    setLink('');
    upsertNeed({ ...need, response_count: need.response_count + 1 });
    await load();
  }

  async function deleteResponse(rid: string) {
    if (!supabase || !confirm(t('missing.confirmDelete'))) return;
    const { error } = await supabase.from('need_responses').delete().eq('id', rid);
    if (error) setError(friendlyError(error, t).message);
    else await load();
  }

  async function deleteNeed() {
    if (!supabase || !need || !confirm(t('missing.confirmDelete'))) return;
    const { error } = await supabase.from('community_needs').delete().eq('id', need.id);
    if (error) return setError(friendlyError(error, t).message);
    removeNeed(need.id);
    navigate('/missing');
  }

  return (
    <div className="page page--detail">
      <a className="link-btn detail__back" href="#/missing"><ArrowLeft size={15} className="flip-rtl" /> {t('missing.title')}</a>
      <div className="detail-layout">
        <article className="detail">
          {need.hidden && <Notice kind="warn">{t('detail.hiddenNotice')}</Notice>}
          <p className="muted small">{t(`missing.type_${need.need_type}`)}{need.category && <> · <CategoryTag category={need.category} /></>}</p>
          <h1 className="detail__title" lang={need.language} dir="auto">{need.title}</h1>
          <p className="muted">{[need.city, need.region, countryName(need.country_code, lang)].filter(Boolean).join(', ')} · {formatDate(need.created_at, lang)} · {t('detail.sentBy', { name: (need.user_id && displayNames[need.user_id]) || t('detail.aMember') })}</p>
          <p className="detail__desc" lang={need.language} dir="auto">{need.description}</p>
          <p className="small muted">{t('missing.supportCount', { count: need.support_count })}</p>
          <div className="detail__actions">
            {uid ? (
              <button type="button" className={`btn btn--small ${supported ? '' : 'btn--secondary'}`} aria-pressed={supported} onClick={() => void toggleSupport()}>
                {supported ? <Check size={14} /> : <ThumbsUp size={14} />} {supported ? t('missing.supported') : t('missing.support')}
              </button>
            ) : null}
            {supabase && <button type="button" className="btn btn--small btn--ghost" onClick={() => setReporting({ type: 'need', id: need.id })}><Flag size={14} /> {t('detail.report')}</button>}
            {uid && need.user_id === uid && <button type="button" className="btn btn--small btn--ghost" onClick={() => void deleteNeed()}><Trash2 size={14} /> {t('missing.delete')}</button>}
          </div>
          {error && <Notice kind="error">{error}</Notice>}

          <section>
            <h2>{t('missing.nearby')}</h2>
            {nearby.list.length === 0 ? (
              <p className="muted">{nearby.sameCategory ? t('missing.nearbyNone') : t('missing.nearbyNoneAny')} <a href="#/contribute">{t('missing.contributeOne')}</a></p>
            ) : (
              <div className="card-list">{nearby.list.map(({ r, d }) => <ResourceCard key={r.id} resource={r} distanceKm={d} href={`#/resource/${r.id}`} />)}</div>
            )}
          </section>

          <section className="reviews">
            <h2>{t('missing.responses')}</h2>
            {responses.length === 0 && <p className="muted">{t('missing.noResponses')}</p>}
            <ul className="review-list">
              {responses.map((r) => (
                <li key={r.id} className="review">
                  <div className="review__head">
                    <strong>{r.profiles?.display_name ?? t('detail.aMember')}</strong>
                    <span className="muted small">{formatDate(r.created_at, lang)}</span>
                  </div>
                  <p className="review__body" dir="auto">{r.body}</p>
                  {safeUrl(r.link_url) && <a className="small" href={safeUrl(r.link_url)!} target="_blank" rel="noopener noreferrer nofollow ugc">{hostOf(r.link_url)} <ExternalLink size={11} aria-hidden /></a>}
                  <div className="review__actions">
                    {r.user_id === uid ? (
                      <button type="button" className="link-btn link-btn--danger" onClick={() => void deleteResponse(r.id)}><Trash2 size={13} /> {t('missing.delete')}</button>
                    ) : (
                      supabase && <button type="button" className="link-btn" onClick={() => setReporting({ type: 'need_response', id: r.id })}><Flag size={13} /> {t('detail.report')}</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <RequireAuth action="actionRespond">
              <form className="form" onSubmit={respond}>
                <Field label={t('missing.respond')} htmlFor="resp-body">
                  <textarea id="resp-body" rows={3} required minLength={3} maxLength={1500} placeholder={t('missing.respondPlaceholder')} value={body} onChange={(e) => setBody(e.target.value)} />
                </Field>
                <Field label={t('missing.link')} htmlFor="resp-link">
                  <input id="resp-link" type="url" inputMode="url" placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} />
                </Field>
                <div className="actions"><button type="submit" className="btn" disabled={busy || body.trim().length < 3}>{t('missing.post')}</button></div>
              </form>
            </RequireAuth>
          </section>
        </article>
        {need.lat != null && need.lng != null && (
          <aside className="detail-map">
            <MapView key={need.id} markers={[{ id: need.id, lat: need.lat, lng: need.lng, color: '#b45309', title: need.title }]} cluster={false} initialCenter={[need.lat, need.lng]} initialZoom={12} className="map map--small" ariaLabel={need.title} />
            <p className="hint">{t('missing.approx')}</p>
          </aside>
        )}
      </div>
      {reporting && <ReportDialog target={reporting.type} targetId={reporting.id} onClose={() => setReporting(null)} />}
    </div>
  );
}
