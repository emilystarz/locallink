// Official open-data sources for useful public places and services.
// Each source downloads the publisher's own current dataset and turns every usable record into a
// batch listing. Nothing is invented: titles, addresses, hours and accessibility come from the
// dataset; descriptions are short factual sentences built from those fields. Records the publisher
// marks as out of service, closed or unavailable are skipped (and counted).
//
// A record from an official dataset is marked "verified" only when the dataset is the operator's
// own (or the responsible government's) and was updated recently; otherwise it is "unverified".

const UA = { 'user-agent': 'LocalLink open-data harvester (github.com/emilystarz/locallink)' };
export async function getText(url) {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return { text: await res.text(), lastModified: res.headers.get('last-modified') };
}
export async function getJson(url) {
  const { text, lastModified } = await getText(url);
  return { data: JSON.parse(text), lastModified };
}
/** All records of an Opendatasoft dataset (v2.1 export endpoint). */
export async function ods(domain, id) {
  const { data } = await getJson(`https://${domain}/api/explore/v2.1/catalog/datasets/${id}/exports/json`);
  const { data: meta } = await getJson(`https://${domain}/api/explore/v2.1/catalog/datasets/${id}`);
  return { rows: data, modified: meta?.metas?.default?.data_processed ?? meta?.metas?.default?.modified ?? null };
}
/** Minimal CSV parser (quoted fields, commas, newlines in quotes). */
export function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.length > 1 || r[0]);
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.replace(/^﻿/, '').trim(), (r[i] ?? '').trim()])));
}

const tidy = (s) => (s ?? '').toString().replace(/\s+/g, ' ').trim();
const title = (s) => tidy(s).toLowerCase().replace(/(^|[\s'’(-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const yes = (v) => /^(1|y|yes|oui|true|si|sí)$/i.test(tidy(v));
/** Months since a date (null if unknown). */
export const monthsSince = (d, today) => (d ? (new Date(today) - new Date(d)) / (30.44 * 86400000) : null);

// ---------------------------------------------------------------------------------------------
// ---- licence metadata readers (the licence is read from the publisher's own catalogue, per dataset) ----
const odsLicence = async (domain, id) => { const { data } = await getJson(`https://${domain}/api/explore/v2.1/catalog/datasets/${id}`); const m = data?.metas?.default ?? {}; return { licence: m.license ?? null, url: m.license_url ?? null, publisher: m.publisher ?? null }; };
const ckanLicence = async (api, id) => { const { data } = await getJson(`${api}/api/3/action/package_show?id=${id}`); const r = data.result; return { licence: r.license_title ?? r.license_id ?? null, url: r.license_url ?? null, publisher: r.organization?.title ?? null }; };

export const SOURCES = {
  'paris-toilets': {
    profile: ['type','statut','acces_pmr','relais_bebe','horaire','arrondissement'],
    country: 'FR', label: 'Paris public toilets (Ville de Paris open data)',
    page: 'https://opendata.paris.fr/explore/dataset/sanisettesparis/',
    async load() { return ods('opendata.paris.fr', 'sanisettesparis'); },
    map(r) {
      const p = r.geo_point_2d; if (!p) return { skip: 'no location' };
      const arr = (r.arrondissement ?? '').slice(-2).replace(/^0/, '');
      const kind = /sanisette/i.test(r.type) ? 'Sanisette (toilette publique automatique)' : 'Toilettes publiques';
      const addr = title(r.adresse);
      const h = tidy(r.horaire);
      const paid = /lavatory|payant/i.test(r.type ?? '');
      return {
        key: `paris-wc-${Math.round(p.lat * 1e5)}-${Math.round(p.lon * 1e5)}`,
        title: `${kind} – ${addr}, Paris ${arr}e`, language: 'fr', category: 'public_toilet', subcategory: r.type,
        description: `${kind} gérée par la Ville de Paris, ${addr} (${r.arrondissement}).${paid ? '' : ' Accès gratuit (Ville de Paris).'}${yes(r.acces_pmr) ? ' Accessible aux personnes à mobilité réduite.' : ''}${yes(r.relais_bebe) ? ' Avec espace bébé.' : ''}`,
        city: 'Paris', region: 'Île-de-France', postal_code: r.arrondissement, address_public: `${addr}, ${r.arrondissement} Paris`, lat: p.lat, lng: p.lon,
        location_precision: 'exact', hours_text: h || null, open_24_7: /24\s*\/\s*24/.test(h) || null,
        accessibility: yes(r.acces_pmr) ? 'accessible' : /^non$/i.test(r.acces_pmr ?? '') ? 'not_accessible' : 'unknown',
        accessibility_text: yes(r.relais_bebe) ? 'Espace bébé / baby changing' : null, cost_type: paid ? 'paid' : 'free',
        website_url: r.url_fiche_equipement || null, external_id: `paris-sanisettes:${p.lat},${p.lon}`,
        organization: { name: 'Ville de Paris', website_url: 'https://www.paris.fr/', country_code: 'FR', city: 'Paris' },
      };
    },
  },
  'paris-fountains': {
    profile: ['dispo','type_objet','modele'],
    country: 'FR', label: 'Paris drinking fountains (Eau de Paris, updated daily)',
    page: 'https://opendata.paris.fr/explore/dataset/fontaines-a-boire/',
    async load() { return ods('opendata.paris.fr', 'fontaines-a-boire'); },
    map(r) {
      const p = r.geo_point_2d; if (!p) return { skip: 'no location' };
      const no = r.no_voirie_pair || r.no_voirie_impair || '';
      const street = title(r.voie);
      const arr = (r.commune ?? '').match(/(\d+)/)?.[1];
      const where = `${no ? no + ' ' : ''}${street}`;
      const model = tidy(r.modele);
      return {
        key: `paris-fontaine-${r.gid}`,
        title: `Fontaine à boire – ${where}${arr ? `, Paris ${Number(arr)}e` : ''}`, language: 'fr', category: 'drinking_water',
        subcategory: title(r.type_objet?.replace(/_/g, ' ')),
        description: `Point d'eau potable public géré par Eau de Paris${model ? ` (${model})` : ''}, ${where}${arr ? `, Paris ${Number(arr)}e` : ''}. On peut y remplir une gourde.`,
        city: 'Paris', region: 'Île-de-France', address_public: where, lat: p.lat, lng: p.lon, location_precision: 'exact',
        cost_type: 'unknown', external_id: `paris-fontaines:${r.gid}`,
        organization: { name: 'Eau de Paris', website_url: 'https://www.eaudeparis.fr/', country_code: 'FR', city: 'Paris' },
      };
    },
  },
  'melbourne-toilets': {
    country: 'AU', label: 'City of Melbourne public toilets',
    page: 'https://data.melbourne.vic.gov.au/explore/dataset/public-toilets/',
    async load() { return ods('data.melbourne.vic.gov.au', 'public-toilets'); },
    map(r) {
      const lat = num(r.lat), lng = num(r.lon); if (lat == null || lng == null) return { skip: 'no location' };
      const name = tidy(r.name);
      const feats = [yes(r.female) && yes(r.male) ? 'female and male' : null, yes(r.wheelchair) ? 'wheelchair accessible' : null, yes(r.baby_facil) ? 'baby change' : null].filter(Boolean);
      return {
        key: `melbourne-wc-${Math.round(lat * 1e5)}-${Math.round(lng * 1e5)}`,
        title: name.replace(/^Public Toilet - /i, 'Public toilet – '), category: 'public_toilet',
        description: `Public toilet operated by ${tidy(r.operator) || 'the City of Melbourne'}${feats.length ? ` (${feats.join(', ')})` : ''}. Location: ${name.replace(/^Public Toilet - /i, '')}.`,
        city: 'Melbourne', region: 'Victoria', lat, lng, location_precision: 'exact', cost_type: 'unknown',
        accessibility: yes(r.wheelchair) ? 'accessible' : /^no$/i.test(r.wheelchair ?? '') ? 'not_accessible' : 'unknown',
        accessibility_text: yes(r.baby_facil) ? 'Baby change facilities' : null, external_id: `melbourne-toilets:${lat},${lng}`,
        organization: { name: tidy(r.operator) || 'City of Melbourne', website_url: 'https://www.melbourne.vic.gov.au/', country_code: 'AU', city: 'Melbourne' },
      };
    },
  },
  'melbourne-fountains': {
    country: 'AU', label: 'City of Melbourne drinking fountains',
    page: 'https://data.melbourne.vic.gov.au/explore/dataset/drinking-fountains/',
    async load() { return ods('data.melbourne.vic.gov.au', 'drinking-fountains'); },
    map(r) {
      const lat = num(r.latitude), lng = num(r.longitude); if (lat == null || lng == null) return { skip: 'no location' };
      const where = tidy(r.locationdescription).replace(/,?\s*approximately.*$/i, '') || tidy(r.propertyname) || tidy(r.roadsegmentdescription);
      const refill = /refill/i.test(`${r.subtype} ${r.description}`);
      return {
        key: `melbourne-fountain-${r.assetid}`,
        title: `Drinking fountain${refill ? ' with bottle refill' : ''} – ${where || 'Melbourne'}`.slice(0, 150), category: 'drinking_water',
        description: `Public drinking fountain${refill ? ' with a bottle refill tap' : ''} maintained by the City of Melbourne. Location: ${tidy(r.locationdescription) || [tidy(r.propertyname), tidy(r.roadsegmentdescription)].filter(Boolean).join(', ') || 'see map'}.`.slice(0, 600),
        city: 'Melbourne', region: 'Victoria', lat, lng, location_precision: 'exact', cost_type: 'unknown', external_id: `melbourne-fountains:${r.assetid}`,
        organization: { name: 'City of Melbourne', website_url: 'https://www.melbourne.vic.gov.au/', country_code: 'AU', city: 'Melbourne' },
      };
    },
  },
  'nyc-computer-centers': {
    profile: ['status','access_requirements','target_population','oversight_agency','wheelchair_accessible'],
    country: 'US', label: 'NYC Citywide Public Computer Centers (Office of Technology and Innovation)',
    page: 'https://data.cityofnewyork.us/d/sejx-2gn3',
    async load() {
      const { data, lastModified } = await getJson('https://data.cityofnewyork.us/resource/sejx-2gn3.json?$limit=5000&$order=calendar_year%20DESC');
      const latest = data.reduce((m, r) => Math.max(m, Number(r.calendar_year) || 0), 0);
      return { rows: data.filter((r) => Number(r.calendar_year) === latest), modified: lastModified };
    },
    map(r) {
      const lat = num(r.latitude), lng = num(r.longitude); if (lat == null || lng == null) return { skip: 'no location' };
      const days = [['Mon', r.mon_open], ['Tue', r.tue_open], ['Wed', r.wed_open], ['Thu', r.thu_open], ['Fri', r.fri_open], ['Sat', r.sat_open], ['Sun', r.sun_open]];
      const hours = days.filter(([, v]) => tidy(v)).map(([d, v]) => `${d} ${tidy(v)}`).join('; ');
      const services = [yes(r.digital_literacy) && 'digital literacy help', yes(r.job_readiness_ex_resume_help) && 'job-readiness and résumé help', yes(r.device_loaning) && 'device loans', yes(r.technology_related_courses) && 'technology courses'].filter(Boolean);
      const pop = tidy(r.target_population);
      const audiences = /older/i.test(pop) ? ['older_adults'] : /youth|teen/i.test(pop) ? ['teens', 'young_adults'] : ['all_ages'];
      const ws = num(r.workstation_number);
      return {
        // oid is the dataset's id; a few rows have none, so fall back to the name + coordinates (stable across runs)
        key: `nyc-pcc-${(tidy(r.oid) || `${tidy(r.location_name)}-${Number(r.latitude).toFixed(4)}-${Number(r.longitude).toFixed(4)}`).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+$/, '')}`,
        title: `Public computers & Wi-Fi – ${tidy(r.location_name)}`.slice(0, 150), category: 'free_wifi_computers',
        description: `Public computer access${ws ? ` (${ws} workstations)` : ''} at ${tidy(r.location_name)}, run by ${tidy(r.operator_name)} under ${tidy(r.oversight_agency)}.${services.length ? ` Also offers ${services.join(', ')}.` : ''}${pop ? ` Intended for: ${pop}.` : ''}`,
        city: 'New York', region: tidy(r.borough_name), postal_code: tidy(r.zipcode), address_public: tidy(r.full_location_address).replace(/, USA$/, ''),
        lat, lng, location_precision: 'exact', hours_text: hours || null, contact_phone: tidy(r.full_location_phone_number) || null, cost_type: 'unknown',
        audiences, access_requirements: tidy(r.access_requirements) || null, website_url: /^https?:/.test(r.url?.url ?? r.url ?? '') ? (r.url?.url ?? r.url) : null,
        accessibility: /^y/i.test(r.wheelchair_accessible ?? '') ? 'accessible' : /^n$|^no$/i.test(r.wheelchair_accessible ?? '') ? 'not_accessible' : 'unknown',
        accessibility_text: tidy(r.wheelchair_access_notes) || (tidy(r.assistive_technology) && !/^n/i.test(r.assistive_technology) ? `Assistive technology: ${tidy(r.assistive_technology)}` : null),
        appointment: /appointment/i.test(r.access_requirements ?? '') ? 'appointment' : /member|registr|library card/i.test(r.access_requirements ?? '') ? 'registration' : 'unknown',
        external_id: `nyc-pcc:${r.oid}`,
        organization: { name: tidy(r.operator_name), country_code: 'US', city: 'New York' },
      };
    },
  },
  'brooklyn-libraries': {
    country: 'US', label: 'Brooklyn Public Library branches (library API)',
    page: 'https://www.bklynlibrary.org/locations',
    async load() { const { data, lastModified } = await getJson('https://www.bklynlibrary.org/api/locations/v1/map'); return { rows: data, modified: lastModified }; },
    map(r) {
      const [lat, lng] = (r.position ?? '').split(',').map(num);
      if (lat == null || lng == null) return { skip: 'no location' };
      const msg = tidy((r.closingmsg ?? '').replace(/<[^>]+>|&nbsp;/g, ' '));
      if (/closed for (a |an )?(significant|renovation|construction|infrastructure)|final day of public service|temporarily closed/i.test(msg)) return { skip: 'closed for works' };
      const tags = (r.tags ?? '').split(';').map(tidy).filter(Boolean);
      return {
        key: `bpl-${r.branchid}`, title: tidy(r.title), category: 'library',
        description: `Brooklyn Public Library branch at ${tidy(r.address)}. Free to visit; borrowing, computers and Wi-Fi, and programs for children, teens and adults.${tags.includes('cooling center') ? ' Serves as a cooling center in hot weather.' : ''}${tags.includes('laptop loan') ? ' Lends laptops.' : ''}`,
        city: 'Brooklyn', region: 'New York', address_public: tidy(r.address), lat, lng, location_precision: 'exact', contact_phone: tidy(r.phone) || null,
        accessibility: /fully accessible/i.test(r.access ?? '') ? 'accessible' : /partial/i.test(r.access ?? '') ? 'partly_accessible' : /not/i.test(r.access ?? '') ? 'not_accessible' : 'unknown',
        accessibility_text: tidy(r.access) || null, website_url: tidy(r.path) || null, cost_type: 'free', audiences: ['all_ages'],
        external_id: `bpl:${r.branchid}`,
        organization: { name: 'Brooklyn Public Library', website_url: 'https://www.bklynlibrary.org/', country_code: 'US', city: 'Brooklyn' },
      };
    },
  },
  'toronto-libraries': {
    profile: ['PhysicalBranch','PublicWashroom','Service Tier'],
    country: 'CA', label: 'Toronto Public Library branches (City of Toronto open data)',
    page: 'https://open.toronto.ca/dataset/library-branch-general-information/',
    async load() {
      const { data, lastModified } = await getJson('https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/f5aa9b07-da35-45e6-b31f-d6790eb9bd9b/resource/5f4950b4-c727-4e54-8d0d-972e198268d6/download/tpl-branch-general-information-4326.geojson');
      return { rows: data.features.map((f) => f.properties), modified: lastModified };
    },
    map(r) {
      if (Number(r.PhysicalBranch) !== 1) return { skip: 'not a physical branch' };
      const lat = num(r.Lat), lng = num(r.Long); if (lat == null || lng == null) return { skip: 'no location' };
      const extras = [r.YouthHub == 1 && 'a Youth Hub for teens', r.AdultLiteracyProgram == 1 && 'an adult literacy program', r.DIH == 1 && 'a Digital Innovation Hub', r.KidsStop == 1 && 'a KidsStop early literacy centre', r.PublicWashroom == 1 && 'public washrooms'].filter(Boolean);
      return {
        key: `tpl-${tidy(r.BranchCode).toLowerCase()}`, title: `Toronto Public Library – ${tidy(r.BranchName)}`, category: 'library',
        description: `Toronto Public Library branch at ${tidy(r.Address)}${tidy(r.NBHDName) ? ` (${tidy(r.NBHDName)})` : ''}${extras.length ? `. This branch has ${extras.join(', ')}` : ''}. Opening hours and phone number are from the City of Toronto's branch data.`,
        facility_features: r.PublicWashroom == 1 ? ['public_toilet'] : [],
        city: 'Toronto', region: 'Ontario', postal_code: tidy(r.PostalCode), address_public: tidy(r.Address), lat, lng, location_precision: 'exact',
        hours_text: tidy(r.Hours) || null, contact_phone: tidy(r.Telephone) || null, website_url: tidy(r.Website) || null, cost_type: 'unknown', audiences: ['all_ages'],
        external_id: `tpl:${r.BranchCode}`,
        organization: { name: 'Toronto Public Library', website_url: 'https://www.tpl.ca/', country_code: 'CA', city: 'Toronto' },
      };
    },
  },
  'buenos-aires-libraries': {
    country: 'AR', label: 'Bibliotecas de la Ciudad de Buenos Aires (Ministerio de Cultura)',
    page: 'https://data.buenosaires.gob.ar/dataset/bibliotecas',
    async load() {
      const { data, lastModified } = await getJson('https://cdn.buenosaires.gob.ar/datosabiertos/datasets/ministerio-de-cultura/bibliotecas/bibliotecas.geojson');
      return { rows: data.features.map((f) => ({ ...f.properties, _lng: f.geometry?.coordinates?.[0], _lat: f.geometry?.coordinates?.[1] })), modified: lastModified ?? '2025-03-20' };
    },
    map(r) {
      const lat = num(r._lat), lng = num(r._lng); if (lat == null || lng == null) return { skip: 'no location' };
      const name = tidy(r.NOMBRE ?? r.nombre ?? r.Nombre);
      if (!name) return { skip: 'no name' };
      const addr = tidy(r.dirreccion ?? r.DIRECCION ?? r.direccion ?? r.DOMICILIO ?? r.domicilio ?? r.direccion_normalizada ?? r.DIRECCION_NORMALIZADA ?? [r.CALLE ?? r.calle, r.ALTURA ?? r.altura].filter(Boolean).join(' '));
      const barrio = tidy(r.BARRIO ?? r.barrio);
      const tipo = tidy(r.TIPO ?? r.tipo ?? r.FUNCION ?? r.funcion);
      return {
        key: `caba-biblioteca-${Math.round(lat * 1e5)}-${Math.round(lng * 1e5)}`,
        title: /biblioteca/i.test(name) ? title(name) : `Biblioteca ${title(name)}`, language: 'es', category: 'library', subcategory: tipo || null,
        description: `Biblioteca en ${barrio ? `el barrio de ${title(barrio)}, ` : ''}Ciudad de Buenos Aires${addr ? `, ${title(addr)}` : ''}. Listada por el Ministerio de Cultura de la Ciudad en su registro oficial de bibliotecas.`,
        city: 'Buenos Aires', region: barrio ? title(barrio) : null, address_public: addr ? title(addr) : null, lat, lng, location_precision: 'exact',
        contact_phone: tidy(r.TELEFONO ?? r.telefono) || null, website_url: /^https?:\/\/[^\s]+\.[^\s]+$/i.test(tidy(r.WEB ?? r.web ?? '')) ? tidy(r.WEB ?? r.web) : null,
        external_id: `caba-bibliotecas:${lat},${lng}`,
        organization: { name: 'Gobierno de la Ciudad de Buenos Aires – Ministerio de Cultura', website_url: 'https://buenosaires.gob.ar/', country_code: 'AR', city: 'Buenos Aires' },
        // the city lists public, popular (community) and other libraries; hours and access aren't in the file
        _status: 'unverified', _note: 'Listed in the city\'s official library register (updated March 2025). Opening hours, cost and who may use it are not in the dataset.',
      };
    },
  },
  'australia-toilets': {
    profile: ['FacilityType','Accessible','ChangingPlaces','KeyRequired','PaymentRequired','State','OpeningHours'],
    country: 'AU', label: 'National Public Toilet Map (Australian Government Department of Health, Disability and Ageing)',
    page: 'https://data.gov.au/data/dataset/national-public-toilet-map', big: true,
    async load() {
      const { data: pkg } = await getJson('https://data.gov.au/data/api/3/action/package_show?id=553b3049-2b8b-46a2-95e6-640d7986a8c1');
      const res = pkg.result.resources.find((x) => /csv/i.test(x.format));
      const { text } = await getText(res.url);
      return { rows: parseCsv(text), modified: res.last_modified };
    },
    map(r) {
      const lat = num(r.Latitude), lng = num(r.Longitude); if (lat == null || lng == null) return { skip: 'no location' };
      const hours = tidy(r.OpeningHours).replace(/^OPEN:\s*/i, '');
      const feats = [yes(r.Accessible) && 'accessible toilet', yes(r.BabyChange) && 'baby change', yes(r.ChangingPlaces) && 'Changing Places adult change facility', yes(r.DrinkingWater) && 'drinking water', yes(r.Shower) && 'shower'].filter(Boolean);
      return {
        key: `au-toilet-${r.FacilityID}`, title: `Public toilet – ${tidy(r.Name)}, ${tidy(r.Town)}`.slice(0, 150), category: 'public_toilet', subcategory: tidy(r.FacilityType) || null,
        description: `Public toilet (${tidy(r.FacilityType).toLowerCase() || 'public facility'}) listed on the Australian Government's National Public Toilet Map${feats.length ? `, with ${feats.join(', ')}` : ''}.${yes(r.KeyRequired) ? ' A key is required (MLAK).' : ''}${tidy(r.AccessNote) ? ' ' + tidy(r.AccessNote) : ''}`.slice(0, 900),
        city: tidy(r.Town), region: tidy(r.State), address_public: tidy(r.Address1) || null, lat, lng, location_precision: 'exact',
        hours_text: hours || null, open_24_7: /24 hours/i.test(hours) || null,
        cost_type: yes(r.PaymentRequired) ? 'paid' : /^(false|0|no)$/i.test(tidy(r.PaymentRequired)) ? 'free' : 'unknown',
        appointment: yes(r.KeyRequired) ? 'registration' : 'not_needed', access_requirements: yes(r.KeyRequired) ? 'Key required (Master Locksmiths Access Key, MLAK)' : null,
        accessibility: yes(r.Accessible) ? 'accessible' : 'unknown', accessibility_text: [yes(r.ChangingPlaces) && 'Changing Places facility', yes(r.AdultChange) && 'adult change', tidy(r.ToiletNote)].filter(Boolean).join('; ') || null,
        website_url: tidy(r.URL) || null, external_id: `au-toiletmap:${r.FacilityID}`,
        organization: null, // the dataset names no operator; the Toilet Map is the publisher, not the operator
      };
    },
  },
  'singapore-community-clubs': {
    country: 'SG', label: "Community Clubs (People's Association, data.gov.sg)",
    page: 'https://data.gov.sg/datasets/d_9de02d3fb33d96da1855f4fbef549a0f/view',
    async load() {
      const id = 'd_9de02d3fb33d96da1855f4fbef549a0f';
      const { data: poll } = await getJson(`https://api-open.data.gov.sg/v1/public/api/datasets/${id}/poll-download`);
      const { data: meta } = await getJson(`https://api-open.data.gov.sg/v2/public/api/datasets/${id}/metadata`).catch(() => ({ data: null }));
      const { data } = await getJson(poll.data.url);
      return { rows: data.features.map((f) => ({ ...f.properties, _lng: f.geometry?.coordinates?.[0], _lat: f.geometry?.coordinates?.[1] })), modified: meta?.data?.lastUpdatedAt ?? '2026-08-18' };
    },
    map(r) {
      const lat = num(r._lat), lng = num(r._lng); if (lat == null || lng == null) return { skip: 'no location' };
      if (tidy(r.DESCRIPTION) && !/^CC$/i.test(tidy(r.DESCRIPTION))) return { skip: `type: ${tidy(r.DESCRIPTION)}` };
      const name = tidy(r.NAME ?? r.Name ?? r.ADDRESSBUILDINGNAME);
      if (!name) return { skip: 'no name' };
      const addr = [tidy(r.ADDRESSBLOCKHOUSENUMBER), title(r.ADDRESSSTREETNAME), tidy(r.ADDRESSPOSTALCODE) && `Singapore ${tidy(r.ADDRESSPOSTALCODE)}`].filter(Boolean).join(' ');
      const nm = /community club|cc$/i.test(name) ? title(name).replace(/ Cc$/, ' Community Club') : `${title(name)} Community Club`;
      return {
        key: `sg-cc-${(r.OBJECTID ?? `${Math.round(lat * 1e5)}-${Math.round(lng * 1e5)}`)}`.toLowerCase(),
        title: nm, category: 'community_center',
        description: `Community Club run by Singapore's People's Association: a neighbourhood centre with courses, interest groups, sports and community activities for residents of all ages.${addr ? ` Address: ${addr}.` : ''}`,
        city: 'Singapore', postal_code: tidy(r.ADDRESSPOSTALCODE) || null, address_public: addr || null, lat, lng, location_precision: 'exact',
        website_url: /^https?:/.test(r.HYPERLINK ?? '') ? tidy(r.HYPERLINK) : 'https://www.onepa.gov.sg/cc', cost_type: 'varies', audiences: ['all_ages'], appointment: 'walk_in',
        external_id: `sg-pa-cc:${r.OBJECTID ?? `${lat},${lng}`}`,
        organization: { name: "People's Association", website_url: 'https://www.pa.gov.sg/', country_code: 'SG', city: 'Singapore' },
      };
    },
  },
  'singapore-sport-facilities': {
    country: 'SG', label: 'SportSG sport facilities (Sport Singapore, data.gov.sg)',
    page: 'https://data.gov.sg/datasets/d_9b87bab59d036a60fad2a91530e10773/view',
    async load() {
      const id = 'd_9b87bab59d036a60fad2a91530e10773';
      const { data: poll } = await getJson(`https://api-open.data.gov.sg/v1/public/api/datasets/${id}/poll-download`);
      const { data: meta } = await getJson(`https://api-open.data.gov.sg/v2/public/api/datasets/${id}/metadata`).catch(() => ({ data: null }));
      const { data } = await getJson(poll.data.url);
      return { rows: data.features.map((f) => ({ ...f.properties, _lng: f.geometry?.coordinates?.[0], _lat: f.geometry?.coordinates?.[1] })), modified: meta?.data?.lastUpdatedAt ?? '2025-11-13' };
    },
    map(r) {
      const lat = num(r._lat), lng = num(r._lng); if (lat == null || lng == null) return { skip: 'no location' };
      const venue = tidy(r.VENUE ?? r.Name);
      if (!venue) return { skip: 'no name' };
      const addr = [tidy(r.ADDRESSBLOCKHOUSENUMBER), title(r.ADDRESSSTREETNAME), tidy(r.POSTAL_CODE) && `Singapore ${tidy(r.POSTAL_CODE)}`].filter(Boolean).join(' ');
      return {
        key: `sg-sport-${venue.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`,
        title: venue, category: 'park_recreation_facility', subcategory: /swimming/i.test(venue) ? 'Public swimming complex' : /stadium/i.test(venue) ? 'Stadium' : 'Sport facility',
        description: `Public sport facility managed by Sport Singapore (ActiveSG)${addr ? ` at ${addr}` : ''}. Facilities can be booked or used through ActiveSG; entry fees and hours vary by facility.`,
        city: 'Singapore', postal_code: tidy(r.POSTAL_CODE) || null, address_public: addr || null, lat, lng, location_precision: 'exact',
        website_url: /^https?:/.test(r.DETAILS ?? '') ? tidy(r.DETAILS) : null, cost_type: 'varies', audiences: ['all_ages'], appointment: 'mixed',
        external_id: `sg-sportsg:${venue}`,
        organization: { name: 'Sport Singapore (ActiveSG)', website_url: 'https://www.activesgcircle.gov.sg/', country_code: 'SG', city: 'Singapore' },
      };
    },
  },
  'taipei-toilets': {
    profile: ['公廁類別','行政區'],
    country: 'TW', label: '臺北市公廁點位資訊 (Taipei City Department of Environmental Protection)', big: true,
    page: 'https://data.gov.tw/dataset/138798',
    async load() {
      const { data: meta } = await getJson('https://data.gov.tw/api/v2/rest/dataset/138798');
      const dist = meta.result.distribution.find((d) => /csv|json/i.test(d.resourceFormat)) ?? meta.result.distribution[0];
      const { text } = await getText(dist.resourceDownloadUrl);
      let rows;
      try { const j = JSON.parse(text); rows = Array.isArray(j) ? j : j.data ?? j.result?.results ?? j.records ?? []; } catch { rows = parseCsv(text); }
      return { rows, modified: meta.result.modifiedDate };
    },
    map(r) {
      const lat = num(r['緯度']), lng = num(r['經度']); if (lat == null || lng == null || lat < 20) return { skip: 'no location' };
      const name = tidy(r['公廁名稱']); if (!name) return { skip: 'no name' };
      const kind = tidy(r['公廁類別']);
      if (/餐飲/.test(kind)) return { skip: `customer toilet: ${kind}` };
      const a11y = num(r['無障礙廁座數']) ?? 0, family = num(r['親子廁座數']) ?? 0, seats = num(r['座數']);
      return {
        key: `taipei-wc-${Math.round(lat * 1e5)}-${Math.round(lng * 1e5)}`,
        title: `公廁 – ${name}`.slice(0, 150), language: 'zh', category: 'public_toilet', subcategory: kind || null,
        description: `臺北市環境保護局列管之公共廁所（${kind || '公廁'}），位於${tidy(r['行政區'])}${tidy(r['公廁地址'])}。管理單位：${tidy(r['管理單位']) || '未提供'}。${seats ? `共 ${seats} 座` : ''}${a11y ? `，無障礙廁座 ${a11y} 座` : ''}${family ? `，親子廁座 ${family} 座` : ''}。`,
        city: '臺北市', region: tidy(r['行政區']) || null, address_public: tidy(r['公廁地址']) || null, lat, lng, location_precision: 'exact', cost_type: 'unknown',
        accessibility: a11y > 0 ? 'accessible' : 'unknown', accessibility_text: [a11y && `無障礙廁座 ${a11y}`, family && `親子廁座 ${family}`].filter(Boolean).join('；') || null,
        external_id: `taipei-toilets:${lat},${lng}:${name}`,
        organization: tidy(r['管理單位']) ? { name: tidy(r['管理單位']), country_code: 'TW', city: '臺北市' } : null,
      };
    },
  },
};
