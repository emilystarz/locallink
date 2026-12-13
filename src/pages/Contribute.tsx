import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Building2, Lightbulb } from 'lucide-react';
import { supabase, isConfigured } from '../lib/supabase';
import { useStore } from '../lib/store';
import { friendlyError, type FriendlyError } from '../lib/errors';
import { currencyCodes, sortedCountries } from '../lib/format';
import { CATEGORIES, EDUCATION_LEVELS, type Category, type EducationLevel, type Organization, type Resource } from '../lib/types';
import { CATEGORY_META, CategoryIcon } from '../lib/categories';
import { LANGUAGES } from '../i18n';
import LocationPicker from '../components/LocationPicker';
import NeedForm from '../components/NeedForm';
import { Field, Notice, RequireAuth } from '../components/ui';
import type { Place } from '../lib/geo';

type Kind = Category | 'organization' | 'need';

const emptyResource = {
  title: '', description: '', organization_id: '', country_code: '', region: '', city: '', postal_code: '', address_public: '',
  mode: 'in_person', eligibility: '', min_age: '', max_age: '', education_levels: [] as EducationLevel[], cost_type: 'unknown',
  cost_amount: '', cost_currency: '', deadline: '', availability: 'open', website_url: '', contact_email: '', contact_phone: '', details: '', language: 'en',
};
const emptyOrg = {
  name: '', description: '', services: '', get_involved: '', website_url: '', contact_email: '', contact_phone: '',
  address_public: '', city: '', region: '', postal_code: '', country_code: '', language: 'en',
};

export default function Contribute() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { resources, organizations, session, upsertResource, upsertOrganization, mode: dataMode } = useStore();
  const editId = params.get('edit');
  const initialKind = (params.get('type') as Kind) || (params.get('org') ? 'volunteering' : 'volunteering');
  const [kind, setKind] = useState<Kind>(initialKind);
  const [r, setR] = useState({ ...emptyResource, organization_id: params.get('org') ?? '', language: lang.slice(0, 2) });
  const [o, setO] = useState({ ...emptyOrg, language: lang.slice(0, 2) });
  const [loc, setLoc] = useState<{ lat: number | null; lng: number | null }>({ lat: null, lng: null });
  const [addressOk, setAddressOk] = useState(false);
  const [contactOk, setContactOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<FriendlyError | null>(null);
  const [editBlocked, setEditBlocked] = useState(false);

  const countries = useMemo(() => sortedCountries(lang), [lang]);
  const currencies = useMemo(() => currencyCodes(), []);
  const isOrg = kind === 'organization';
  const isNeed = kind === 'need';

  // Load an existing listing for editing (owners only; the database enforces this too).
  useEffect(() => {
    if (!editId) return;
    const uid = session?.user.id;
    if (params.get('type') === 'organization') {
      const org = organizations.find((x) => x.id === editId);
      if (!org) return;
      if (org.submitted_by !== uid) return setEditBlocked(true);
      setKind('organization');
      setO({
        name: org.name, description: org.description ?? '', services: org.services.join(', '), get_involved: org.get_involved ?? '', website_url: org.website_url ?? '',
        contact_email: org.contact_email ?? '', contact_phone: org.contact_phone ?? '', address_public: org.address_public ?? '', city: org.city ?? '', region: org.region ?? '',
        postal_code: org.postal_code ?? '', country_code: org.country_code ?? '', language: org.language,
      });
      setLoc({ lat: org.lat, lng: org.lng });
      setAddressOk(Boolean(org.address_public));
      setContactOk(Boolean(org.contact_email || org.contact_phone));
      return;
    }
    const res = resources.find((x) => x.id === editId);
    if (!res) return;
    if (res.submitted_by !== uid) return setEditBlocked(true);
    setKind(res.category);
    setR({
      title: res.title, description: res.description, organization_id: res.organization_id ?? '', country_code: res.country_code ?? '', region: res.region ?? '', city: res.city ?? '',
      postal_code: res.postal_code ?? '', address_public: res.address_public ?? '', mode: res.mode, eligibility: res.eligibility ?? '', min_age: res.min_age?.toString() ?? '',
      max_age: res.max_age?.toString() ?? '', education_levels: res.education_levels, cost_type: res.cost_type, cost_amount: res.cost_amount?.toString() ?? '',
      cost_currency: res.cost_currency ?? '', deadline: res.deadline ?? '', availability: res.availability, website_url: res.website_url ?? res.source_url ?? '',
      contact_email: res.contact_email ?? '', contact_phone: res.contact_phone ?? '', details: res.details ?? '', language: res.language,
    });
    setLoc({ lat: res.lat, lng: res.lng });
    setAddressOk(Boolean(res.address_public));
    setContactOk(Boolean(res.contact_email || res.contact_phone));
  }, [editId, resources, organizations, session, params]);

  const ur = (k: keyof typeof r) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setR((s) => ({ ...s, [k]: e.target.value }));
  const uo = (k: keyof typeof o) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setO((s) => ({ ...s, [k]: e.target.value }));

  function fillFromPlace(p: Place) {
    if (isOrg) setO((s) => ({ ...s, city: s.city || p.city || '', region: s.region || p.region || '', postal_code: s.postal_code || p.postcode || '', country_code: s.country_code || p.countryCode || '' }));
    else setR((s) => ({ ...s, city: s.city || p.city || '', region: s.region || p.region || '', postal_code: s.postal_code || p.postcode || '', country_code: s.country_code || p.countryCode || '' }));
  }

  const orgOptions = useMemo(
    () => organizations.filter((x) => !x.hidden && (!r.country_code || x.country_code === r.country_code || x.id === r.organization_id)).sort((a, b) => a.name.localeCompare(b.name, lang)),
    [organizations, r.country_code, r.organization_id, lang],
  );

  const contactGiven = isOrg ? Boolean(o.contact_email || o.contact_phone) : Boolean(r.contact_email || r.contact_phone);
  const addressGiven = isOrg ? Boolean(o.address_public.trim()) : Boolean(r.address_public.trim());

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setErr(null);
    setBusy(true);
    const n = (v: string) => (v.trim() === '' ? null : v.trim());
    const precision = addressGiven ? 'exact' : 'approximate';
    try {
      if (isOrg) {
        const payload = {
          name: o.name.trim(), description: o.description.trim(), services: o.services.split(',').map((s) => s.trim()).filter(Boolean),
          get_involved: n(o.get_involved), website_url: n(o.website_url), contact_email: n(o.contact_email), contact_phone: n(o.contact_phone),
          address_public: n(o.address_public), city: n(o.city), region: n(o.region), postal_code: n(o.postal_code), country_code: o.country_code || null,
          lat: loc.lat, lng: loc.lng, location_precision: precision, language: o.language,
        };
        const q = editId ? supabase.from('organizations').update(payload).eq('id', editId) : supabase.from('organizations').insert(payload);
        const { data, error } = await q.select('*').single();
        if (error) throw error;
        upsertOrganization(data as Organization);
        navigate(`/org/${(data as Organization).id}`);
      } else {
        const remoteNoPin = r.mode === 'remote' && loc.lat == null;
        const payload = {
          title: r.title.trim(), description: r.description.trim(), category: kind as Category, organization_id: r.organization_id || null,
          country_code: r.country_code || null, region: n(r.region), city: n(r.city), postal_code: n(r.postal_code), address_public: n(r.address_public),
          lat: loc.lat, lng: loc.lng, location_precision: remoteNoPin ? 'country' : precision, mode: r.mode, eligibility: n(r.eligibility),
          min_age: r.min_age ? Number(r.min_age) : null, max_age: r.max_age ? Number(r.max_age) : null, education_levels: r.education_levels,
          cost_type: r.cost_type, cost_amount: r.cost_amount ? Number(r.cost_amount) : null, cost_currency: r.cost_amount ? n(r.cost_currency) : null,
          deadline: n(r.deadline), availability: r.availability, website_url: n(r.website_url), source_url: n(r.website_url),
          contact_email: n(r.contact_email), contact_phone: n(r.contact_phone), details: n(r.details), language: r.language,
        };
        const q = editId ? supabase.from('resources').update(payload).eq('id', editId) : supabase.from('resources').insert(payload);
        const { data, error } = await q.select('*').single();
        if (error) throw error;
        upsertResource(data as Resource);
        navigate(`/resource/${(data as Resource).id}`, { state: { published: editId ? 'updated' : 'published' } });
      }
    } catch (error) {
      setErr(friendlyError(error, t));
    } finally {
      setBusy(false);
    }
  }

  const kinds: { k: Kind; label: string; icon: React.ReactNode }[] = [
    ...CATEGORIES.map((c) => ({ k: c as Kind, label: t(`category.${c}`), icon: <CategoryIcon category={c} size={16} /> })),
    { k: 'organization', label: t('contribute.typeOrg'), icon: <Building2 size={16} color="#0f766e" /> },
    { k: 'need', label: t('contribute.typeNeed'), icon: <Lightbulb size={16} color="#b45309" /> },
  ];

  if (editBlocked) return <div className="page page--narrow"><Notice kind="warn">{t('contribute.editNotAllowed')}</Notice></div>;

  return (
    <div className="page page--narrow">
      <h1>{editId ? t('contribute.editTitle') : t('contribute.title')}</h1>
      {!editId && <p className="lead">{t('contribute.intro')}</p>}
      {!isConfigured || dataMode === 'offline' ? (
        <Notice kind="warn">{t('banner.offline')}</Notice>
      ) : (
        <RequireAuth action="actionSubmit">
          {!editId && (
            <fieldset className="kind-picker">
              <legend>{t('contribute.type')}</legend>
              <div className="chips">
                {kinds.map(({ k, label, icon }) => (
                  <button key={k} type="button" className={`chip${kind === k ? ' chip--on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)} style={{ '--c': k in CATEGORY_META ? CATEGORY_META[k as Category].color : k === 'need' ? '#b45309' : '#0f766e' } as React.CSSProperties}>
                    {icon} {label}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          {isNeed ? (
            <NeedForm />
          ) : (
            <form className="form" onSubmit={submit} noValidate={false}>
              <Notice kind="info">{t('contribute.privacy')}</Notice>
              {isOrg ? (
                <>
                  <Field label={t('contribute.orgName')} htmlFor="o-name" required>
                    <input id="o-name" required minLength={2} maxLength={160} value={o.name} onChange={uo('name')} />
                  </Field>
                  <Field label={t('contribute.description')} htmlFor="o-desc" required hint={t('contribute.descriptionHelp')}>
                    <textarea id="o-desc" required minLength={20} maxLength={3000} rows={5} value={o.description} onChange={uo('description')} />
                  </Field>
                  <Field label={t('contribute.services')} htmlFor="o-services">
                    <input id="o-services" maxLength={1200} value={o.services} onChange={uo('services')} />
                  </Field>
                  <Field label={t('contribute.getInvolved')} htmlFor="o-involved">
                    <textarea id="o-involved" rows={3} maxLength={2000} value={o.get_involved} onChange={uo('get_involved')} />
                  </Field>
                </>
              ) : (
                <>
                  <Field label={t('contribute.name')} htmlFor="r-title" required>
                    <input id="r-title" required minLength={4} maxLength={160} placeholder={t('contribute.namePlaceholder')} value={r.title} onChange={ur('title')} />
                  </Field>
                  <Field label={t('contribute.description')} htmlFor="r-desc" required hint={t('contribute.descriptionHelp')}>
                    <textarea id="r-desc" required minLength={20} maxLength={3000} rows={5} value={r.description} onChange={ur('description')} />
                  </Field>
                  <Field label={t('contribute.organization')} htmlFor="r-org">
                    <select id="r-org" value={r.organization_id} onChange={ur('organization_id')}>
                      <option value="">{t('contribute.noOrganization')}</option>
                      {orgOptions.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                  </Field>
                </>
              )}

              <Field label={t('contribute.website')} htmlFor="f-web" required hint={t('contribute.websiteHelp')}>
                <input id="f-web" type="url" inputMode="url" required placeholder="https://" maxLength={500}
                  value={isOrg ? o.website_url : r.website_url} onChange={isOrg ? uo('website_url') : ur('website_url')} />
              </Field>

              {!isOrg && (
                <div className="grid-2">
                  <Field label={t('contribute.mode')} htmlFor="r-mode">
                    <select id="r-mode" value={r.mode} onChange={ur('mode')}>
                      {['in_person', 'remote', 'hybrid'].map((x) => <option key={x} value={x}>{t(`mode.${x}`)}</option>)}
                    </select>
                  </Field>
                  <Field label={t('contribute.availability')} htmlFor="r-avail">
                    <select id="r-avail" value={r.availability} onChange={ur('availability')}>
                      {['open', 'rolling', 'ongoing', 'closed', 'unknown'].map((x) => <option key={x} value={x}>{t(`availability.${x}`)}</option>)}
                    </select>
                  </Field>
                </div>
              )}

              <div className="grid-2">
                <Field label={t('contribute.country')} htmlFor="f-country" required>
                  <select id="f-country" required value={isOrg ? o.country_code : r.country_code} onChange={isOrg ? uo('country_code') : ur('country_code')}>
                    <option value="">{t('contribute.chooseCountry')}</option>
                    {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                  </select>
                </Field>
                <Field label={t('contribute.city')} htmlFor="f-city" required={!isOrg && r.mode !== 'remote'}>
                  <input id="f-city" maxLength={120} required={!isOrg && r.mode !== 'remote'} value={isOrg ? o.city : r.city} onChange={isOrg ? uo('city') : ur('city')} />
                </Field>
                <Field label={t('contribute.region')} htmlFor="f-region">
                  <input id="f-region" maxLength={120} value={isOrg ? o.region : r.region} onChange={isOrg ? uo('region') : ur('region')} />
                </Field>
                <Field label={t('contribute.postal')} htmlFor="f-postal">
                  <input id="f-postal" maxLength={20} value={isOrg ? o.postal_code : r.postal_code} onChange={isOrg ? uo('postal_code') : ur('postal_code')} />
                </Field>
              </div>
              <Field label={t('contribute.address')} htmlFor="f-address" hint={t('contribute.addressHelp')}>
                <input id="f-address" maxLength={300} value={isOrg ? o.address_public : r.address_public} onChange={isOrg ? uo('address_public') : ur('address_public')} />
              </Field>
              {addressGiven && (
                <label className="checkbox">
                  <input type="checkbox" required checked={addressOk} onChange={(e) => setAddressOk(e.target.checked)} />
                  {t('contribute.addressConfirm')}
                </label>
              )}

              <Field label={t('contribute.mapLocation')} hint={!isOrg && r.mode === 'remote' ? t('contribute.remoteNoPin') : t('contribute.mapHelp')} required={!isOrg && r.mode !== 'remote'}>
                <LocationPicker value={loc} onChange={setLoc} onPlace={fillFromPlace} color={isOrg ? '#0f766e' : CATEGORY_META[kind as Category]?.color} />
              </Field>

              {!isOrg && (
                <>
                  <Field label={t('contribute.eligibility')} htmlFor="r-elig">
                    <textarea id="r-elig" rows={2} maxLength={1000} placeholder={t('contribute.eligibilityPlaceholder')} value={r.eligibility} onChange={ur('eligibility')} />
                  </Field>
                  <div className="grid-2">
                    <Field label={t('contribute.minAge')} htmlFor="r-min">
                      <input id="r-min" type="number" min={0} max={120} inputMode="numeric" value={r.min_age} onChange={ur('min_age')} />
                    </Field>
                    <Field label={t('contribute.maxAge')} htmlFor="r-max">
                      <input id="r-max" type="number" min={0} max={120} inputMode="numeric" value={r.max_age} onChange={ur('max_age')} />
                    </Field>
                  </div>
                  <fieldset className="checks">
                    <legend>{t('contribute.education')}</legend>
                    {EDUCATION_LEVELS.map((x) => (
                      <label key={x} className="checkbox">
                        <input type="checkbox" checked={r.education_levels.includes(x)} onChange={(e) => setR((s) => ({ ...s, education_levels: e.target.checked ? [...s.education_levels, x] : s.education_levels.filter((y) => y !== x) }))} />
                        {t(`education.${x}`)}
                      </label>
                    ))}
                  </fieldset>
                  <div className="grid-3">
                    <Field label={t('contribute.cost')} htmlFor="r-cost">
                      <select id="r-cost" value={r.cost_type} onChange={ur('cost_type')}>
                        {['free', 'paid', 'varies', 'unknown'].map((x) => <option key={x} value={x}>{t(`cost.${x}`)}</option>)}
                      </select>
                    </Field>
                    <Field label={t('contribute.costAmount')} htmlFor="r-amount">
                      <input id="r-amount" type="number" min={0} step="0.01" inputMode="decimal" value={r.cost_amount} onChange={ur('cost_amount')} disabled={r.cost_type === 'free'} />
                    </Field>
                    <Field label={t('contribute.currency')} htmlFor="r-cur">
                      <select id="r-cur" value={r.cost_currency} onChange={ur('cost_currency')} required={Boolean(r.cost_amount)} disabled={!r.cost_amount}>
                        <option value="">—</option>
                        {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </Field>
                  </div>
                  <Field label={t('contribute.deadline')} htmlFor="r-deadline">
                    <input id="r-deadline" type="date" value={r.deadline} onChange={ur('deadline')} />
                  </Field>
                </>
              )}

              <div className="grid-2">
                <Field label={t('contribute.contactEmail')} htmlFor="f-email">
                  <input id="f-email" type="email" maxLength={200} value={isOrg ? o.contact_email : r.contact_email} onChange={isOrg ? uo('contact_email') : ur('contact_email')} />
                </Field>
                <Field label={t('contribute.contactPhone')} htmlFor="f-phone">
                  <input id="f-phone" type="tel" maxLength={25} placeholder="+00 000 000 000" value={isOrg ? o.contact_phone : r.contact_phone} onChange={isOrg ? uo('contact_phone') : ur('contact_phone')} />
                </Field>
              </div>
              <p className="hint">{t('contribute.contactHelp')}</p>
              {contactGiven && (
                <label className="checkbox">
                  <input type="checkbox" required checked={contactOk} onChange={(e) => setContactOk(e.target.checked)} />
                  {t('contribute.contactConfirm')}
                </label>
              )}

              {!isOrg && (
                <Field label={t('contribute.details')} htmlFor="r-details">
                  <textarea id="r-details" rows={3} maxLength={3000} value={r.details} onChange={ur('details')} />
                </Field>
              )}
              <Field label={t('contribute.language')} htmlFor="f-lang">
                <select id="f-lang" value={isOrg ? o.language : r.language} onChange={isOrg ? uo('language') : ur('language')}>
                  {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
                  <option value="other">…</option>
                </select>
              </Field>

              {err && (
                <Notice kind="error">
                  {err.message}
                  {err.duplicateId && <> <a href={`#/resource/${err.duplicateId}`}>{t('contribute.duplicateLink')}</a>. {t('contribute.recommendInstead')}</>}
                  {err.duplicateOrgId && <> <a href={`#/org/${err.duplicateOrgId}`}>{t('contribute.duplicateLink')}</a></>}
                </Notice>
              )}
              <div className="actions">
                <button type="submit" className="btn btn--large" disabled={busy}>{busy ? t('contribute.submitting') : editId ? t('contribute.saveChanges') : t('contribute.submit')}</button>
              </div>
            </form>
          )}
        </RequireAuth>
      )}
    </div>
  );
}
