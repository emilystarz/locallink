import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Flag, Pencil, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useStore } from '../lib/store';
import { friendlyError } from '../lib/errors';
import { formatDate } from '../lib/format';
import type { Review } from '../lib/types';
import { Notice, RequireAuth } from './ui';
import { ReportDialog } from './Dialogs';

const EXPERIENCES = ['applied', 'participated', 'visited', 'other'] as const;

export default function Reviews({ resourceId, onCountChange }: { resourceId: string; onCountChange?: (n: number) => void }) {
  const { t, i18n } = useTranslation();
  const { session } = useStore();
  const uid = session?.user.id;
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [body, setBody] = useState('');
  const [experience, setExperience] = useState<Review['experience']>('applied');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const countCb = useRef(onCountChange);
  countCb.current = onCountChange;

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from('reviews')
      .select('id, resource_id, user_id, experience, body, hidden, created_at, updated_at, profiles(display_name)')
      .eq('resource_id', resourceId)
      .order('created_at', { ascending: false });
    if (error) {
      setLoadError(true);
      return;
    }
    const list = (data ?? []) as unknown as Review[];
    setReviews(list);
    countCb.current?.(list.filter((r) => !r.hidden).length);
  }, [resourceId]);

  useEffect(() => {
    setReviews(null);
    setEditing(false);
    setError(null);
    void load();
  }, [load]);

  const mine = reviews?.find((r) => r.user_id === uid) ?? null;

  function startEdit() {
    if (!mine) return;
    setBody(mine.body);
    setExperience(mine.experience);
    setEditing(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const payload = { body: body.trim(), experience };
    const { error } = mine
      ? await supabase.from('reviews').update(payload).eq('id', mine.id)
      : await supabase.from('reviews').insert({ ...payload, resource_id: resourceId });
    setBusy(false);
    if (error) {
      setError(friendlyError(error, t).message);
      return;
    }
    setBody('');
    setEditing(false);
    await load();
  }

  async function remove() {
    if (!supabase || !mine || !confirm(t('reviews.confirmDelete'))) return;
    const { error } = await supabase.from('reviews').delete().eq('id', mine.id);
    if (error) setError(friendlyError(error, t).message);
    else await load();
  }

  if (!supabase) return null;

  const showForm = !mine || editing;

  return (
    <section className="reviews" aria-labelledby="reviews-title">
      <h3 id="reviews-title">{t('reviews.title')}</h3>
      <p className="hint">{t('reviews.disclaimer')}</p>

      <RequireAuth action="actionReview">
        {showForm ? (
          <form className="form review-form" onSubmit={save}>
            <label htmlFor="review-exp" className="sr-only">{t('reviews.experience')}</label>
            <select id="review-exp" value={experience} onChange={(e) => setExperience(e.target.value as Review['experience'])}>
              {EXPERIENCES.map((x) => <option key={x} value={x}>{t(`reviews.exp_${x}`)}</option>)}
            </select>
            <label htmlFor="review-body" className="sr-only">{t('reviews.write')}</label>
            <textarea id="review-body" rows={3} required minLength={3} maxLength={2000} placeholder={t('reviews.placeholder')} value={body} onChange={(e) => setBody(e.target.value)} />
            {error && <Notice kind="error">{error}</Notice>}
            <div className="actions">
              {editing && <button type="button" className="btn btn--ghost" onClick={() => setEditing(false)}>{t('common.cancel')}</button>}
              <button type="submit" className="btn" disabled={busy || body.trim().length < 3}>{mine ? t('reviews.update') : t('reviews.post')}</button>
            </div>
          </form>
        ) : (
          error && <Notice kind="error">{error}</Notice>
        )}
      </RequireAuth>

      {loadError && <Notice kind="error">{t('errors.network')}</Notice>}
      {reviews === null && !loadError && <p className="muted">{t('common.loading')}</p>}
      {reviews && reviews.length === 0 && <p className="muted">{t('reviews.none')}</p>}
      <ul className="review-list">
        {reviews?.map((r) => (
          <li key={r.id} className={`review${r.hidden ? ' review--hidden' : ''}`}>
            <div className="review__head">
              <strong>{r.profiles?.display_name ?? t('detail.aMember')}</strong>
              <span className="badge badge--soft">{t('reviews.label')}</span>
              <span className="muted small">
                {t(`reviews.exp_${r.experience}`)} · {formatDate(r.created_at, i18n.language)}
                {r.updated_at !== r.created_at && new Date(r.updated_at).getTime() - new Date(r.created_at).getTime() > 2000 ? ` · ${t('reviews.edited')}` : ''}
              </span>
            </div>
            <p className="review__body" dir="auto">{r.body}</p>
            <div className="review__actions">
              {r.user_id === uid ? (
                <>
                  {!editing && <button type="button" className="link-btn" onClick={startEdit}><Pencil size={13} /> {t('detail.edit')}</button>}
                  <button type="button" className="link-btn link-btn--danger" onClick={() => void remove()}><Trash2 size={13} /> {t('reviews.delete')}</button>
                </>
              ) : (
                <button type="button" className="link-btn" onClick={() => setReporting(r.id)}><Flag size={13} /> {t('detail.report')}</button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {reporting && <ReportDialog target="review" targetId={reporting} onClose={() => setReporting(null)} />}
    </section>
  );
}
