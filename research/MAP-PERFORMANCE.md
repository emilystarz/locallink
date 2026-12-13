# Map performance: measurements (2026-12-13)

**Status: Tested in a disposable database. Code is deployed to the site; the database is unchanged.**

Workflow runs:
- 49143432103: new code, uncompressed local API.
- 49164645534: new code, served through a gzip proxy, because the live API compresses. The read-only preflight confirmed the live API returns `content-encoding: gzip`.

The previous report's numbers came from the uncompressed local API. That overstated what visitors download.

## What changed in the code

- **Map tiles carry marker fields only.** The description and opportunity-only fields were removed (`MAP_COLUMNS` in `src/lib/mapData.ts`).
- **The list beside the map fetches descriptions for the places it shows.** At most 80 places, in one request (`fetchSummaries`). A selected place still fetches its full record.
- **Unchanged:**
  - loading by visible area;
  - count bubbles for dense areas;
  - paging past the 1,000-row limit;
  - in-memory cache, so a revisited area makes no requests;
  - optional layer off by default;
  - remote listings never requested.
- **Indexes for bounds queries** are in migration 006. It is not applied in production, so these production gains do not depend on it yet.

## Before and after, same scenarios

| Scenario | Previous report | New code, uncompressed | New code, gzip like production |
|---|---|---|---|
| Dense Paris z13, desktop: rows / decoded KB | 4,000 / 5,173 KB | 4,000 / 2,861 KB (−45%) | 4,000 / 2,861 KB decoded, **163 KB transferred** |
| Mobile Fast 3G + CPU×4, Paris z14: time to finished | 12.8 s | 11.7 s | **1.3 s** (first markers at 1.0 s) |
| Slow 3G, Toronto z11: time to finished | 27.2 s | 26.2 s | **2.3 s** (first markers at 0.75 s) |
| Slow 3G, first load (world view) | 15.3 s | 16.9 s | 14.6 s (56 count requests, 90 KB) |

**What the table shows.**
1. The payload change alone cut decoded data by 45%. Over the uncompressed test link, that saved only about a second.
2. Most of the gap between 12.8 s and 1.3 s is compression, which the live API already applies. The earlier test was not representative of production, and this one is.
3. The remaining slow case is the first load on Slow 3G. It sends 56 small count requests at 400 ms latency each.

**Next fix (not done):**
- one count request per zoom level for the whole view, through a SQL function; or
- a small precomputed count file per deploy.

## Real records only (Toronto, NYC, Taipei, Melbourne fountains; 1,670 records in the throwaway database)

| Scenario | First markers (ms) | Finished (ms) | Map + list requests | Rows | KB transferred (gzip) |
|---|---|---|---|---|---|
| Desktop, Toronto z12 | 361 | 903 | 20 + 1 | 175 | 53 |
| Desktop, NYC z12 | 377 | 978 | 20 + 1 | 413 | 77 |
| Desktop, Taipei z13 | 373 | 901 | 9 + 1 | 537 | 66 |
| Desktop, Melbourne z14, optional layer on | 171 | 991 | 13 + 1 | 795 | 83 |
| Mobile Fast 3G CPU×4, Toronto z13 | 580 | 913 | 2 | 35 | 7 |
| Mobile Fast 3G CPU×4, Taipei z14 | 692 | 1,054 | 2 | 331 | 34 |
| Slow 3G, Toronto z11 | 787 | 1,677 | 6 | 100 | 16 |

## Checks (all passed in both runs)

- **No silent omission:** 4,000 of 4,000 main-layer Paris toilets in the database were loaded, past the 1,000-row page limit.
- Hidden listings are never sent to visitors.
- The optional layer is fetched only when switched on.
- A revisited area makes 0 requests.
- Filters make no new map requests. Up to one description request follows for newly listed places.
- Remote listings are never requested for the map.
- No page errors on desktop or mobile.

## Limits of these measurements

- **The data is not production data.** The synthetic set is about 32,000 generated places; the real set is 1,670 harvested official records loaded only into the throwaway database.
- **The network is the local runner with Chrome throttling**, not a real phone network.
- **The gzip proxy matches the live API's encoding**, not its CDN caching.

## Addendum (session 2): the 56 count requests are gone

**What changed.** The deploy now writes `tile-counts.json`, which holds the place counts per coarse tile, made with the public key. The map reads it once and makes no count requests for far-out views. It ignores the file if it is more than 7 days old. Finer zoom levels still query the database, so they stay exact.

**Limitation.** A place added after the last deploy does not show at zoom ≤ 7 until the next deploy. Deploys run on every push and after every import. It appears normally once you zoom in.

Test run 49166464388, gzip proxy:

| Scenario | Before | After |
|---|---|---|
| Desktop, world view: database requests | 56 | **0** |
| Slow 3G, first load | 14.6 s, 56 requests | **10.8 s, 0 requests** |
| Mobile Fast 3G CPU×4, first load | 4.1 s | 3.9 s |

**Remaining cost.** Most of the Slow 3G first load is now downloading the app itself. The build warns that one JavaScript chunk is over 900 kB. The next step is code splitting: load the map and admin code only when they are needed.

## Addendum 2026-12-13 (session 3) — run 49170976967, all checks passed

- **Places added after a deploy now show at far zoom without a redeploy.** The counts file is topped up with one small
  request for places created since it was written. Test: a place inserted after the file was built appears in the world
  view (PASS).
- **Sparse areas load as one larger tile.** When the deploy-time counts show a coarse tile holds ≤ 500 places, that tile
  is loaded once instead of up to 64 finer tiles. Pacific at zoom 8 (synthetic scatter): **78 requests → 4**, 70 rows,
  2.5 s to finished. Dense areas (Paris, NYC) are unchanged because their coarse tiles exceed the threshold.
- **Bundle:** first load 311 → 289 KB gzip (pages and non-English translations lazy-loaded; vendor chunks cached).
  Slow 3G first load is still ~10 s; most of it is React, the router and supabase-js, not map data.

| Scenario | Before | Now |
|---|---|---|
| Mobile Fast 3G, Paris z14, first useful | 12.8 s | 1.1 s |
| Slow 3G, Toronto z11, first useful | 27.2 s | 0.75 s (finished 2.2 s) |
| World view, database requests | 56 | 0 |
| Sparse area z8, requests | 78 | 4 |
| Slow 3G, first load | 14.6 s | 10.0 s |
