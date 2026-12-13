#!/usr/bin/env node
// Writes public/data/paris-odbl-extract.json: every record LocalLink derived from ODbL-licensed Paris datasets,
// with every stored field, offered under ODbL 1.0 as section 4.6 of the licence requires
// (see research/sources/ODBL-PARIS.md). Runs before each site build. Reads only public rows with the public key.
import { mkdirSync, writeFileSync } from 'node:fs';

const url = process.env.VITE_SUPABASE_URL, key = process.env.VITE_SUPABASE_ANON_KEY;
const out = new URL('../public/data/paris-odbl-extract.json', import.meta.url);
mkdirSync(new URL('../public/data/', import.meta.url), { recursive: true });
const SOURCES = ['paris-sanisettes', 'paris-fontaines'];
// account and moderation fields are not part of the Paris-derived data
const DROP = new Set(['submitted_by', 'hidden', 'report_count', 'review_count', 'recommendation_count', 'rating_avg', 'search_vector']);
let records = [], note = null;
if (!url || !key) note = 'Database not configured at build time; no records.';
else {
  for (let from = 0; ; from += 1000) {
    const res = await fetch(`${url}/rest/v1/resources?select=*&source_key=in.(${SOURCES.join(',')})&order=id`, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Range: `${from}-${from + 999}` },
    });
    if (!res.ok) { note = `Not available yet (${res.status}); no Paris-derived records are published.`; records = []; break; }
    const rows = await res.json();
    records.push(...rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !DROP.has(k)))));
    if (rows.length < 1000) break;
  }
}
writeFileSync(out, JSON.stringify({
  title: 'LocalLink — records derived from Ville de Paris open data',
  licence: 'Open Database License (ODbL) 1.0 — https://opendatacommons.org/licenses/odbl/1-0/',
  notice: 'Contains information from Sanisettes de Paris and Fontaines à boire (Ville de Paris / Eau de Paris, opendata.paris.fr), which is made available here under the Open Database License (ODbL). This extract is a Derivative Database and is itself offered under ODbL 1.0.',
  sources: ['https://opendata.paris.fr/explore/dataset/sanisettesparis/', 'https://opendata.paris.fr/explore/dataset/fontaines-a-boire/'],
  method: 'https://github.com/emilystarz/locallink/blob/main/scripts/harvest-open-data.mjs',
  generated: new Date().toISOString(),
  count: records.length,
  ...(note ? { note } : {}),
  records,
}, null, 1));
console.log(`ODbL extract: ${records.length} records${note ? ` (${note})` : ''}`);
