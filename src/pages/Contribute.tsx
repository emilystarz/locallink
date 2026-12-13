import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Building2, Lightbulb } from 'lucide-react';
import { supabase, isConfigured } from '../lib/supabase';
import { usePlaceQuery } from '../lib/mapData';
import { useStore } from '../lib/store';
import { friendlyError, type FriendlyError } from '../lib/errors';
import { currencyCodes, sortedCountries } from '../lib/format';
import { ACCESS_METHODS, ACCESSIBILITY, APPOINTMENTS, AUDIENCES, CATEGORIES, EDUCATION_LEVELS, LISTING_TYPES, SUBJECTS, kindOf, type Category, type EducationLevel, type Organization, type Resource } from '../lib/types';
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
  subcategory: '', subjects: [] as string[], grade_min: '', grade_max: '', education_text: '', eligibility_scope: 'unknown', eligible_countries: [] as string[],
  international_applicants: 'unknown', travel_required: 'unknown', compensation: 'unknown', compensation_amount: '', compensation_currency: '',
  compensation_period: '', funding_available: 'unknown', application_fee: 'unknown', application_opens: '', program_start: '', program_end: '',
  duration_text: '', time_commitment: 'unknown', hours_per_week: '', application_url: '', residency_requirements: '', academic_requirements: '',
  recurrence: 'unknown', audiences: [] as string[], access_methods: [] as string[], coverage_level: 'unknown', service_area: '', hours_text: '',
  open_24_7: false, appointment: 'unknown', access_requirements: '', accessibility: 'unknown', accessibility_text: '', languages_served: '',
  event_date: '', event_end: '', location_confidential: false,
};
const emptyOrg = {
  name: '', description: '', services: '', get_involved: '', website_url: '', contact_email: '', contact_phone: '',
  address_public: '', city: '', region: '', postal_code: '', country_code: '', language: 'en',
};

const NEW_IN_005 = new Set(['citizen_science', 'public_consultation', 'artist_residency', 'call_for_submissions', 'incubator_accelerator', 'paperwork_help', 'tax_help', 'library_of_things', 'repair_cafe', 'public_shower']);

export default function Contribute() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { resources, organizations, session, upsertResource, upsertOrganization, mode: dataMode } = useStore();
  const editId = params.get('edit');
  // a place being edited is not in the store (places load by map area)
  const editPlace = usePlaceQuery(editId ? `id:${editId}` : null, (q) => q.eq('id', editId!), 1);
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
  // The all-ages fields exist once database migration 004 is applied; until then only the original types are offered.
  const v4 = resources.length > 0 && resources.some((x) => 'listing_type' in x);
  const listingKind = isOrg || isNeed ? null : kindOf(kind);
  const isOpp = listingKind === 'opportunity';
  const isEvent = listingKind === 'event';
  const wideArea = ['region', 'country', 'multi_country', 'worldwide'].includes(r.coverage_level);
  const pinRequired = !isOrg && r.mode !== 'remote' && !r.location_confidential && !wideArea;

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
    const res = resources.find((x) => x.id === editId) ?? editPlace.rows[0];
    if (!res) return;
    if (res.submitted_by !== uid) return setEditBlocked(true);
    setKind(res.category);
    setR({
      title: res.title, description: res.description, organization_id: res.organization_id ?? '', country_code: res.country_code ?? '', region: res.region ?? '', city: res.city ?? '',
      postal_code: res.postal_code ?? '', address_public: res.address_public ?? '', mode: res.mode, eligibility: res.eligibility ?? '', min_age: res.min_age?.toString() ?? '',
      max_age: res.max_age?.toString() ?? '', education_levels: res.education_levels, cost_type: res.cost_type, cost_amount: res.cost_amount?.toString() ?? '',
      cost_currency: res.cost_currency ?? '', deadline: res.deadline ?? '', availability: res.availability, website_url: res.website_url ?? res.source_url ?? '',
      contact_email: res.contact_email ?? '', contact_phone: res.contact_phone ?? '', details: res.details ?? '', language: res.language,
      subcategory: res.subcategory ?? '', subjects: res.subjects, grade_min: res.grade_min?.toString() ?? '', grade_max: res.grade_max?.toString() ?? '',
      education_text: res.education_text ?? '', eligibility_scope: res.eligibility_scope, eligible_countries: res.eligible_countries,
      international_applicants: res.international_applicants, travel_required: res.travel_required, compensation: res.compensation,
      compensation_amount: res.compensation_amount?.toString() ?? '', compensation_currency: res.compensation_currency ?? '', compensation_period: res.compensation_period ?? '',
      funding_available: res.funding_available, application_fee: res.application_fee, application_opens: res.application_opens ?? '',
      program_start: res.program_start ?? '', program_end: res.program_end ?? '', duration_text: res.duration_text ?? '', time_commitment: res.time_commitment,
      hours_per_week: res.hours_per_week?.toString() ?? '', application_url: res.application_url ?? '', residency_requirements: res.residency_requirements ?? '',
      academic_requirements: res.academic_requirements ?? '',
      recurrence: res.recurrence ?? 'unknown', audiences: res.audiences ?? [], access_methods: res.access_methods ?? [], coverage_level: res.coverage_level ?? 'unknown',
      service_area: res.service_area ?? '', hours_text: res.hours_text ?? '', open_24_7: Boolean(res.open_24_7), appointment: res.appointment ?? 'unknown',
      access_requirements: res.access_requirements ?? '', accessibility: res.accessibility ?? 'unknown', accessibility_text: res.accessibility_text ?? '',
      languages_served: (res.languages_served ?? []).join(', '), event_date: res.event_date ?? '', event_end: res.event_end ?? '', location_confidential: Boolean(res.location_confidential),
    });
    setLoc({ lat: res.lat, lng: res.lng });
    setAddressOk(Boolean(res.address_public));
    setContactOk(Boolean(res.contact_email || res.contact_phone));
  }, [editId, resources, organizations, session, params, editPlace.rows]);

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
          subcategory: n(r.subcategory), subjects: r.subjects, grade_min: r.grade_min ? Number(r.grade_min) : null, grade_max: r.grade_max ? Number(r.grade_max) : null,
          education_text: n(r.education_text), eligibility_scope: r.eligibility_scope, eligible_countries: r.eligible_countries,
          international_applicants: r.international_applicants, travel_required: r.travel_required, compensation: r.compensation,
          compensation_amount: r.compensation_amount ? Number(r.compensation_amount) : null, compensation_currency: r.compensation_amount ? n(r.compensation_currency) : null,
          compensation_period: r.compensation_amount ? n(r.compensation_period) : null, funding_available: r.funding_available, application_fee: r.application_fee,
          application_opens: n(r.application_opens), program_start: n(r.program_start), program_end: n(r.program_end), duration_text: n(r.duration_text),
          time_commitment: r.time_commitment, hours_per_week: r.hours_per_week ? Number(r.hours_per_week) : null, application_url: n(r.application_url),
          residency_requirements: n(r.residency_requirements), academic_requirements: n(r.academic_requirements),
          ...(v4 ? {
            recurrence: isEvent ? 'one_time' : r.recurrence, audiences: r.audiences, access_methods: r.access_methods, coverage_level: r.coverage_level,
            service_area: n(r.service_area), hours_text: n(r.hours_text), open_24_7: r.open_24_7 || null, appointment: r.appointment,
            access_requirements: n(r.access_requirements), accessibility: r.accessibility, accessibility_text: n(r.accessibility_text),
            languages_served: r.languages_served.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean),
            event_date: isEvent ? n(r.event_date) : null, event_end: isEvent ? n(r.event_end) : null, location_confidential: r.location_confidential,
          } : {}),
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

  const original = new Set(CATEGORIES.slice(0, CATEGORIES.indexOf('food_assistance')));
  const v5 = resources.some((x) => 'source_key' in x);
  const offered = CATEGORIES.filter((c) => (v5 || !NEW_IN_005.has(c)) && (v4 || original.has(c)));
  const groups: { title: string; items: { k: Kind; label: string; icon: React.ReactNode }[] }[] = LISTING_TYPES.map((lt) => ({
    title: t(`kind.${lt}`),
    items: offered.filter((c) => kindOf(c) === lt).map((c) => ({ k: c as Kind, label: t(`category.${c}`), icon: <CategoryIcon category={c} size={16} /> })),
  })).filter((g) => g.items.length);
  groups.push({ title: t('contribute.otherGroup'), items: [
    { k: 'organization', label: t('contribute.typeOrg'), icon: <Building2 size={16} color="#0f766e" /> },
    { k: 'need', label: t('contribute.typeNeed'), icon: <Lightbulb size={16} color="#b45309" /> },
  ] });
  const toggleIn = (key: 'audiences' | 'access_methods', v: string, on: boolean) =>
    setR((st) => ({ ...st, [key]: on ? [...st[key], v] : st[key].filter((y) => y !== v) }));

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
              <p className="hint">{t('contribute.typeHint')}</p>
              {groups.map((g) => (
                <div key={g.title} className="kind-group">
                  <h3 className="small muted">{g.title}</h3>
                  <div className="chips">
                    {g.items.map(({ k, label, icon }) => (
                      <button key={k} type="button" className={`chip${kind === k ? ' chip--on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)} style={{ '--c': k in CATEGORY_META ? CATEGORY_META[k as Category].color : k === 'need' ? '#b45309' : '#0f766e' } as React.CSSProperties}>
                        {icon} {label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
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

              {isEvent && <Notice kind="info">{t('contribute.eventNote')}</Notice>}
              <Field label={t('contribute.website')} htmlFor="f-web" required={isOrg || isOpp} hint={isOrg || isOpp ? t('contribute.websiteHelp') : t('contribute.websiteOptional')}>
                <input id="f-web" type="url" inputMode="url" required={isOrg || isOpp} placeholder="https://" maxLength={500}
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
                      {['open', 'rolling', 'ongoing', 'closed', 'unknown', ...(v4 && !isOpp ? ['temporarily_closed', 'permanently_closed'] : [])].map((x) => <option key={x} value={x}>{t(`availability.${x}`)}</option>)}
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
                <Field label={t('contribute.city')} htmlFor="f-city" required={pinRequired}>
                  <input id="f-city" maxLength={120} required={pinRequired} value={isOrg ? o.city : r.city} onChange={isOrg ? uo('city') : ur('city')} />
                </Field>
                <Field label={t('contribute.region')} htmlFor="f-region">
                  <input id="f-region" maxLength={120} value={isOrg ? o.region : r.region} onChange={isOrg ? uo('region') : ur('region')} />
                </Field>
                <Field label={t('contribute.postal')} htmlFor="f-postal">
                  <input id="f-postal" maxLength={20} value={isOrg ? o.postal_code : r.postal_code} onChange={isOrg ? uo('postal_code') : ur('postal_code')} />
                </Field>
              </div>
              {v4 && !isOrg && !isOpp && !isEvent && (
                <div className="grid-2">
                  <Field label={t('svc.coverageLevel')} htmlFor="r-cov">
                    <select id="r-cov" value={r.coverage_level} onChange={ur('coverage_level')}>
                      {['unknown', 'address', 'neighborhood', 'city', 'region', 'country', 'multi_country', 'worldwide'].map((x) => <option key={x} value={x}>{t(`coverage.${x}`)}</option>)}
                    </select>
                  </Field>
                  <Field label={t('svc.serviceArea')} htmlFor="r-area" hint={t('contribute.serviceAreaHint')}>
                    <input id="r-area" maxLength={200} value={r.service_area} onChange={ur('service_area')} />
                  </Field>
                </div>
              )}
              {v4 && !isOrg && listingKind === 'service' && (
                <label className="checkbox">
                  <input type="checkbox" checked={r.location_confidential} onChange={(e) => setR((st) => ({ ...st, location_confidential: e.target.checked }))} />
                  {t('contribute.confidential')}
                </label>
              )}
              {!r.location_confidential && <>
              <Field label={t('contribute.address')} htmlFor="f-address" hint={t('contribute.addressHelp')}>
                <input id="f-address" maxLength={300} value={isOrg ? o.address_public : r.address_public} onChange={isOrg ? uo('address_public') : ur('address_public')} />
              </Field>
              {addressGiven && (
                <label className="checkbox">
                  <input type="checkbox" required checked={addressOk} onChange={(e) => setAddressOk(e.target.checked)} />
                  {t('contribute.addressConfirm')}
                </label>
              )}

              <Field label={t('contribute.mapLocation')} hint={!isOrg && r.mode === 'remote' ? t('contribute.remoteNoPin') : wideArea ? t('contribute.wideAreaNoPin') : t('contribute.mapHelp')} required={pinRequired}>
                <LocationPicker value={loc} onChange={setLoc} onPlace={fillFromPlace} color={isOrg ? '#0f766e' : CATEGORY_META[kind as Category]?.color} />
              </Field>
              </>}

              {v4 && !isOrg && !isOpp && (
                <fieldset className="checks">
                  <legend>{t('svc.secAccess')}</legend>
                  {isEvent ? (
                    <div className="grid-2">
                      <Field label={t('svc.eventDate')} htmlFor="r-evd" required><input id="r-evd" type="date" required value={r.event_date} onChange={ur('event_date')} /></Field>
                      <Field label={t('contribute.eventEnd')} htmlFor="r-eve"><input id="r-eve" type="date" min={r.event_date || undefined} value={r.event_end} onChange={ur('event_end')} /></Field>
                    </div>
                  ) : (
                    <Field label={t('svc.recurrence')} htmlFor="r-rec">
                      <select id="r-rec" value={r.recurrence} onChange={ur('recurrence')}>
                        {['unknown', 'ongoing', 'recurring', 'seasonal', 'annual', 'temporary'].map((x) => <option key={x} value={x}>{t(`recurrence.${x}`)}</option>)}
                      </select>
                    </Field>
                  )}
                  <Field label={t('svc.hours')} htmlFor="r-hours-text" hint={t('contribute.hoursHint')}>
                    <input id="r-hours-text" maxLength={500} value={r.hours_text} onChange={ur('hours_text')} />
                  </Field>
                  <label className="checkbox"><input type="checkbox" checked={r.open_24_7} onChange={(e) => setR((st) => ({ ...st, open_24_7: e.target.checked }))} /> {t('svc.open247')}</label>
                  <div className="grid-2">
                    <Field label={t('svc.appointment')} htmlFor="r-appt">
                      <select id="r-appt" value={r.appointment} onChange={ur('appointment')}>
                        {APPOINTMENTS.map((x) => <option key={x} value={x}>{t(`appointment.${x}`)}</option>)}
                      </select>
                    </Field>
                    <Field label={t('svc.accessibility')} htmlFor="r-a11y">
                      <select id="r-a11y" value={r.accessibility} onChange={ur('accessibility')}>
                        {ACCESSIBILITY.map((x) => <option key={x} value={x}>{t(`accessibility.${x}`)}</option>)}
                      </select>
                    </Field>
                  </div>
                  <Field label={t('contribute.accessibilityText')} htmlFor="r-a11y-text">
                    <input id="r-a11y-text" maxLength={500} value={r.accessibility_text} onChange={ur('accessibility_text')} />
                  </Field>
                  <Field label={t('svc.requirements')} htmlFor="r-req">
                    <input id="r-req" maxLength={500} placeholder={t('contribute.requirementsPlaceholder')} value={r.access_requirements} onChange={ur('access_requirements')} />
                  </Field>
                  <div>
                    <p className="small"><strong>{t('svc.howToAccess')}</strong></p>
                    <div className="checks-inline">
                      {ACCESS_METHODS.map((x) => (
                        <label key={x} className="checkbox"><input type="checkbox" checked={r.access_methods.includes(x)} onChange={(e) => toggleIn('access_methods', x, e.target.checked)} /> {t(`access.${x}`)}</label>
                      ))}
                    </div>
                  </div>
                  <Field label={t('svc.languages')} htmlFor="r-langs" hint={t('contribute.languagesHint')}>
                    <input id="r-langs" maxLength={80} placeholder="en, es" value={r.languages_served} onChange={ur('languages_served')} />
                  </Field>
                </fieldset>
              )}
              {v4 && !isOrg && (
                <fieldset className="checks">
                  <legend>{t('svc.audience')}</legend>
                  <div className="checks-inline">
                    {AUDIENCES.map((x) => (
                      <label key={x} className="checkbox"><input type="checkbox" checked={r.audiences.includes(x)} onChange={(e) => toggleIn('audiences', x, e.target.checked)} /> {t(`audience.${x}`)}</label>
                    ))}
                  </div>
                </fieldset>
              )}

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
                  {isOpp && <fieldset className="checks">
                    <legend>{t('contribute.education')}</legend>
                    {EDUCATION_LEVELS.map((x) => (
                      <label key={x} className="checkbox">
                        <input type="checkbox" checked={r.education_levels.includes(x)} onChange={(e) => setR((s) => ({ ...s, education_levels: e.target.checked ? [...s.education_levels, x] : s.education_levels.filter((y) => y !== x) }))} />
                        {t(`education.${x}`)}
                      </label>
                    ))}
                  </fieldset>}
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
                  {isOpp && <Field label={t('contribute.deadline')} htmlFor="r-deadline">
                    <input id="r-deadline" type="date" value={r.deadline} onChange={ur('deadline')} />
                  </Field>}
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

              {!isOrg && isOpp && (
                <details className="fgroup fgroup--form">
                  <summary>{t('contribute.moreDetails')}</summary>
                  <div className="fgroup__body form">
                    <p className="hint">{t('contribute.moreDetailsHint')}</p>
                    <Field label={t('contribute.subcategory')} htmlFor="r-subcat">
                      <input id="r-subcat" maxLength={80} placeholder={t('contribute.subcategoryPlaceholder')} value={r.subcategory} onChange={ur('subcategory')} />
                    </Field>
                    <fieldset className="checks">
                      <legend>{t('opp.subjects')}</legend>
                      {SUBJECTS.map((x) => (
                        <label key={x} className="checkbox">
                          <input type="checkbox" checked={r.subjects.includes(x)} onChange={(e) => setR((st) => ({ ...st, subjects: e.target.checked ? [...st.subjects, x] : st.subjects.filter((y) => y !== x) }))} />
                          {t(`subject.${x}`)}
                        </label>
                      ))}
                    </fieldset>
                    <div className="grid-3">
                      <Field label={t('contribute.gradeMin')} htmlFor="r-gmin"><input id="r-gmin" type="number" min={1} max={13} value={r.grade_min} onChange={ur('grade_min')} /></Field>
                      <Field label={t('contribute.gradeMax')} htmlFor="r-gmax"><input id="r-gmax" type="number" min={1} max={13} value={r.grade_max} onChange={ur('grade_max')} /></Field>
                      <Field label={t('opp.opens')} htmlFor="r-opens"><input id="r-opens" type="date" value={r.application_opens} onChange={ur('application_opens')} /></Field>
                    </div>
                    <p className="hint">{t('finder.gradeHint')}</p>
                    <Field label={t('contribute.educationText')} htmlFor="r-edutext">
                      <input id="r-edutext" maxLength={500} placeholder={t('contribute.educationTextPlaceholder')} value={r.education_text} onChange={ur('education_text')} />
                    </Field>
                    <div className="grid-2">
                      <Field label={t('opp.whoCanApply')} htmlFor="r-scope">
                        <select id="r-scope" value={r.eligibility_scope} onChange={ur('eligibility_scope')}>
                          {['unknown', 'worldwide', 'specific_countries', 'national', 'local'].map((x) => <option key={x} value={x}>{t(`scope.${x}`)}</option>)}
                        </select>
                      </Field>
                      <Field label={t('contribute.internationalApplicants')} htmlFor="r-intl">
                        <select id="r-intl" value={r.international_applicants} onChange={ur('international_applicants')}>
                          {['unknown', 'yes', 'no'].map((x) => <option key={x} value={x}>{t(`common.${x}`)}</option>)}
                        </select>
                      </Field>
                    </div>
                    {r.eligibility_scope === 'specific_countries' && (
                      <Field label={t('contribute.eligibleCountries')} htmlFor="r-countries" hint={t('contribute.eligibleCountriesHint')}>
                        <select id="r-countries" multiple size={6} value={r.eligible_countries}
                          onChange={(e) => setR((st) => ({ ...st, eligible_countries: [...e.target.selectedOptions].map((o) => o.value) }))}>
                          {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                        </select>
                      </Field>
                    )}
                    <Field label={t('opp.residency')} htmlFor="r-res"><input id="r-res" maxLength={500} value={r.residency_requirements} onChange={ur('residency_requirements')} /></Field>
                    <Field label={t('opp.academic')} htmlFor="r-acad"><input id="r-acad" maxLength={500} value={r.academic_requirements} onChange={ur('academic_requirements')} /></Field>
                    <div className="grid-3">
                      <Field label={t('opp.compensation')} htmlFor="r-comp">
                        <select id="r-comp" value={r.compensation} onChange={ur('compensation')}>
                          {['unknown', 'paid', 'stipend', 'unpaid', 'not_applicable'].map((x) => <option key={x} value={x}>{t(`comp.${x}`)}</option>)}
                        </select>
                      </Field>
                      <Field label={t('contribute.costAmount')} htmlFor="r-camt">
                        <input id="r-camt" type="number" min={0} step="0.01" value={r.compensation_amount} onChange={ur('compensation_amount')} disabled={!['paid', 'stipend'].includes(r.compensation)} />
                      </Field>
                      <Field label={t('contribute.currency')} htmlFor="r-ccur">
                        <select id="r-ccur" value={r.compensation_currency} onChange={ur('compensation_currency')} disabled={!r.compensation_amount} required={Boolean(r.compensation_amount)}>
                          <option value="">—</option>
                          {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </Field>
                    </div>
                    {r.compensation_amount && (
                      <Field label={t('contribute.period')} htmlFor="r-cper">
                        <select id="r-cper" value={r.compensation_period} onChange={ur('compensation_period')}>
                          <option value="">—</option>
                          {['hour', 'week', 'month', 'year', 'total'].map((x) => <option key={x} value={x}>{t(`period.${x}`)}</option>)}
                        </select>
                      </Field>
                    )}
                    <div className="grid-3">
                      <Field label={t('opp.applicationFee')} htmlFor="r-afee">
                        <select id="r-afee" value={r.application_fee} onChange={ur('application_fee')}>
                          {['unknown', 'none', 'required'].map((x) => <option key={x} value={x}>{t(`appFee.${x}`)}</option>)}
                        </select>
                      </Field>
                      <Field label={t('opp.funding')} htmlFor="r-fund">
                        <select id="r-fund" value={r.funding_available} onChange={ur('funding_available')}>
                          {['unknown', 'yes', 'no'].map((x) => <option key={x} value={x}>{t(`common.${x}`)}</option>)}
                        </select>
                      </Field>
                      <Field label={t('opp.travel')} htmlFor="r-travel">
                        <select id="r-travel" value={r.travel_required} onChange={ur('travel_required')}>
                          {['unknown', 'yes', 'no'].map((x) => <option key={x} value={x}>{t(`common.${x}`)}</option>)}
                        </select>
                      </Field>
                    </div>
                    <div className="grid-2">
                      <Field label={t('contribute.programStart')} htmlFor="r-pstart"><input id="r-pstart" type="date" value={r.program_start} onChange={ur('program_start')} /></Field>
                      <Field label={t('contribute.programEnd')} htmlFor="r-pend"><input id="r-pend" type="date" value={r.program_end} onChange={ur('program_end')} /></Field>
                    </div>
                    <div className="grid-3">
                      <Field label={t('opp.duration')} htmlFor="r-dur"><input id="r-dur" maxLength={120} placeholder={t('contribute.durationPlaceholder')} value={r.duration_text} onChange={ur('duration_text')} /></Field>
                      <Field label={t('opp.timeCommitment')} htmlFor="r-time">
                        <select id="r-time" value={r.time_commitment} onChange={ur('time_commitment')}>
                          {['unknown', 'part_time', 'full_time', 'flexible'].map((x) => <option key={x} value={x}>{t(`time.${x}`)}</option>)}
                        </select>
                      </Field>
                      <Field label={t('contribute.hoursPerWeek')} htmlFor="r-hours"><input id="r-hours" type="number" min={0} max={100} value={r.hours_per_week} onChange={ur('hours_per_week')} /></Field>
                    </div>
                    <Field label={t('opp.apply')} htmlFor="r-apply" hint={t('contribute.applyHint')}>
                      <input id="r-apply" type="url" inputMode="url" placeholder="https://" maxLength={500} value={r.application_url} onChange={ur('application_url')} />
                    </Field>
                  </div>
                </details>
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
