// Inclusion policy, licence expectations and evidence checklists for each open-data source.
//
// Classification (tier):
//   main      — legitimate public facility that meets the source's main-directory criteria; shown on the main map.
//               It counts toward the 25,000 goal only once it is Verified (research/VERIFICATION.md): a
//               record-specific check must confirm current operation. Dataset rows alone never do.
//   optional  — legitimate, reliably located public facility that is still useful but below the main criteria;
//               optional map layer, hidden by default; never counts.
//   held      — not imported now; kept with a reason for follow-up (stale data, placeholder values, unclear
//               access rules, temporarily out of service).
//   excluded  — not imported (commercial premises, private, paid below the standard, no reliable location,
//               permanently closed, duplicate).
//
// Checklist values come from research/VERIFICATION.md: dataset fields are "source_reported" (never
// "confirmed"); a missing field is "unknown"; an operator-wide official policy page can confirm a rule that the
// page says applies to all of that operator's sites (recorded as `program_rules` on the record's evidence).

const SR = 'source_reported', C = 'confirmed', U = 'unknown', NA = 'not_applicable';
const has = (v) => v != null && String(v).trim() !== '';
const yes = (v) => /^(1|y|yes|oui|true)$/i.test(String(v ?? '').trim());
const no = (v) => /^(0|n|no|non|false)$/i.test(String(v ?? '').trim());

/** Operator-wide rules stated on the operator's own official page (checked 2026-12-13). */
export const PROGRAM_RULES = {
  'paris-sanisettes-free': {
    url: 'https://www.paris.fr/pages/les-toilettes-publiques-a-paris-27216',
    applies: 'Ville de Paris automatic public toilets (type "Sanisette")',
    rule: 'Free service ("La gratuité des sanisettes a été décidée en 2006"). Page updated 2024-11-28.',
  },
  'nyc-aging-oac': {
    url: 'https://www.nyc.gov/site/dfta/services/older-adult-center.page',
    applies: 'NYC Aging older adult centers',
    rule: 'Membership is free and open to all New Yorkers aged 60 and older.',
    access: 'Free membership for New Yorkers aged 60 and older (NYC Aging).',
  },
  'nypl-computers': {
    url: 'https://gopher.nypl.org/help/computers-internet-and-wireless-access/reserving-computer',
    applies: 'New York Public Library locations',
    rule: 'A valid library card is required to use a computer at any NYPL location.',
    access: 'NYPL library card required to use the computers (cards are free for anyone who lives, works, attends school or pays property taxes in New York State).',
  },
  'bpl-computers': {
    url: 'https://bklynlibrary.org/use-the-library/computer-reservations',
    applies: 'Brooklyn Public Library locations',
    rule: 'Library card, or a $1 Guest Pass (two 30-minute sessions) printed at a kiosk.',
    access: 'Brooklyn Public Library card, or a $1 Guest Pass for two 30-minute sessions.',
  },
  'qpl-computers': {
    url: 'https://www.queenslibrary.org/about-us/services/computers',
    applies: 'Queens Public Library locations',
    rule: 'Public workstations require a Queens Public Library card number and PIN (with stated exceptions).',
    access: 'Queens Public Library card and PIN required for most public computers.',
  },
  'nyc-parks-rec': {
    url: 'https://php-cms.nycgovparks.org/programs/recreation-centers/membership',
    applies: 'NYC Parks recreation centers',
    rule: 'Recreation center membership required; free under 25; $25/year for seniors 62+, people with disabilities and veterans; adult fees vary by center.',
    access: 'NYC Parks recreation center membership required (free under 25; $25/year for 62+, people with disabilities and veterans; adult fees vary).',
  },
};

// Paris "horaire" values that are a range under 3 hours (e.g. "00h00 - 01h00", "21h59 - 22h00") are placeholders.
export function parisHoursOk(h) {
  if (/24\s*\/\s*24/.test(h) || /horaires du parc/i.test(h)) return true;
  const m = h.match(/(\d{1,2})h(\d{2})\s*-\s*(\d{1,2})h(\d{2})/);
  if (!m) return false;
  let mins = (+m[3] * 60 + +m[4]) - (+m[1] * 60 + +m[2]);
  if (mins < 0) mins += 1440;
  return mins >= 180;
}

// Australian "OpeningHours" counts as published hours when it states times or 24 hours;
// "Variable hours", "Daylight hours", "Unknown" and blanks do not.
// "Park or reserve" — not "Car park".
const isPark = (t) => /park or reserve|^park\b|\breserve\b/i.test(t) && !/car ?park|caravan/i.test(t);

export function auHoursPublished(h) {
  const t = String(h ?? '').replace(/^OPEN:\s*/i, '').trim();
  if (!t || /^(variable|unknown|daylight|dawn|varies|seasonal|see )/i.test(t)) return false;
  return /24 ?hours|\d{1,2}(:\d{2})? ?(am|pm)|\d{1,2}:\d{2}|\d{3,4} ?(-|to) ?\d{3,4}/i.test(t);
}

export const POLICY = {
  'paris-toilets': {
    registry: 'paris-sanisettes', licence: /odbl|open database/i, operatorDataset: true,
    attribution: 'Contains information from Sanisettes de Paris (Ville de Paris, opendata.paris.fr), which is made available here under the Open Database License (ODbL).',
    select(m, r) {
      const t = String(r.type ?? '');
      if (!/en service/i.test(r.statut ?? '')) return { tier: 'held', reason: `dataset status "${r.statut}" (may be temporary; not marked permanently closed)` };
      if (/lavatory|payant/i.test(t)) return { tier: 'held', reason: 'paid toilet run by a contractor; price and hours to confirm' };
      if (m.hours_text && !parisHoursOk(m.hours_text)) return { tier: 'held', reason: `hours value looks like a placeholder ("${m.hours_text}")` };
      if (/urinoir/i.test(t)) return { tier: 'optional', reason: 'urinal only' };
      if (!m.hours_text) return { tier: 'optional', reason: 'no opening hours in the dataset' };
      if (m.accessibility !== 'accessible') return { tier: 'optional', reason: 'not wheelchair accessible per the dataset' };
      return { tier: 'main', reason: 'in service per the dataset, real opening hours, step-free access per the dataset' };
    },
    checklist(m, r) {
      const sanisette = /sanisette/i.test(r.type ?? '');
      return {
        exists: SR, exact_location: SR, operator: SR, public_access: SR, status: SR,
        hours: m.hours_text && parisHoursOk(m.hours_text) ? SR : U, accessibility: has(r.acces_pmr) ? SR : U,
        cost: sanisette ? C : U, access_restrictions: U, seasonal: U, contact: NA,
      };
    },
    programRules: (m, r) => (/sanisette/i.test(r.type ?? '') ? ['paris-sanisettes-free'] : []),
  },
  'paris-fountains': {
    registry: 'paris-fontaines', licence: /odbl|open database/i, operatorDataset: true,
    attribution: 'Contains information from Fontaines à boire (Eau de Paris / Ville de Paris, opendata.paris.fr), which is made available here under the Open Database License (ODbL).',
    select(m, r) {
      if (String(r.dispo ?? '').toUpperCase() !== 'OUI') return { tier: 'held', reason: `not available per the dataset: ${r.motif_ind || r.dispo}` };
      return { tier: 'optional', reason: 'drinking fountains are an optional map layer only' };
    },
    checklist: () => ({ exists: SR, exact_location: SR, operator: SR, public_access: SR, status: SR, hours: U, seasonal: U }),
  },
  'melbourne-toilets': {
    registry: 'melbourne-toilets', licence: /cc|creative commons/i, operatorDataset: true,
    attribution: 'Contains information from Public toilets, City of Melbourne (data.melbourne.vic.gov.au), CC BY 4.0.',
    select: () => ({ tier: 'held', reason: 'dataset last updated 2024-08; current operation not established' }),
    checklist: (m) => ({ exists: SR, exact_location: SR, operator: SR, public_access: SR, status: U, hours: U, cost: U, accessibility: m.accessibility !== 'unknown' ? SR : U, access_restrictions: U, seasonal: U, contact: NA }),
  },
  'melbourne-fountains': {
    registry: 'melbourne-fountains', licence: /cc|creative commons/i, operatorDataset: true,
    attribution: 'Contains information from Drinking fountains, City of Melbourne (data.melbourne.vic.gov.au), CC BY 4.0.',
    select: () => ({ tier: 'optional', reason: 'drinking fountains are an optional map layer only' }),
    checklist: () => ({ exists: SR, exact_location: SR, operator: SR, public_access: SR, status: SR, hours: U, seasonal: U }),
  },
  'nyc-computer-centers': {
    registry: 'nyc-pcc', licence: /nyc open data/i, operatorDataset: true,
    attribution: 'Data: Citywide Public Computer Centers, City of New York (NYC Open Data).',
    agencyRule(r) {
      const a = String(r.oversight_agency ?? '');
      if (/NYC Aging/i.test(a)) return 'nyc-aging-oac';
      if (/NYPL|New York Public Library/i.test(a)) return 'nypl-computers';
      if (/BPL|Brooklyn Public Library/i.test(a)) return 'bpl-computers';
      if (/QPL|Queens Public Library/i.test(a)) return 'qpl-computers';
      if (/Parks/i.test(a)) return 'nyc-parks-rec';
      return null;
    },
    select(m, r) {
      if (!/currently open/i.test(r.status ?? '')) return { tier: 'held', reason: `dataset status "${r.status}"` };
      const rule = this.agencyRule(r);
      if (!rule) return { tier: 'held', reason: `${r.oversight_agency || 'agency not stated'}: who may use the centre is not stated on an official page checked so far` };
      return { tier: 'main', reason: `public computers; access rule from ${PROGRAM_RULES[rule].applies}` };
    },
    checklist(m, r) {
      const rule = this.agencyRule(r);
      return {
        exists: SR, exact_location: SR, operator: SR, public_access: rule ? C : U, services: SR, status: SR,
        hours: m.hours_text ? SR : U, accessibility: m.accessibility !== 'unknown' ? SR : U,
        cost: rule === 'nyc-aging-oac' || rule === 'nyc-parks-rec' ? C : U,
        access_restrictions: rule ? C : U, contact: m.contact_phone ? SR : U,
      };
    },
    programRules(m, r) { const x = this.agencyRule(r); return x ? [x] : []; },
    enrich(m, r) {
      const x = this.agencyRule(r);
      if (!x) return m;
      const out = { ...m, access_requirements: PROGRAM_RULES[x].access };
      if (x === 'nyc-aging-oac') Object.assign(out, { audiences: ['older_adults'], min_age: 60, cost_type: 'free' });
      if (x === 'nyc-parks-rec') out.cost_type = 'varies';
      return out;
    },
  },
  'toronto-libraries': {
    registry: 'toronto-libraries', licence: /open.government.licen[cs]e.*toronto/i, operatorDataset: true,
    attribution: 'Contains information licensed under the Open Government Licence – Toronto. Contains information licensed under the Open Government Licence - Toronto Public Library.',
    select: () => ({ tier: 'main', reason: "physical public library branch in the operator's own data" }),
    checklist: (m) => ({
      exists: SR, exact_location: SR, operator: SR, public_access: SR, status: SR,
      hours: m.hours_text ? SR : U, accessibility: U, cost: U, services: SR, access_restrictions: U, contact: m.contact_phone ? SR : U,
    }),
  },
  'buenos-aires-libraries': {
    registry: 'caba-bibliotecas', licence: /cc|creative commons|atribuci/i, operatorDataset: false,
    attribution: 'Fuente: Gobierno de la Ciudad de Buenos Aires — Bibliotecas (data.buenosaires.gob.ar), CC BY 2.5 AR.',
    select: () => ({ tier: 'held', reason: 'mixes public and private libraries; no hours or access rules in the file' }),
    checklist: () => ({ exists: SR, exact_location: SR, operator: U, public_access: U, status: U, hours: U, accessibility: U, cost: U, services: U, access_restrictions: U, contact: U }),
  },
  'singapore-community-clubs': {
    registry: 'sg-community-clubs', licence: /singapore open data/i, operatorDataset: true,
    attribution: "Contains information from Community Clubs accessed on {date} from data.gov.sg (People's Association), which is made available under the terms of the Singapore Open Data Licence version 1.0 https://data.gov.sg/open-data-licence",
    select: () => ({ tier: 'held', reason: "who may use the clubs is not stated on the People's Association pages checked" }),
    checklist: () => ({ exists: SR, exact_location: SR, operator: SR, public_access: U, status: SR, hours: U, accessibility: U, cost: U, services: U, access_restrictions: U, contact: U }),
  },
  'singapore-sport-facilities': {
    registry: 'sg-sport-facilities', licence: /singapore open data/i, operatorDataset: true,
    attribution: 'Contains information from SportSG Sport Facilities accessed on {date} from data.gov.sg (Sport Singapore), which is made available under the terms of the Singapore Open Data Licence version 1.0 https://data.gov.sg/open-data-licence',
    select: () => ({ tier: 'held', reason: 'dataset last updated 2025-11; current status not established' }),
    checklist: () => ({ exists: SR, exact_location: SR, operator: SR, public_access: U, status: U, hours: U, accessibility: U, cost: U, services: U, access_restrictions: U, contact: U }),
  },
  'taipei-toilets': {
    registry: 'taipei-toilets', licence: /open government data license/i, operatorDataset: true,
    attribution: '臺北市政府環境保護局 2026 臺北市公廁點位資訊。此開放資料依政府資料開放授權條款 (Open Government Data License) 進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。政府資料開放授權條款：https://data.gov.tw/license',
    select(m) {
      const k = m.subcategory ?? '';
      if (/加油|餐飲|百貨|商場|購物|超市|量販|便利|旅館|飯店|旅宿|民宿|銀行|私人|營業|零售/.test(k)) return { tier: 'excluded', reason: `commercial premises: ${k}` };
      if (!m.organization?.name) return { tier: 'held', reason: 'managing unit (管理單位) not stated' };
      if (/公園|綠地|交通|捷運|車站|轉運|停車|市場|機關|公有|觀光|風景|遊憩|河濱|廣場|體育|運動|醫院|文化|圖書|社教|活動中心|公共/.test(k)) {
        return m.accessibility === 'accessible' ? { tier: 'main', reason: `public site (${k}) with an accessible stall per the register` } : { tier: 'optional', reason: `public site (${k}), no accessible stall in the register` };
      }
      return { tier: 'excluded', reason: `other site type: ${k || 'not stated'}` };
    },
    checklist: (m) => ({ exists: SR, exact_location: SR, operator: SR, public_access: SR, status: SR, hours: U, accessibility: m.accessibility !== 'unknown' ? SR : U, cost: U, access_restrictions: U, seasonal: U, contact: NA }),
  },
  'australia-toilets': {
    registry: 'au-toilet-map', licence: /creative commons attribution|cc.?by/i, operatorDataset: false,
    reportOnly: true, // BLOCKED — LICENCE REVIEW REQUIRED (research/sources/AU-TOILET-MAP.md): no batch is written
    attribution: 'National Public Toilet Map, Australian Government Department of Health, Disability and Ageing (data.gov.au).',
    select(m, r) {
      const t = String(r.FacilityType ?? '');
      const changing = yes(r.ChangingPlaces), accessible = yes(r.Accessible), paid = yes(r.PaymentRequired);
      const published = auHoursPublished(r.OpeningHours);
      if (/service station|petrol|shopping|food outlet|restaurant|caf[eé]|hotel|motel|club|pub|caravan|retail|shop/i.test(t) && !changing) return { tier: 'excluded', reason: `commercial premises: ${t}` };
      if (/\bprivate\b/i.test(`${t} ${r.AccessNote ?? ''}`)) return { tier: 'excluded', reason: 'private facility (stated in the record)' };
      if (paid && !changing) return { tier: 'excluded', reason: 'payment required (not a Changing Places facility)' };
      if (changing) return { tier: 'main', reason: 'Changing Places facility' };
      if (accessible && /beach|foreshore/i.test(t)) return { tier: 'main', reason: 'accessible toilet at a beach' };
      if (accessible && /train|railway|bus|ferry|airport|transit|tram/i.test(t)) return { tier: 'main', reason: 'accessible toilet at a public transport facility' };
      if (accessible && /rest area/i.test(t)) return { tier: 'main', reason: 'accessible toilet at a public rest area' };
      if (accessible && isPark(t) && published) return { tier: 'main', reason: 'accessible park toilet with published hours' };
      if (/park|reserve|beach|foreshore|train|railway|bus|ferry|airport|rest area|community|library|sport|recreation|picnic|playground|tourist|visitor|camp|car park|jetty|swimming|cemetery/i.test(t) || accessible)
        return { tier: 'optional', reason: accessible ? `accessible, below the main criteria (${t || 'type not stated'}${isPark(t) ? ', no published hours' : ''})` : `public site type "${t}", not accessible` };
      return { tier: 'excluded', reason: `site type "${t || 'not stated'}", not accessible` };
    },
    checklist: (m, r) => ({
      exists: SR, exact_location: SR, operator: U, public_access: SR, status: SR,
      hours: auHoursPublished(r.OpeningHours) ? SR : U, accessibility: yes(r.Accessible) ? SR : U, // "False" may mean not recorded
      cost: yes(r.PaymentRequired) || no(r.PaymentRequired) ? SR : U, access_restrictions: has(r.KeyRequired) ? SR : U, seasonal: U, contact: U,
    }),
  },
};
