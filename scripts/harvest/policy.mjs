// Inclusion policy, licence expectations and verification checklists for each open-data source.
// tier: "count"  — imported on the main map; counts toward the goal if verified with a complete checklist
//       "layer"  — imported on the optional map layer (hidden by default); never counts
//       "queue"  — not imported; kept in the research queue for follow-up verification
//       "exclude"— not imported (with a reason)
//
// Dataset-wide facts confirmed on an official page (not in the dataset's own fields):
export const DATASET_FACTS = {
  'paris-free': { url: 'https://www.paris.fr/pages/les-toilettes-publiques-a-paris-27216', note: 'Ville de Paris: public toilets are a free service ("La gratuité des sanisettes a été décidée en 2006"). Page updated 2024-11-28; checked 2026-12-13.' },
};

const C = 'confirmed', NP = 'not_published', NA = 'not_applicable', U = 'unconfirmed';
// "24/24h", "Horaires du parc" (same hours as the park) or a range of at least 3 hours; values such as
// "00h00 - 01h00" or "21h59 - 22h00" are data-entry placeholders, not opening hours.
export function parisHoursOk(h) {
  if (/24\s*\/\s*24/.test(h) || /horaires du parc/i.test(h)) return true;
  const m = h.match(/(\d{1,2})h(\d{2})\s*-\s*(\d{1,2})h(\d{2})/);
  if (!m) return false;
  let mins = (+m[3] * 60 + +m[4]) - (+m[1] * 60 + +m[2]);
  if (mins < 0) mins += 1440;
  return mins >= 180;
}
const yes = (v) => /^(1|y|yes|oui|true)$/i.test(String(v ?? '').trim());

export const POLICY = {
  'paris-toilets': {
    registry: 'paris-sanisettes', licence: /odbl|open database/i, layerName: null,
    attribution: 'Ville de Paris — Sanisettes de Paris (opendata.paris.fr), ODbL 1.0',
    select(m, r) {
      // map() already skipped records not "En service"
      const t = String(r.type ?? '');
      if (/lavatory|payant/i.test(t)) return { tier: 'queue', reason: 'paid toilet run by a contractor; price and hours to confirm' };
      if (/urinoir/i.test(t)) return { tier: 'layer', reason: 'urinal only (kept on the optional layer)' };
      if (m.hours_text && !parisHoursOk(m.hours_text)) return { tier: 'queue', reason: `hours value looks like a placeholder ("${m.hours_text}")` };
      if (!m.hours_text) return { tier: 'layer', reason: 'no opening hours in the dataset' };
      if (m.accessibility !== 'accessible') return { tier: 'layer', reason: 'not wheelchair accessible (kept on the optional layer)' };
      return { tier: 'count', reason: 'in service, hours and step-free access published' };
    },
    checklist: (m, fresh) => ({ exists: C, operator: C, exact_location: C, public_access: C, status: fresh ? C : U,
      hours: m.hours_text && parisHoursOk(m.hours_text) ? C : m.hours_text ? U : NP, cost: m.cost_type === 'free' ? C : U, accessibility: m.accessibility !== 'unknown' ? C : NP, seasonal: NP }),
    facts: ['paris-free'],
  },
  'paris-fountains': {
    registry: 'paris-fontaines', licence: /odbl|open database/i, layer: 'optional',
    attribution: 'Eau de Paris / Ville de Paris — Fontaines à boire (opendata.paris.fr), ODbL 1.0',
    select: () => ({ tier: 'layer', reason: 'drinking fountains are an optional map layer' }),
    checklist: (m, fresh) => ({ exists: C, operator: C, exact_location: C, public_access: C, status: fresh ? C : U, hours: NP, seasonal: NP }),
  },
  'melbourne-toilets': {
    registry: 'melbourne-toilets', licence: /cc|creative commons/i,
    attribution: 'City of Melbourne — Public toilets (data.melbourne.vic.gov.au), CC BY',
    select: () => ({ tier: 'queue', reason: 'dataset last updated 2024-08; re-check each toilet before import' }),
    checklist: (m) => ({ exists: C, operator: C, exact_location: C, public_access: C, status: U, hours: NP, cost: NP, accessibility: m.accessibility !== 'unknown' ? C : NP, seasonal: NP }),
  },
  'melbourne-fountains': {
    registry: 'melbourne-fountains', licence: /cc|creative commons/i, layer: 'optional',
    attribution: 'City of Melbourne — Drinking fountains (data.melbourne.vic.gov.au), CC BY',
    select: () => ({ tier: 'layer', reason: 'drinking fountains are an optional map layer' }),
    checklist: (m, fresh) => ({ exists: C, operator: C, exact_location: C, public_access: C, status: fresh ? C : U, hours: NP, seasonal: NP }),
  },
  'nyc-computer-centers': {
    registry: 'nyc-pcc', licence: /nyc open data/i, // NYC Open Data: no licence field; Local Law 11 — no restrictions on use
    attribution: 'City of New York — Citywide Public Computer Centers (NYC Open Data)',
    select(m, r) {
      const req = `${r.access_requirements ?? ''} ${r.target_population ?? ''}`;
      if (r.status && !/open|active|operat/i.test(r.status)) return { tier: 'exclude', reason: `status: ${r.status}` };
      if (/members? only|participants? only|enrolled|residents of (the )?(development|building)|staff only|clients? only|not open to the public/i.test(req))
        return { tier: 'exclude', reason: 'restricted to members, residents or programme participants' };
      if (yes(r.access_requirements)) return { tier: 'queue', reason: 'dataset says there are access requirements but not what they are' };
      if (!m.hours_text) return { tier: 'queue', reason: 'no public hours in the dataset' };
      return { tier: 'count', reason: /older adults/i.test(r.target_population ?? '') ? 'computer access for older adults, no access requirements, hours published' : 'public computer access, no access requirements, hours published' };
    },
    checklist: (m, fresh) => ({ exists: C, operator: C, exact_location: C, public_access: C, services: C, status: fresh ? C : U,
      hours: m.hours_text ? C : NP, cost: NP, accessibility: m.accessibility !== 'unknown' ? C : NP, access_requirements: C }),
  },
  'toronto-libraries': {
    registry: 'toronto-libraries', licence: /open.government.licen[cs]e.*toronto/i,
    attribution: 'Contains information licensed under the Open Government Licence – Toronto.',
    select: (m) => (m.hours_text ? { tier: 'count', reason: 'physical branch with published hours' } : { tier: 'queue', reason: 'no hours in the dataset' }),
    checklist: (m, fresh) => ({ exists: C, operator: C, exact_location: C, public_access: C, status: fresh ? C : U, hours: m.hours_text ? C : NP, cost: NP, services: C, accessibility: NP }),
  },
  'buenos-aires-libraries': {
    registry: 'caba-bibliotecas', licence: /cc|creative commons|atribuci/i,
    attribution: 'Gobierno de la Ciudad de Buenos Aires — Bibliotecas (data.buenosaires.gob.ar), CC BY 2.5 AR',
    select: () => ({ tier: 'queue', reason: 'no hours or access rules in the file; mixes public and private libraries' }),
    checklist: () => ({ exists: C, operator: U, exact_location: C, public_access: U, status: U, hours: U, cost: U, services: U, accessibility: U }),
  },
  'singapore-community-clubs': {
    registry: 'sg-community-clubs', licence: /singapore open data/i,
    attribution: "Contains information from Community Clubs accessed from data.gov.sg (People's Association), made available under the Singapore Open Data Licence v1.0 — https://data.gov.sg/open-data-licence",
    select: () => ({ tier: 'queue', reason: "who may use the clubs is not stated on PA's own pages yet checked" }),
    checklist: (m, fresh) => ({ exists: C, operator: C, exact_location: C, public_access: U, status: fresh ? C : U, hours: NP, cost: NP, services: U, accessibility: NP }),
  },
  'singapore-sport-facilities': {
    registry: 'sg-sport-facilities', licence: /singapore open data/i,
    attribution: 'Contains information from SportSG Sport Facilities accessed from data.gov.sg, made available under the Singapore Open Data Licence v1.0 — https://data.gov.sg/open-data-licence',
    select: () => ({ tier: 'queue', reason: 'dataset last updated 2025-11' }),
    checklist: () => ({ exists: C, operator: C, exact_location: C, public_access: U, status: U, hours: U, cost: U, services: U, accessibility: U }),
  },
  'taipei-toilets': {
    registry: 'taipei-toilets', licence: null, // data.gov.tw: licence code 1 = Open Government Data License v1.0 (checked in load)
    attribution: '臺北市政府環境保護局 2026 臺北市公廁點位資訊 — 政府資料開放授權條款第1版 (Open Government Data License v1.0) https://data.gov.tw/license',
    select(m) {
      const k = m.subcategory ?? '';
      if (/加油|餐飲|百貨|商場|購物|超市|量販|便利|旅館|飯店|旅宿|民宿|銀行|私人|營業/.test(k)) return { tier: 'exclude', reason: `commercial premises: ${k}` };
      if (/公園|綠地|交通|捷運|車站|轉運|停車|市場|機關|公有|學校|觀光|風景|遊憩|河濱|廣場|體育|運動|醫院|文化|圖書|社教|活動中心|公共/.test(k)) {
        return m.accessibility === 'accessible' ? { tier: 'count', reason: `public site (${k}) with an accessible stall` } : { tier: 'layer', reason: `public site (${k}), no accessible stall recorded` };
      }
      return { tier: 'exclude', reason: `other site type: ${k || 'not stated'}` };
    },
    checklist: (m, fresh) => ({ exists: C, operator: C, exact_location: C, public_access: C, status: fresh ? C : U, hours: NP, cost: NP, accessibility: m.accessibility !== 'unknown' ? C : NP, seasonal: NP }),
  },
  'australia-toilets': {
    registry: 'au-toilet-map', licence: /creative commons attribution|cc.?by/i,
    attribution: 'National Public Toilet Map, © Commonwealth of Australia (Department of Health, Disability and Ageing), CC BY 3.0 AU',
    select(m, r) {
      const t = String(r.FacilityType ?? '');
      const changing = yes(r.ChangingPlaces), accessible = yes(r.Accessible);
      const commercial = /service station|petrol|shopping|food outlet|restaurant|hotel|caravan|motel|club|pub/i.test(t);
      const priority = /park|reserve|beach|foreshore|bus|train|railway|transit|ferry|airport|rest area|sport|recreation|camp|picnic|playground|community|library|tourist|visitor/i.test(t);
      if (commercial && !changing) return { tier: 'exclude', reason: `commercial premises: ${t}` };
      if (changing) return { tier: 'count', reason: 'Changing Places facility' };
      if (priority && accessible) return { tier: 'count', reason: `accessible toilet at a site of type "${t}"` };
      if (priority) return { tier: 'layer', reason: `not accessible, site type "${t}"` };
      if (accessible) return { tier: 'layer', reason: `accessible toilet, other site type (${t || 'not stated'})` };
      return { tier: 'exclude', reason: `other site type, not accessible (${t || 'not stated'})` };
    },
    checklist: (m, fresh) => ({ exists: C, operator: NP, exact_location: C, public_access: C, status: fresh ? C : U,
      hours: m.hours_text ? C : NP, cost: C, accessibility: m.accessibility !== 'unknown' ? C : NP, seasonal: NP }),
  },
};
