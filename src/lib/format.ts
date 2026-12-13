import type { Resource } from './types';

/** All ISO 3166-1 alpha-2 codes; names are shown in the visitor's language via Intl.DisplayNames. */
export const COUNTRY_CODES = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ ' +
  'DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP ' +
  'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ ' +
  'OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ ' +
  'UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'
).split(' ');

const regionNames = new Map<string, Intl.DisplayNames>();
export function countryName(code: string | null | undefined, lang: string): string {
  if (!code) return '';
  try {
    let dn = regionNames.get(lang);
    if (!dn) {
      dn = new Intl.DisplayNames([lang, 'en'], { type: 'region' });
      regionNames.set(lang, dn);
    }
    return dn.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

const langNames = new Map<string, Intl.DisplayNames>();
export function languageName(code: string, lang: string): string {
  try {
    let dn = langNames.get(lang);
    if (!dn) {
      dn = new Intl.DisplayNames([lang, 'en'], { type: 'language' });
      langNames.set(lang, dn);
    }
    return dn.of(code) ?? code;
  } catch {
    return code;
  }
}

export function sortedCountries(lang: string): { code: string; name: string }[] {
  return COUNTRY_CODES.map((code) => ({ code, name: countryName(code, lang) })).sort((a, b) => a.name.localeCompare(b.name, lang));
}

export function currencyCodes(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf('currency');
  } catch {
    return ['USD', 'EUR', 'GBP', 'INR', 'BRL', 'MXN', 'JPY', 'CAD', 'AUD', 'ZAR', 'NGN', 'KES', 'EGP'];
  }
}

export function formatDate(iso: string | null | undefined, lang: string): string {
  if (!iso) return '';
  const d = iso.length === 10 ? new Date(iso + 'T00:00:00') : new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(lang, { year: 'numeric', month: 'short', day: 'numeric' }).format(d);
}

export function formatMoney(amount: number, currency: string, lang: string): string {
  try {
    return new Intl.NumberFormat(lang, { style: 'currency', currency }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function deadlinePassed(r: Pick<Resource, 'deadline'>): boolean {
  return Boolean(r.deadline && r.deadline < todayIso());
}

export function isClosed(r: Pick<Resource, 'deadline' | 'availability' | 'is_expired'> & { event_date?: string | null; event_end?: string | null }): boolean {
  const lastEventDay = r.event_end ?? r.event_date;
  return r.is_expired || r.availability === 'closed' || r.availability === 'permanently_closed' || r.availability === 'temporarily_closed'
    || deadlinePassed(r) || Boolean(lastEventDay && lastEventDay < todayIso());
}

export function placeLine(r: { city: string | null; region: string | null; country_code: string | null }, lang: string): string {
  return [r.city, r.region, countryName(r.country_code, lang)].filter(Boolean).join(', ');
}

/** Only allow http(s) links to be rendered as clickable. */
export function safeUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export function hostOf(u: string | null | undefined): string {
  try {
    return u ? new URL(u).hostname.replace(/^www\./, '') : '';
  } catch {
    return '';
  }
}

export function normalizeText(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}
