# Paris open data (ODbL 1.0): what applies to LocalLink

Datasets: *Sanisettes de Paris* and *Fontaines à boire* (opendata.paris.fr). The licence field on both
catalogue entries is the Open Data Commons **Open Database License 1.0** (the harvester reads it on every run and
blocks the source on any mismatch). Reviewed 2026-12-13. **Status: pending the owner's review — not legal
advice.** This replaces the earlier note, which overstated one point (see "Correction").

## The four ODbL categories

| ODbL term | Definition (paraphrased from s. 1) | LocalLink |
|---|---|---|
| **Derivative Database** | A database based on the Database, including any adaptation, modification or other alteration of it or of a substantial part. | **The Paris-derived records.** LocalLink rewrites titles and descriptions, re-categorises, adds evidence, hours checks and classifications. That is modification, so the set of Paris-derived records is a Derivative Database — not a Collective Database. |
| **Collective Database** | The Database **in unmodified form** as part of a collection of independent databases. Not a Derivative Database. | Would only apply if LocalLink stored the Paris file unmodified next to other databases. It does not. |
| **Independent databases in a collection** | Other databases assembled with it, but not derived from it. | **Everything else in LocalLink** (Toronto, NYC, hand-researched services, community submissions, reviews) — *as long as it stays independent of the Paris-derived data*. |
| **Produced Work** | A work (image, text…) resulting from using a substantial part of the Contents via a search or query; using a database to create a Produced Work does not create a Derivative Database (s. 4.5(b)). | Map pins, listing pages, search results, list views that show Paris-derived records. |

## Correction to the earlier note

The earlier note said Paris records "must never be merged with records from other sources". That is **not a
literal ODbL rule**. What the licence actually turns on is whether something is a Derivative Database (adapted
from the Paris data → share-alike when publicly used) or stays an independent database. Merging is allowed, but
the merged result is then part of the Derivative Database and must be offered under ODbL. Keeping Paris-derived
data separate is therefore a **design choice** that stops share-alike from spreading to unrelated LocalLink data
(other sources' licences may not allow relicensing under ODbL, and community content is not ours to relicense).

The OpenStreetMap Foundation's endorsed guidelines (for ODbL OSM data — useful but **not binding** on the Ville de
Paris) take the same view: data sets need not be physically separated to be independent; linking records by
reference (keys, joins) is allowed; but a list **merged with the ODbL data and de-duplicated against it** is not
covered and may be subject to share-alike.

## Obligations, by what LocalLink does

| What | Obligation | Implementation |
|---|---|---|
| **Paris-derived database** (all Paris-derived records, with every stored field and any corrections) | Publicly used → offer it under ODbL 1.0 (s. 4.4) and make it available free, machine-readable, over the internet (s. 4.6), without technical restrictions (s. 4.7); keep the source notices (s. 4.2). | `scripts/export-odbl.mjs` writes `data/paris-odbl-extract.json` on every deploy: only rows whose `source_key` is `paris-sanisettes` or `paris-fontaines`, every stored field except account/moderation counters, ODbL header, source links, method link. |
| **Individual Paris records** | Part of the Derivative Database; when shown, they are Produced Works. Notice on each (s. 4.3). | `source_attribution` + "Source and licence" section with the ODbL notice and a download link to the extract. |
| **Map display** | Produced Work → notice (s. 4.3). | Map attribution adds "Contains Ville de Paris data under ODbL" + link to the sources page whenever a Paris record is on the map. |
| **Search results / list views** | Produced Works → notice. | Each result links to its listing page (notice there) and the sources page; the extract is linked from the sources page. |
| **Downloadable extract** | Must be the whole Derivative Database (or a file of changes / the method), under ODbL. | Full records, not just changes. Regenerated on each deploy; the import and correction workflows trigger a redeploy so it stays current. |
| **Rest of the LocalLink database** | No ODbL obligation if it stays independent. | Not included in the extract; not relicensed. |
| **Any database combining sources** | If Paris data is merged into a record from another source (or another source is filtered/de-duplicated against Paris data), the combined result becomes part of the Derivative Database. | Prevented in code: Paris records are excluded from cross-source duplicate matching and parent linking (`ODBL_SOURCES` in `research-lib.mjs`); a candidate from another source near a Paris record is flagged "needs manual decision", not silently dropped. Community corrections to a Paris record are part of the Derivative Database and are published in the extract. |

## Uncertainties (why the source stays pending review)

1. The Collective/independence analysis relies partly on OSMF guidance written for OSM data; the Ville de Paris
   has published no guidance of its own that I found.
2. Whether LocalLink's single `resources` table (Paris rows next to other rows, sharing categories and
   organisations) counts as "independent" in a court's view is untested. The OSMF view says physical separation is
   not required.
3. Historically (2010) the Ville de Paris adopted an adapted "ODbL – Paris"; current catalogue entries link the
   standard ODC ODbL 1.0, which is what this note applies.
4. Contributors who correct a Paris record are adding to an ODbL database. The correction form should say so
   before Paris records go live (proposed, not yet built).

## Tested

`scripts/test-odbl-extract.mjs` (run in the migration-test workflow against a disposable Supabase) inserts Paris
and non-Paris rows, runs the exporter, and checks that the extract contains exactly the Paris-derived rows with
their fields and licence header, excludes other sources and account fields, and changes after a Paris record is
corrected.
