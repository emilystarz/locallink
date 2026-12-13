#!/usr/bin/env node
// Record-specific page checks for candidate listings (research/VERIFICATION.md → "Record-specific page checks").
//   node scripts/check-pages.mjs <batch.json> [--out results.json]
// For each listing with a page on the operator's own site, fetches that page (robots.txt respected, one request per
// host every 2 s, 20 s timeout, identifying user agent) and records: HTTP status, final URL, whether the facility
// name and the street address or postal code appear, and closure words. A check confirms exists / exact_location /
// operator / status only when ALL hold: HTTP 200 on the operator's domain, name found, address or postal code
// found, no closure words. Nothing else (hours, cost, accessibility) is ever marked confirmed by this script.
import { readFileSync, writeFileSync } from 'node:fs';

const [file, ...rest] = process.argv.slice(2);
const outFile = rest[rest.indexOf('--out') + 1] && rest.includes('--out') ? rest[rest.indexOf('--out') + 1] : null;
const UA = 'LocalLinkVerifier/1.0 (+https://github.com/emilystarz/locallink; record checks for a non-commercial community directory)';
const OPERATOR_DOMAINS = {
  'toronto-libraries': ['tpl.ca', 'torontopubliclibrary.ca'],
  'nyc-pcc': ['nypl.org', 'bklynlibrary.org', 'queenslibrary.org', 'nycgovparks.org', 'nyc.gov'],
  // Paris: the only pages are park pages (url_fiche_equipement) — they describe the park, not the toilet, so they
  // never confirm a toilet's status. No operator domain is listed, so no Paris record is confirmed by this script.
  'paris-sanisettes': [],
};
const CLOSURE = /(permanently closed|temporarily closed|closed until|closed for (renovation|construction|repairs)|branch is closed|location is closed|fermé définitivement|fermeture définitive|temporairement fermé|actuellement fermé)/i;
const batch = JSON.parse(readFileSync(file, 'utf8'));
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&amp;/g, '&').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lastHit = new Map(); const robotsCache = new Map();

async function allowed(u) {
  const { origin, pathname } = new URL(u);
  if (!robotsCache.has(origin)) {
    let rules = [];
    try {
      const r = await fetch(origin + '/robots.txt', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
      if (r.ok) {
        let applies = false;
        for (const line of (await r.text()).split(/\r?\n/)) {
          const [k, ...v] = line.split(':'); const val = v.join(':').trim(); const key = k.trim().toLowerCase();
          if (key === 'user-agent') applies = val === '*' || /locallink/i.test(val);
          else if (applies && key === 'disallow' && val) rules.push(val);
        }
      }
    } catch { rules = []; }
    robotsCache.set(origin, rules);
  }
  return !robotsCache.get(origin).some((p) => pathname.startsWith(p.replace(/\*.*$/, '')));
}
async function polite(u) {
  const host = new URL(u).host; const wait = (lastHit.get(host) ?? 0) + 2000 - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit.set(host, Date.now());
}

const results = [];
for (const l of batch.listings) {
  const url = l.website_url;
  const domains = OPERATOR_DOMAINS[l.source_key] ?? [];
  const r = { key: l.key, title: l.title, url: url ?? null, checked_at: new Date().toISOString() };
  if (!url) { r.outcome = 'no operator page in the data'; results.push(r); console.log(`not confirmed · ${l.title} · ${r.outcome}`); continue; }
  try {
    if (!(await allowed(url))) { r.outcome = 'robots.txt disallows this page; not fetched'; results.push(r); console.log(`not confirmed · ${l.title} · ${r.outcome}`); continue; }
    await polite(url);
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(20000) });
    r.http = res.status; r.final_url = res.url;
    const host = new URL(res.url).host.replace(/^www\./, '');
    r.operator_domain = domains.some((d) => host === d || host.endsWith('.' + d));
    const html = res.ok ? await res.text() : '';
    const text = norm(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '));
    const name = norm(String(l.title).replace(/^(Toronto Public Library|Public computers & Wi-Fi|Toilettes publiques|Sanisette \(toilette publique automatique\))\s*[–-]\s*/i, '').replace(/,\s*Paris.*$/, ''));
    r.name_found = name.length > 2 && text.includes(name);
    const street = norm((l.address_public ?? '').split(',')[0]);
    r.address_found = street.length > 4 && text.includes(street);
    const pc = norm(l.postal_code ?? (l.address_public ?? '').match(/\b([A-Z]\d[A-Z] ?\d[A-Z]\d|\d{5})\b/)?.[1] ?? '');
    r.postal_found = pc.length >= 5 && text.includes(pc);
    const closure = html.replace(/<[^>]+>/g, ' ').match(CLOSURE);
    r.closure_words = closure ? closure[0] : null;
    r.confirms = res.ok && r.operator_domain && r.name_found && (r.address_found || r.postal_found) && !closure;
    r.outcome = r.confirms ? 'confirmed: operator page live, name and address match, no closure notice'
      : !res.ok ? `page returned HTTP ${res.status}` : !r.operator_domain ? `page is not on the operator's domain (${host})`
      : closure ? `closure words on the page: "${closure[0]}"` : !r.name_found ? 'facility name not found on the page' : 'address / postal code not found on the page';
  } catch (e) { r.outcome = `fetch failed: ${e.message}`; }
  results.push(r);
  console.log(`${r.confirms ? 'CONFIRMED' : 'not confirmed'} · ${l.title} · ${r.outcome}`);
}
if (outFile) writeFileSync(outFile, JSON.stringify(results, null, 1));
console.log(`\n${results.filter((r) => r.confirms).length} of ${results.length} confirmed by a record-specific page check.`);
