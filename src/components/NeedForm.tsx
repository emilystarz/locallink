import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '../lib/supabase';
import { useStore } from '../lib/store';
import { friendlyError } from '../lib/errors';
import { sortedCountries } from '../lib/format';
import { CATEGORIES, NEED_TYPES, type CommunityNeed, type NeedType } from '../lib/types';
import { LANGUAGES } from '../i18n';
import LocationPicker from './LocationPicker';
import { Field, Notice, RequireAuth } from './ui';

export default function NeedForm() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { upsertNeed } = useStore();
  const [f, setF] = useState({ need_type: 'missing_resource' as NeedType, title: '', description: '', category: '', country_code: '', city: '', region: '', language: i18n.language.slice(0, 2) });
  const [loc, setLoc] = useState<{ lat: number | null; lng: number | null }>({ lat: null, lng: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const upd = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { data, error } = await supabase
      .from('community_needs')
      .insert({ ...f, category: f.category || null, region: f.region.trim() || null, city: f.city.trim(), title: f.title.trim(), description: f.description.trim(), lat: loc.lat, lng: loc.lng })
      .select('*')
      .single();
    setBusy(false);
    if (error) {
      setError(friendlyError(error, t).message);
      return;
    }
    upsertNeed(data as CommunityNeed);
    navigate(`/needs/${(data as CommunityNeed).id}`);
  }

  return (
    <RequireAuth action="actionNeed">
      <form className="form" onSubmit={submit}>
        <Field label={t('missing.type')} htmlFor="need-type" required>
          <select id="need-type" value={f.need_type} onChange={upd('need_type')}>
            {NEED_TYPES.map((x) => <option key={x} value={x}>{t(`missing.type_${x}`)}</option>)}
          </select>
        </Field>
        <Field label={t('contribute.needTitle')} htmlFor="need-title" required>
          <input id="need-title" required minLength={4} maxLength={160} value={f.title} onChange={upd('title')} />
        </Field>
        <Field label={t('contribute.needDescription')} htmlFor="need-desc" required hint={t('contribute.privacy')}>
          <textarea id="need-desc" required minLength={20} maxLength={3000} rows={5} value={f.description} onChange={upd('description')} />
        </Field>
        <Field label={t('contribute.needCategory')} htmlFor="need-cat">
          <select id="need-cat" value={f.category} onChange={upd('category')}>
            <option value="">—</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{t(`category.${c}`)}</option>)}
          </select>
        </Field>
        <div className="grid-2">
          <Field label={t('contribute.country')} htmlFor="need-country" required>
            <select id="need-country" required value={f.country_code} onChange={upd('country_code')}>
              <option value="">{t('contribute.chooseCountry')}</option>
              {sortedCountries(i18n.language).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </Field>
          <Field label={t('contribute.city')} htmlFor="need-city" required>
            <input id="need-city" required maxLength={120} value={f.city} onChange={upd('city')} />
          </Field>
        </div>
        <Field label={t('contribute.region')} htmlFor="need-region">
          <input id="need-region" maxLength={120} value={f.region} onChange={upd('region')} />
        </Field>
        <Field label={t('contribute.mapLocation')} hint={t('contribute.needLocationHelp')}>
          <LocationPicker
            value={loc}
            onChange={setLoc}
            color="#b45309"
            onPlace={(p) => setF((s) => ({ ...s, city: s.city || p.city || '', region: s.region || p.region || '', country_code: s.country_code || p.countryCode || '' }))}
          />
        </Field>
        <Field label={t('contribute.language')} htmlFor="need-lang">
          <select id="need-lang" value={f.language} onChange={upd('language')}>
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            <option value="other">…</option>
          </select>
        </Field>
        {error && <Notice kind="error">{error}</Notice>}
        <div className="actions">
          <button type="submit" className="btn" disabled={busy}>{busy ? t('contribute.submitting') : t('contribute.submit')}</button>
        </div>
      </form>
    </RequireAuth>
  );
}
