#!/usr/bin/env node
// Map load test against a disposable local Supabase seeded with ~32,000 synthetic places (tests/perf/seed-places.sql).
// Serves the built site (BASE_URL), drives the real map with Playwright and records, per scenario: database requests,
// rows and bytes received, time until the area is loaded, places held in memory, count bubbles, and heap size.
// OpenStreetMap tile requests are blocked so the test never loads the public tile servers.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const SET = process.env.PERF_SET ?? 'synthetic'; // 'real' = harvested official records only; 'synthetic' = + ~32,000 generated places

const BASE = process.env.BASE_URL ?? 'http://localhost:4173/';
const API = process.env.API_URL, KEY = process.env.ANON_KEY;
const md = []; const log = (s = '') => { console.log(s); md.push(s); };
let failures = 0;
const check = (c, label, d = '') => { if (!c) failures++; log(`- ${c ? 'PASS' : '**FAIL**'} — ${label}${d ? ` (${d})` : ''}`); };

const NETWORKS = {
  none: null,
  fast3g: { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 },
  slow3g: { offline: false, latency: 400, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8 },
};

async function session({ viewport, network = 'none', cpu = 1, label }) {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--enable-precise-memory-info'] }).catch(() => chromium.launch());
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
  await ctx.addInitScript(() => { window.__LL_TEST__ = true; });
  await ctx.route(/tile\.openstreetmap\.org|nominatim\.openstreetmap\.org/, (r) => r.abort());
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Network.enable');
  if (NETWORKS[network]) await cdp.send('Network.emulateNetworkConditions', NETWORKS[network]);
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  const net = { req: 0, sum: 0, bytes: 0, gz: 0, wire: 0, rows: 0, urls: [] };
  // bytes on the wire as the browser received them (compressed if the server compressed them)
  const mapReq = new Set();
  cdp.on('Network.responseReceived', (e) => { if (e.response.url.includes('/rest/v1/resources')) mapReq.add(e.requestId); });
  cdp.on('Network.loadingFinished', (e) => { if (mapReq.has(e.requestId)) { net.wire += e.encodedDataLength; mapReq.delete(e.requestId); } });
  page.on('response', async (res) => {
    const u = res.url();
    if (!u.includes('/rest/v1/resources')) return;
    const isSummary = u.includes('select=id%2Cdescription') || u.includes('select=id,description');
    if (!u.includes('lat=gte') && !isSummary) return;
    if (isSummary) net.sum++; else { net.req++; net.urls.push(u); }
    try { const b = await res.body(); net.bytes += b.length; net.gz += gzipSync(b).length; const j = JSON.parse(b.toString() || '[]'); net.rows += Array.isArray(j) ? j.length : 0; } catch { /* head request or aborted */ }
  });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const t0 = Date.now();
  await page.goto(BASE + '#/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__llMap && window.__llLoader, null, { timeout: 60000 });
  const settle = async () => {
    const s = Date.now();
    await page.waitForTimeout(400);
    await page.waitForFunction(() => { const l = window.__llLoader; return l && l.stats.inFlight === 0 && l.stats.queued === 0; }, null, { timeout: 180000 });
    await page.waitForTimeout(300);
    return Date.now() - s;
  };
  const metrics = async () => {
    const m = await cdp.send('Performance.getMetrics');
    const heap = m.metrics.find((x) => x.name === 'JSHeapUsedSize')?.value ?? 0;
    const st = await page.evaluate(() => ({ records: window.__llLoader.records.size, dense: window.__llLoader.getSnapshot().dense.length, ...window.__llLoader.stats,
      pins: document.querySelectorAll('.ll-pin').length, clusters: document.querySelectorAll('.marker-cluster').length }));
    return { heapMB: +(heap / 1048576).toFixed(1), ...st };
  };
  const go = async (lat, lng, z, hash) => {
    if (hash) { await page.evaluate((h) => { window.location.hash = h; }, hash); await page.waitForTimeout(300); }
    const r0 = net.req, s0r = net.sum, b0 = net.bytes, g0 = net.gz, w0 = net.wire, rows0 = net.rows;
    const t = Date.now();
    // time to first useful display: first new tile with places (or a count bubble) after the move
    const firstUseful = page.evaluate(() => new Promise((resolve) => {
      const l = window.__llLoader, s0 = l.stats.tilesLoaded + l.stats.tilesDense, t0 = performance.now();
      const tick = () => { if (l.stats.tilesLoaded + l.stats.tilesDense > s0 || (l.stats.inFlight === 0 && l.stats.queued === 0 && performance.now() - t0 > 600)) resolve(performance.now() - t0); else setTimeout(tick, 25); };
      tick();
    }));
    await page.evaluate(([a, b, c]) => window.__llMap.setView([a, b], c, { animate: false }), [lat, lng, z]);
    const wait = await settle();
    const fu = Math.round(await firstUseful);
    return { ...(await metrics()), ms: Date.now() - t, first: fu, settleMs: wait, requests: net.req - r0, summaries: net.sum - s0r, kb: +((net.bytes - b0) / 1024).toFixed(0),
      gzkb: +((net.gz - g0) / 1024).toFixed(0), wirekb: +((net.wire - w0) / 1024).toFixed(0), rows: net.rows - rows0 };
  };
  const firstLoad = await settle();
  return { browser, page, go, net, errors, metrics, label, firstMs: Date.now() - t0, firstLoad };
}

const rowsTable = [];
const row = (scenario, r) => { rowsTable.push(`| ${scenario} | ${r.first} | ${r.ms} | ${r.requests}${r.summaries ? ` + ${r.summaries}` : ''} | ${r.rows} | ${r.kb} | ${r.gzkb} | ${r.wirekb} | ${r.records} | ${r.dense} | ${r.pins} | ${r.clusters} | ${r.heapMB} |`); return r; };
const firstRow = (label, s, m) => rowsTable.push(`| ${label} | – | ${s.firstMs} | ${s.net.req}${s.net.sum ? ` + ${s.net.sum}` : ''} | ${s.net.rows} | ${(s.net.bytes / 1024).toFixed(0)} | ${(s.net.gz / 1024).toFixed(0)} | ${(s.net.wire / 1024).toFixed(0)} | ${m.records} | ${m.dense} | ${m.pins} | ${m.clusters} | ${m.heapMB} |`);
if (SET === 'real') {
  // A place added AFTER tile-counts.json was written (like a community submission between deploys) must still show at
  // far zoom. Insert one in an empty area of the world view, then check the world view loads it.
  const SVC = process.env.SERVICE_ROLE_KEY;
  if (SVC) {
    const ins = await fetch(`${API}/rest/v1/resources`, { method: 'POST', headers: { apikey: SVC, Authorization: `Bearer ${SVC}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ title: 'Perf test new place (after deploy)', description: 'Synthetic place added after the counts file, used only by the map test.', category: 'library', country_code: 'NZ', city: 'Test', lat: -45.0, lng: 170.5, mode: 'in_person', source_type: 'ai_found', verification_status: 'unverified', cost_type: 'unknown', availability: 'ongoing', source_key: 'perf-test' }) });
    const s0 = await session({ viewport: { width: 1300, height: 850 }, label: 'desktop' });
    const found = await s0.page.evaluate(() => [...window.__llLoader.records.values()].some((r) => r.title === 'Perf test new place (after deploy)'));
    check(ins.ok && found, 'a place added after the counts file was written appears in the world view (no new deploy needed)', `insert HTTP ${ins.status}`);
    await s0.browser.close();
  }

  // Realistic set: official records harvested from Toronto, NYC, Taipei and Melbourne, imported into the throwaway database.
  const s = await session({ viewport: { width: 1300, height: 850 }, label: 'desktop' });
  firstRow('Real data — desktop: first load, world view', s, await s.metrics());
  row('Real data — desktop: Toronto zoom 12', await s.go(43.7, -79.4, 12));
  row('Real data — desktop: NYC zoom 12', await s.go(40.72, -73.95, 12));
  row('Real data — desktop: Taipei zoom 13', await s.go(25.04, 121.54, 13));
  row('Real data — desktop: Melbourne zoom 14, optional layer on', await s.go(-37.81, 144.96, 14, '#/?layers=1'));
  check(s.errors.length === 0, 'real data: no page errors', s.errors.slice(0, 2).join(' | '));
  await s.browser.close();
  const m = await session({ viewport: { width: 390, height: 844 }, network: 'fast3g', cpu: 4, label: 'mobile' });
  firstRow('Real data — mobile (Fast 3G, CPU ×4): first load', m, await m.metrics());
  row('Real data — mobile (Fast 3G, CPU ×4): Toronto zoom 13', await m.go(43.66, -79.39, 13));
  row('Real data — mobile (Fast 3G, CPU ×4): Taipei zoom 14', await m.go(25.04, 121.54, 14));
  await m.browser.close();
  const w = await session({ viewport: { width: 1300, height: 850 }, network: 'slow3g', label: 'slow' });
  firstRow('Real data — Slow 3G: first load', w, await w.metrics());
  row('Real data — Slow 3G: Toronto zoom 11', await w.go(43.7, -79.4, 11));
  await w.browser.close();
} else {

log('# Map load test (disposable database, ~32,000 synthetic places)\n');
// reference: the old approach downloaded every listing
{
  const t = Date.now(); let bytes = 0, n = 0;
  for (let from = 0; ; from += 1000) {
    const res = await fetch(`${API}/rest/v1/resources?select=*&order=id`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Range: `${from}-${from + 999}` } });
    const b = await res.arrayBuffer(); bytes += b.byteLength; const j = JSON.parse(Buffer.from(b).toString()); n += j.length; if (j.length < 1000) break;
  }
  log(`Reference — old behaviour (download every listing, no throttling): ${n} rows, ${(bytes / 1048576).toFixed(1)} MB, ${Date.now() - t} ms, ${Math.ceil(n / 1000)} requests.\n`);
}

// ---- desktop, no throttling ----
{
  const s = await session({ viewport: { width: 1300, height: 850 }, label: 'desktop' });
  const first = await s.metrics();
  firstRow('Desktop: first load, world view ', s, first);
  check(first.dense > 0, 'world view: dense areas shown as count bubbles instead of downloading them', `${first.dense} bubbles`);
  const paris = row('Desktop: dense city (Paris, zoom 13)', await s.go(48.857, 2.35, 13));
  const sql = await fetch(`${API}/rest/v1/resources?select=id&category=eq.public_toilet&map_layer=eq.main&lat=gte.48.81&lat=lt.48.9&lng=gte.2.25&lng=lt.2.42&hidden=eq.false`, { headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Prefer: 'count=exact', Range: '0-0' } });
  const total = Number(sql.headers.get('content-range')?.split('/')[1]);
  const inParis = await s.page.evaluate(() => [...window.__llLoader.records.values()].filter((r) => r.category === 'public_toilet' && r.map_layer === 'main' && !r.hidden && r.lat >= 48.81 && r.lat < 48.9 && r.lng >= 2.25 && r.lng < 2.42).length);
  check(inParis === total, 'no silent omission: every main-layer Paris toilet in the database is loaded (paged past the 1,000-row limit)', `${inParis} loaded / ${total} in DB`);
  const hiddenLoaded = await s.page.evaluate(() => [...window.__llLoader.records.values()].filter((r) => r.hidden).length);
  check(hiddenLoaded === 0, 'hidden listings never reach visitors');
  const fountainsBefore = await s.page.evaluate(() => [...window.__llLoader.records.values()].filter((r) => r.map_layer === 'optional').length);
  check(fountainsBefore === 0, 'optional layer is not fetched while hidden');
  for (const [i, [a, b]] of [[48.87, 2.38], [48.84, 2.30], [48.88, 2.28], [48.83, 2.40], [48.86, 2.33]].entries()) row(`Desktop: pan ${i + 1} (Paris)`, await s.go(a, b, 13));
  const back = row('Desktop: back to the first Paris view', await s.go(48.857, 2.35, 13));
  check(back.requests === 0 && back.summaries === 0, 'returning to an area already loaded makes no new requests');
  row('Desktop: NYC zoom 12 (2,500 places, paged)', await s.go(40.72, -73.95, 12));
  const empty = await s.go(0, -140, 8); row('Desktop: sparse area (Pacific, zoom 8)', empty);
  check(empty.requests <= 12, 'a sparse area at zoom 8 is loaded as a few larger tiles, not dozens of small ones', `${empty.requests} requests, ${empty.rows} rows`);
  const filt = row('Desktop: Paris with filters (toilets + accessible)', await s.go(48.857, 2.35, 13, '#/?types=public_toilet&accessible=1'));
  check(filt.requests === 0, 'filters apply to loaded places without new map requests', `${filt.summaries} description request(s) for newly listed places`);
  const opt = row('Desktop: Paris with the optional layer on', await s.go(48.857, 2.35, 13, '#/?layers=1'));
  const fountains = await s.page.evaluate(() => [...window.__llLoader.records.values()].filter((r) => r.map_layer === 'optional').length);
  check(opt.requests > 0 && fountains > 0, 'turning the optional layer on fetches only optional-layer tiles', `${fountains} fountains`);
  const remoteLoaded = await s.page.evaluate(() => [...window.__llLoader.records.values()].filter((r) => r.mode === 'remote').length);
  check(remoteLoaded === 0 && s.net.urls.every((u) => u.includes('mode=neq.remote')), 'remote listings are never requested for the map');
  row('Desktop: large bounds again (world, zoom 2)', await s.go(20, 10, 2, '#/'));
  check(s.errors.length === 0, 'no page errors', s.errors.slice(0, 2).join(' | '));
  await s.browser.close();
}
// ---- mobile, CPU 4× slower, Fast 3G ----
{
  const s = await session({ viewport: { width: 390, height: 844 }, network: 'fast3g', cpu: 4, label: 'mobile' });
  const first = await s.metrics();
  firstRow('Mobile (Fast 3G, CPU ×4): first load ', s, first);
  row('Mobile (Fast 3G, CPU ×4): Paris zoom 14', await s.go(48.857, 2.35, 14));
  row('Mobile (Fast 3G, CPU ×4): pan', await s.go(48.87, 2.37, 14));
  check(s.errors.length === 0, 'mobile: no page errors');
  await s.browser.close();
}
// ---- slow network ----
{
  const s = await session({ viewport: { width: 1300, height: 850 }, network: 'slow3g', label: 'slow' });
  const first = await s.metrics();
  firstRow('Slow 3G: first load ', s, first);
  row('Slow 3G: Toronto zoom 11', await s.go(43.7, -79.4, 11));
  await s.browser.close();
}
}
log(`\nData set: ${SET === 'real' ? 'official records harvested from Toronto, NYC, Taipei and Melbourne' : 'synthetic stress set (~32,000 generated places) on top of the real records'}`);
log('\n| Scenario | First useful display (ms) | Time to finished (ms) | DB requests (map + list descriptions) | Rows | KB (decoded) | KB (gzip estimate) | KB on the wire | Places in memory | Count bubbles | Pins drawn | Clusters | JS heap (MB) |');
log('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
rowsTable.forEach((r) => log(r));
log(`\nResult: ${failures ? `**${failures} FAILED**` : 'all checks passed'}`);
writeFileSync(new URL(SET === 'real' ? './report-real.md' : './report.md', import.meta.url), md.join('\n') + '\n');
if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, md.join('\n') + '\n', { flag: 'a' });
process.exit(failures ? 1 : 0);
