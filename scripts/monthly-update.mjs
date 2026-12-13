// LocalLink monthly update — run by .github/workflows/monthly-update.yml (or `npm run update:monthly`).
//
// What it does (and does not do):
//  1. Re-checks the source link of every AI Found listing and organization, politely
//     (respects robots.txt, ~1 request/second, identifies itself).
//     - Reachable  -> records "last checked" and clears the failure counter.
//     - 404/410 or the website no longer exists -> adds one failure. After 3 monthly failures in a row
//       the listing is marked Needs Review. It is NEVER deleted.
//     - Blocked/slow/temporary errors (403, 429, 5xx, timeouts) -> inconclusive, nothing changes.
//  2. Marks listings whose deadline has passed as expired (they stay in the database and keep their reviews).
//  3. Flags AI Found listings whose deadline passed more than 30 days ago as Needs Review, because the
//     next cycle's details have not been confirmed. Deadlines are never invented or moved.
//  4. Reads public RSS/Atom feeds listed in automation/sources.json and adds genuinely new items as
//     AI Found + Unverified listings, only when they have a title, link and description.
//  5. Reports possible duplicates (it does not merge them).
//  6. Writes a summary row to update_runs, shown on the About page.
//
// It needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY as environment variables (GitHub Actions secrets).
// The service-role key is only ever used here, never in the website.
import { createClient } from '@supabase/supabase-js';
import { readFileSync, existsSync } from 'node:fs';

const URL_ = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const DRY = process.argv.includes('--dry-run');
const UA = `LocalLinkBot/1.0 (+${process.env.SITE_URL || 'https://github.com/' + (process.env.GITHUB_REPOSITORY || 'locallink')}; monthly link check)`;
const FAILS_BEFORE_REVIEW = 3;

if (URL_ && !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(URL_)) {
  console.log('::error::The Supabase project URL is not valid. It should look like https://abcdefgh.supabase.co (check the VITE_SUPABASE_URL repository variable).');
  process.exit(1);
}
if (/\s/.test(KEY)) {
  console.log('::error::SUPABASE_SERVICE_ROLE_KEY contains spaces or line breaks. Re-create the secret and paste only the single sb_secret_... key.');
  process.exit(1);
}
if (!URL_ || !KEY) {
  console.log('::notice::SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set. Skipping the monthly update (the website keeps working).');
  process.exit(0);
}
const db = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const today = new Date().toISOString().slice(0, 10);
const summary = { checked: 0, reachable: 0, failed: 0, inconclusive: 0, skipped_robots: 0, marked_needs_review: 0, expired: 0, unexpired: 0, outdated_flagged: 0, discovered: 0, possible_duplicates: 0, errors: [] };

async function all(table, select = '*', filter = (q) => q) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await filter(db.from(table).select(select)).range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) return out;
  }
}

// ---------- polite fetching ----------
const robotsCache = new Map();
async function allowedByRobots(url) {
  let u;
  try { u = new URL(url); } catch { return false; }
  if (!robotsCache.has(u.origin)) {
    let rules = [];
    try {
      const res = await fetch(`${u.origin}/robots.txt`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
      if (res.ok) {
        const lines = (await res.text()).split(/\r?\n/);
        let applies = false;
        for (const raw of lines) {
          const line = raw.replace(/#.*/, '').trim();
          const [k, ...rest] = line.split(':');
          const v = rest.join(':').trim();
          if (/^user-agent$/i.test(k)) applies = v === '*' || /locallinkbot/i.test(v);
          else if (applies && /^disallow$/i.test(k) && v) rules.push(v);
          else if (applies && /^allow$/i.test(k) && v) rules.push('!' + v);
        }
      }
    } catch { /* no robots.txt -> allowed */ }
    robotsCache.set(u.origin, rules);
  }
  const path = u.pathname + u.search;
  let verdict = true; let longest = -1;
  for (const r of robotsCache.get(u.origin)) {
    const allow = r.startsWith('!');
    const p = allow ? r.slice(1) : r;
    if (path.startsWith(p.replace(/\*.*$/, '')) && p.length > longest) { longest = p.length; verdict = allow; }
  }
  return verdict;
}

async function check(url) {
  if (!(await allowedByRobots(url))) return 'robots';
  await sleep(1000);
  try {
    let res = await fetch(url, { method: 'HEAD', redirect: 'follow', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
    if (res.status === 405 || res.status === 403 || res.status === 400) {
      res = await fetch(url, { method: 'GET', redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'text/html' }, signal: AbortSignal.timeout(20000) });
    }
    if (res.status < 400) return 'ok';
    if (res.status === 404 || res.status === 410) return 'gone';
    return 'inconclusive';
  } catch (e) {
    const code = e?.cause?.code || e?.code || '';
    if (code === 'ENOTFOUND') return 'gone'; // the domain no longer exists
    return 'inconclusive';
  }
}

async function checkTable(table) {
  const rows = await all(table, 'id, source_url, website_url, check_failures, verification_status', (q) => q.eq('source_type', 'ai_found'));
  const cache = new Map();
  for (const row of rows) {
    const url = row.source_url || row.website_url;
    if (!url) continue;
    if (!cache.has(url)) cache.set(url, await check(url));
    const result = cache.get(url);
    summary.checked++;
    let patch = null;
    if (result === 'ok') { summary.reachable++; patch = { last_checked_at: new Date().toISOString(), check_failures: 0 }; }
    else if (result === 'gone') {
      summary.failed++;
      const fails = (row.check_failures ?? 0) + 1;
      patch = { check_failures: fails };
      if (fails >= FAILS_BEFORE_REVIEW && row.verification_status !== 'needs_review') {
        patch.verification_status = 'needs_review';
        summary.marked_needs_review++;
        if (table === 'resources' && !DRY) {
          await db.from('verification_evidence').insert({ resource_id: row.id, status_set: 'needs_review', evidence_url: url, note: `Automatic monthly check: the source link has not been reachable for ${fails} checks in a row.` });
        }
      }
    } else if (result === 'robots') summary.skipped_robots++;
    else summary.inconclusive++;
    if (patch && !DRY) {
      const { error } = await db.from(table).update(patch).eq('id', row.id);
      if (error) summary.errors.push(`${table} ${row.id}: ${error.message}`);
    }
  }
}

// ---------- deadlines ----------
async function deadlines() {
  const rows = await all('resources', 'id, deadline, availability, is_expired, source_type, verification_status', (q) => q.not('deadline', 'is', null));
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  for (const r of rows) {
    const passed = r.deadline < today && !['rolling', 'ongoing'].includes(r.availability);
    const patch = {};
    if (passed && !r.is_expired) { patch.is_expired = true; summary.expired++; }
    if (!passed && r.is_expired && r.deadline >= today) { patch.is_expired = false; summary.unexpired++; }
    if (passed && r.source_type === 'ai_found' && r.deadline < monthAgo && r.verification_status !== 'needs_review') {
      patch.verification_status = 'needs_review';
      summary.outdated_flagged++;
      if (!DRY) await db.from('verification_evidence').insert({ resource_id: r.id, status_set: 'needs_review', note: 'Automatic monthly check: the listed deadline passed more than 30 days ago and the next cycle has not been confirmed.' });
    }
    if (Object.keys(patch).length && !DRY) {
      const { error } = await db.from('resources').update(patch).eq('id', r.id);
      if (error) summary.errors.push(`deadline ${r.id}: ${error.message}`);
    }
  }
}

// ---------- discovery from public feeds ----------
const decode = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
const strip = (s) => decode(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const tag = (xml, name) => { const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i')); return m ? strip(m[1]) : ''; };
const normKey = (s) => (s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const normUrl = (u) => (u || '').toLowerCase().trim().replace(/^https?:\/\/(www\.)?/, '').replace(/#.*$/, '').replace(/\/+$/, '');

function parseFeed(xml) {
  const items = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  for (const b of blocks) {
    let link = tag(b, 'link');
    if (!link) { const m = b.match(/<link[^>]*href="([^"]+)"/i); link = m ? decode(m[1]) : ''; }
    items.push({ title: tag(b, 'title'), link: link.trim(), description: tag(b, 'description') || tag(b, 'summary') || tag(b, 'content') });
  }
  return items;
}

async function discover() {
  const path = new URL('../automation/sources.json', import.meta.url);
  if (!existsSync(path)) return;
  const { feeds = [] } = JSON.parse(readFileSync(path, 'utf8'));
  if (!feeds.length) { console.log('No discovery feeds configured in automation/sources.json.'); return; }
  const existing = await all('resources', 'title_key, url_key, country_code');
  const urls = new Set(existing.map((r) => r.url_key).filter(Boolean));
  const titles = new Set(existing.map((r) => `${r.title_key}|${r.country_code}`));
  for (const feed of feeds) {
    try {
      if (!(await allowedByRobots(feed.url))) { summary.skipped_robots++; continue; }
      const res = await fetch(feed.url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) { summary.errors.push(`feed ${feed.url}: HTTP ${res.status}`); continue; }
      const items = parseFeed(await res.text()).slice(0, feed.max_items ?? 20);
      for (const it of items) {
        if (!it.title || !/^https?:\/\//.test(it.link) || it.description.length < 20) continue; // not enough information
        if (urls.has(normUrl(it.link)) || titles.has(`${normKey(it.title)}|${feed.country_code}`)) continue;
        const row = {
          title: it.title.slice(0, 160), description: it.description.slice(0, 600), category: feed.category,
          country_code: feed.country_code, region: feed.region ?? null, city: feed.city ?? null, lat: feed.lat ?? null, lng: feed.lng ?? null,
          location_precision: feed.location_precision ?? 'city', mode: feed.mode ?? 'in_person', language: feed.language ?? 'en',
          website_url: it.link, source_url: it.link, organization_id: feed.organization_id ?? null,
          source_type: 'ai_found', verification_status: 'unverified', last_checked_at: new Date().toISOString(),
          details: `Found automatically in the public feed ${new URL(feed.url).hostname}. Check the source for eligibility, cost and deadlines.`,
        };
        if (!DRY) {
          const { error } = await db.from('resources').insert(row);
          if (error) { summary.errors.push(`insert from ${feed.url}: ${error.message}`); continue; }
        }
        urls.add(normUrl(it.link)); titles.add(`${normKey(it.title)}|${feed.country_code}`);
        summary.discovered++;
      }
    } catch (e) {
      summary.errors.push(`feed ${feed.url}: ${e.message}`);
    }
  }
}

async function duplicates() {
  const rows = await all('resources', 'id, title_key, url_key, country_code, city');
  const seen = new Map();
  for (const r of rows) {
    const k = `${r.title_key}|${r.country_code}|${normKey(r.city)}`;
    if (seen.has(k)) summary.possible_duplicates++;
    else seen.set(k, r.id);
  }
}

const { data: run } = DRY ? { data: null } : await db.from('update_runs').insert({ status: 'running' }).select('id').single();
let status = 'success';
for (const [name, step] of [['check resources', () => checkTable('resources')], ['check organizations', () => checkTable('organizations')], ['deadlines', deadlines], ['discovery', discover], ['duplicates', duplicates]]) {
  try {
    console.log(`> ${name}`);
    await step();
  } catch (e) {
    status = 'partial';
    summary.errors.push(`${name}: ${e.message}`);
    console.error(`${name} failed:`, e);
  }
}
if (summary.errors.length && status === 'success') status = 'partial';
summary.errors = summary.errors.slice(0, 50);
console.log(JSON.stringify(summary, null, 2));
if (run && !DRY) await db.from('update_runs').update({ status, finished_at: new Date().toISOString(), summary }).eq('id', run.id);
if (summary.errors.length) {
  console.log(`::warning::The monthly update finished with ${summary.errors.length} error(s); see the log above.`);
  if (!run && !DRY) process.exit(1); // could not even record the run: make the failure visible in GitHub
}
