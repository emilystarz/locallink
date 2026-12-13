// Reads official pages for record evidence and prints the passages that matter (hours, notices, access rules,
// accessibility, licence wording) with HTTP status, final URL and any "last updated" signal.
// Read-only. robots.txt respected (LocalLinkVerifier UA), 2 s between requests to the same host, no retries.
// A failed or refused fetch is reported as "not checked" — never as open or closed.
import { readFileSync, writeFileSync } from 'node:fs';
const [file, outFile, only] = process.argv.slice(2);
const UA = 'LocalLinkVerifier/1.0 (+https://github.com/emilystarz/locallink; record checks for a non-commercial community directory)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lastHit = new Map(), robots = new Map();
async function allowed(u) {
  const { origin, pathname, search } = new URL(u);
  if (!robots.has(origin)) {
    const rules = [];
    try {
      const r = await fetch(origin + '/robots.txt', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
      if (r.ok) { let applies = false, lastAgent = false;
        for (const raw of (await r.text()).split(/\r?\n/)) {
          const line = raw.replace(/#.*$/, '').trim(); if (!line) continue; const i = line.indexOf(':'); if (i < 0) continue;
          const k = line.slice(0, i).trim().toLowerCase(), v = line.slice(i + 1).trim();
          if (k === 'user-agent') { applies = (lastAgent && applies) || v === '*' || /locallink/i.test(v); lastAgent = true; continue; }
          lastAgent = false;
          if (applies && (k === 'allow' || k === 'disallow') && v) rules.push({ allow: k === 'allow', len: v.length,
            re: new RegExp('^' + v.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')) });
        } }
    } catch {}
    robots.set(origin, rules);
  }
  const hits = robots.get(origin).filter((x) => x.re.test(pathname + search)).sort((a, b) => b.len - a.len || b.allow - a.allow);
  return !hits.length || hits[0].allow;
}
const KEYS = /(please note|notice|alert|hours|open today|closed|closure|renovat|relocat|temporar|reopen|now open|accessib|wheelchair|elevator|washroom|computer|wi-?fi|library card|guest pass|membership|residen|age[sd]? \d|free|fee|\$\d|licen[cs]e|attribution|contains information|copyright|logo|trademark|endorse|third.party|personal information|last (updated|modified)|updated on|version)/gi;
const targets = JSON.parse(readFileSync(file, 'utf8')).pages.filter((t) => !only || only.split(',').some((o) => t.group === o || t.key === o || t.url.includes(o)));
const out = [];
for (const t of targets) {
  const r = { ...t, accessed: new Date().toISOString() };
  try {
    if (!(await allowed(t.url))) { r.outcome = 'not checked: robots.txt disallows'; out.push(r); console.log(`\n### ${t.key}: ${r.outcome}`); continue; }
    const host = new URL(t.url).host, wait = (lastHit.get(host) ?? 0) + 2000 - Date.now(); if (wait > 0) await sleep(wait); lastHit.set(host, Date.now());
    const res = await fetch(t.url, { headers: { 'User-Agent': UA, Accept: t.json ? 'application/json' : 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(25000) });
    r.http = res.status; r.final_url = res.url; r.last_modified = res.headers.get('last-modified');
    const body = res.ok ? await res.text() : '';
    if (t.json && body) {
      try { const j = JSON.parse(body); const p = j.result ?? j;
        r.json = { title: p.title ?? p.name, license: p.license_title ?? p.license ?? p.metadata?.license ?? null, license_id: p.license_id ?? null,
          modified: p.metadata_modified ?? p.rowsUpdatedAt ?? p.viewLastModified ?? null, refresh: p.refresh_rate ?? p.metadata?.custom_fields?.['Update']?.['Update Frequency'] ?? null,
          owner: p.organization?.title ?? p.owner_division ?? p.attribution ?? null, attribution: p.attribution ?? null,
          resources: (p.resources ?? []).map((x) => ({ name: x.name, format: x.format, modified: x.last_modified ?? x.created })).slice(0, 8) };
      } catch { r.json = 'unparseable'; }
    }
    const meta = body.match(/<meta[^>]+(?:article:modified_time|og:updated_time|dateModified)[^>]+content="([^"]+)"/i) || body.match(/"dateModified"\s*:\s*"([^"]+)"/);
    r.page_modified = meta?.[1] ?? null;
    const text = body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ').replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, "'").replace(/\s+/g, ' ').trim();
    r.title = (body.match(/<title[^>]*>([^<]*)/i)?.[1] ?? '').trim();
    r.name_found = t.name ? text.toLowerCase().includes(t.name.toLowerCase()) : null;
    r.address_found = t.address ? text.toLowerCase().includes(t.address.toLowerCase()) : null;
    const snips = []; let m; const seen = new Set(); KEYS.lastIndex = 0;
    while ((m = KEYS.exec(text)) && snips.length < 30) {
      const s = Math.max(0, m.index - 160), e = Math.min(text.length, m.index + 200), key = Math.floor(s / 250);
      if (seen.has(key)) continue; seen.add(key); snips.push(text.slice(s, e));
    }
    // Structured blocks for operator page layouts we know (whole block, not a keyword window)
    const block = (start, len) => { const i = text.indexOf(start); return i < 0 ? null : text.slice(i, i + len); };
    r.blocks = {
      hours: block('Hours & Information', 520) ?? block('Regular Hours', 260),
      notice: block('Please note:', 400),
      amenities: block('Amenities', 500) ?? block('Computers for Public Use', 300) ?? block('Technology', 300),
      accessibility: block('Accessibility Equipment', 300) ?? block('Partially Accessible', 220) ?? block('Fully Accessible', 220),
      history_starts_at: text.indexOf('History Year Details'),
    };
    r.snippets = snips; r.outcome = res.ok ? 'read' : `not checked: HTTP ${res.status}`;
  } catch (e) { r.outcome = `not checked: ${e.message}`; }
  out.push(r);
  console.log(`\n### ${t.group} / ${t.key} — ${r.outcome} — HTTP ${r.http ?? '-'} — ${r.final_url ?? t.url}`);
  console.log(`title: ${r.title ?? ''} | last-modified: ${r.last_modified ?? 'n/a'} | page modified: ${r.page_modified ?? 'n/a'} | name found: ${r.name_found} | address found: ${r.address_found}`);
  if (r.json) console.log('json: ' + JSON.stringify(r.json));
  for (const [k, v] of Object.entries(r.blocks ?? {})) if (v != null && v !== -1) console.log(`  [${k}] ${v}`);
  for (const s of r.snippets ?? []) console.log('  … ' + s);
}
if (outFile) writeFileSync(outFile, JSON.stringify(out, null, 1));
