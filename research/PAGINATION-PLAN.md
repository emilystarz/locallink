# Discover and Remote: server-side pagination plan

**Status (2026-12-13): steps 1–3 done, switched off.** Migration 007 is prepared and tested (not applied). The query
builder (`src/lib/serverQuery.ts`) shares the browser filter's definitions; an equivalence test on 3,346 listings and
~40 filter combinations × Discover/Remote (484 checks) passed: same results as the browser filter, exact counts where
the plan is exact, every row exactly once when paging. The paged finder (`src/lib/usePagedResults.ts`) is wired in
behind `VITE_PAGED_FINDER=1` and is off in production. Remaining: relevance sort is still computed in the browser
(it reads the whole filtered set), filter option counts still come from the store, and the store still loads every
listing — those change together in step 5.

## How it works today

`src/lib/store.tsx` loads every non-place listing (opportunities, services, organisations, events) into memory when the site opens. It reads 1,000 rows per request until it has them all. Discover and Remote then filter, sort and page those listings in the browser.

The map already works differently. Places are not in the store; the map loads them by visible area (`src/lib/mapData.ts`).

At today's size, about 270 listings or 0.5 MB, this is fine. It stops being fine at roughly 5,000–10,000 listings:

| Listings in the store | First load on a phone (Fast 3G) | Memory |
|---|---|---|
| 1,000 | ~2 MB, ~10 s before filters work | ~20 MB |
| 10,000 | ~20 MB, minutes | ~200 MB |

These figures scale the measured payload of about 2 KB per opportunity row. They are estimates, not measurements.

The 25,000-opportunity goal is far past that point. The change should happen before the first large opportunity import, not after.

## Target design

1. **The server does the filtering, sorting and counting.** Each Discover or Remote view becomes one query:
   - `select <card columns>` with `count=exact`, ordered by the chosen sort, then `id`;
   - `range(offset, offset + 23)`, so 24 cards per page;
   - the filters as PostgREST conditions: category `in`, `mode`, `cost_type`, `audiences` overlap, `education_levels` overlap, `eligible_countries` overlap or `eligibility_scope`, `deadline` ranges, `min_age`/`max_age` against the chosen age, `hidden=false`, `is_expired=false` unless "show closed" is on;
   - the total count comes from the `Content-Range` header, so "312 results" stays accurate without downloading them.
2. **Card columns only.** The list does not need `details`, `eligibility` text, documents or provenance. A card needs about 20 columns. The detail page fetches the full record, as map places already do with `fetchOne`.
3. **Keyword search on the server.** Use a generated `tsvector` column over title, organisation name, description and subjects, with a GIN index and `websearch_to_tsquery`. This needs migration 007 (below). Until then, `ilike` on title and description works but cannot be indexed well.
4. **"Load more" with stable ordering.** Order by the sort key, then `id`, so pages never repeat or skip items when new listings arrive.
5. **Cache by query.** Keep the last few query results in memory. Going back to a list shows it instantly and then refreshes it.
6. **Store changes.** The store keeps only what genuinely needs everything at once: the counters on the home page (replaced by `count=exact` HEAD requests) and the admin queue (already small: hidden and needs-review only). Saved/bookmarked items are fetched by id.
7. **Remote.** Same query, plus `mode=in.(remote,hybrid)`. A country filter uses `eligible_countries` overlap, or `eligibility_scope=worldwide`. Remote never implies worldwide.

## Migration 007 (to prepare later, not written yet)

- `resources.search_tsv tsvector generated always as (...) stored`, plus a GIN index.
- B-tree indexes for the common sorts: `(listing_type, deadline)`, `(listing_type, created_at desc)`.
- GIN indexes on `audiences`, `education_levels`, `eligible_countries` for overlap filters.
- No data changes and no policy changes. It follows the same package format and rollback rules as 004–006.

## Tests to add before switching

1. Every filter combination returns the same set as the current in-browser filter. Run both against the disposable database, using the real and synthetic sets.
2. Counts are exact. Paging through all results gives every id exactly once.
3. Hidden and expired rules are unchanged. Remote never shows place records.
4. Performance on a seeded 30,000-opportunity database: first page in under 1 s on desktop, under 3 s on mobile Fast 3G; payload per page under 60 KB decoded.

## Order of work

1. Migration 007: prepare and test, but do not apply.
2. A query builder that shares its filter definitions with `filters.ts`, so the two cannot drift apart.
3. Discover switched behind a flag, with the equivalence tests from step 1 of the test list.
4. Remote.
5. Remove opportunities from the store.
