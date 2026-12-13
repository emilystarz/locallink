#!/usr/bin/env node
// Read-only helper for research: downloads each URL in research/sources/probe.txt and prints its
// structure (record count, field names, first records; CKAN package listings show their files).
// Runs in GitHub Actions, which can reach official open-data portals. Nothing is written anywhere.
import { readFileSync } from 'node:fs';
const urls = readFileSync(new URL('../research/sources/probe.txt', import.meta.url), 'utf8').split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
const short = (v) => JSON.stringify(v, null, 0).slice(0, 1800);
for (const url of urls) {
  console.log(`\n==== ${url}`);
  try {
    const res = await fetch(url, { headers: { 'user-agent': 'LocalLink research probe (github.com/emilystarz/locallink)', accept: '*/*' }, signal: AbortSignal.timeout(60000) });
    const text = await res.text();
    console.log(`status ${res.status} · ${res.headers.get('content-type')} · ${text.length} bytes · last-modified ${res.headers.get('last-modified')}`);
    let j = null;
    try { j = JSON.parse(text); } catch { /* not JSON */ }
    if (j?.result?.resources) {
      const p = j.result;
      console.log(`CKAN package: ${p.title} · modified ${p.metadata_modified} · org ${p.organization?.title}`);
      for (const r of p.resources) console.log(`  - [${r.format}] ${r.name} · ${r.last_modified ?? r.created} · ${r.url}`);
    } else if (j?.result?.results) {
      for (const p of j.result.results.slice(0, 15)) console.log(`  * ${p.name} · ${p.title} · ${p.metadata_modified} · ${p.resources?.length} files`);
    } else if (j) {
      const arr = Array.isArray(j) ? j : j.features ?? j.results ?? j.records ?? j.data ?? j.items ?? null;
      if (Array.isArray(arr)) {
        console.log(`records: ${arr.length}${j.total_count ? ` (total_count ${j.total_count})` : ''}`);
        const keys = new Set(); arr.slice(0, 50).forEach((x) => Object.keys(x?.properties ?? x ?? {}).forEach((k) => keys.add(k)));
        console.log(`fields: ${[...keys].join(', ')}`);
        arr.slice(0, 2).forEach((x) => console.log('  ' + short(x)));
      } else console.log('json keys: ' + Object.keys(j).join(', ') + '\n  ' + short(j));
    } else {
      if (/<html/i.test(text)) { const i = text.search(/Food Bank of Alaska/i); console.log('  html excerpt: ' + text.slice(Math.max(0, i - 1500), i + 2500).replace(/\s+/g, ' ')); }
      const lines = text.split(/\r?\n/);
      console.log(`lines: ${lines.length}`);
      lines.slice(0, 4).forEach((l) => console.log('  ' + l.slice(0, 900)));
    }
  } catch (e) { console.log(`ERROR ${e.message}`); }
}
