# Paris open data (ODbL 1.0): licence analysis

**Status: pending independent review. Not legal advice. No Paris record is imported.**

The datasets are *Sanisettes de Paris* and *Fontaines à boire* (opendata.paris.fr). Both catalogue entries name the Open Data Commons Open Database License 1.0. The harvester reads that field on every run and blocks the source if it changes. Reviewed 2026-12-13.

The analysis below keeps five things apart:
1. what the licence text says;
2. how I read it for LocalLink;
3. what other organisations advise;
4. what remains uncertain;
5. how LocalLink's data model and display affect the answer.

Passing tests appear only at the end, and they do not show compliance.

## 1. What the licence explicitly says

These are paraphrases of ODbL 1.0; the section numbers refer to the licence.

| Section | What it says |
|---|---|
| 1 "Derivative Database" | A database based on the Database: any translation, adaptation, arrangement, modification or other alteration of it or of a substantial part of its Contents. Also: extracting or re-using a substantial part of the Contents into a new database. |
| 1 "Collective Database" | The Database in unmodified form, as part of a collection of independent databases that together are assembled into a collective whole. It is not a Derivative Database. |
| 1 "Produced Work" | A work, such as an image, audiovisual material, text or sounds, resulting from using the whole or a substantial part of the Contents via a search or other query. |
| 1 "Publicly" / "Use" | Public use includes making available to people outside one's own organisation. |
| 4.2 | Notices: keep the licence notices on the Database and any Derivative Database you make public. |
| 4.3 | Produced Works: a notice must say that the work contains information from the Database, available under ODbL. |
| 4.4 | Share-alike: any Derivative Database that is publicly used must be offered under ODbL (or a compatible licence). |
| 4.5(b) | Using the Database or a Derivative Database to create a Produced Work does not create a Derivative Database. |
| 4.6 | Access: if you publicly use a Derivative Database or a Produced Work from one, you must also offer the Derivative Database, or a file of changes, or the method used to make it, in machine-readable form. |
| 4.7 | No technical measures that restrict the licensed rights, unless an unrestricted copy is also offered. |

The licence does not use the word "merge". It does not say how far apart two data sets must be to stay "independent". It does not name databases that hold records from several sources in one table.

## 2. My interpretation for LocalLink

- **The Paris-derived records are a Derivative Database.** LocalLink rewrites titles and descriptions, re-categorises records, adds classifications and evidence, and lets people correct them. That is "modification", so the Collective Database category, which requires the data to be unmodified, does not apply.
- **Map pins, listing pages and search results that show Paris records are Produced Works.** Under 4.5(b), showing them does not by itself turn the whole LocalLink database into a Derivative Database.
- **Other LocalLink data is outside share-alike only while it stays independent.** That means it is not adapted from Paris data, not merged into Paris records, and not filtered or de-duplicated against Paris records.
- **The earlier note was wrong to say Paris records "must never be merged".** That is not a rule in the licence. Merging is allowed, but the merged result becomes part of the Derivative Database and must be offered under ODbL. Keeping Paris data separate is a design choice. It stops share-alike from spreading to data LocalLink cannot relicense: community submissions, and sources under other licences.

## 3. Guidance from other organisations

- **OpenStreetMap Foundation, Collective Database Guideline and Produced Work Guideline.** Written for OSM data under ODbL. They are relevant, but they do not bind the Ville de Paris.
  - Data sets need not be physically separated to stay independent.
  - Linking records by reference, such as keys and joins, is allowed.
  - A list merged with ODbL data and de-duplicated against it is not covered by the collective-database view, so it may be a Derivative Database.
- **Open Data Commons FAQ.** General explanation of the Derivative/Collective/Produced Work distinction. Nothing specific to multi-source directories.
- **Ville de Paris.** I found no published guidance of its own on these questions. Historically, in 2010, Paris used an adapted "ODbL – Paris". The current catalogue entries link the standard ODbL 1.0.

## 4. Legal uncertainty

1. Whether a single table holding Paris rows next to rows from other sources counts as "independent databases" has not been tested by a court or confirmed by the Ville de Paris. The OSMF view, which says it can, is an interpretation, not a ruling.
2. Whether *showing* Paris records next to other records in one search result is only a Produced Work is likewise interpretation. LocalLink's reading follows 4.5(b).
3. Whether the "method" alternative in 4.6 would be enough, instead of publishing the full records, is unclear. LocalLink publishes the full records to avoid relying on it.
4. People who correct a Paris record add to an ODbL database. Whether they need to be told before contributing is good practice rather than a stated requirement. The notice is proposed and not built.
5. French law (database *sui generis* right, droit d'auteur) governs the Ville de Paris's rights. I have not reviewed how a French court reads ODbL.

## 5. How LocalLink's data model and display affect the analysis

| Design element | Effect on the analysis | What LocalLink does |
|---|---|---|
| One `resources` table for all sources | Physical mixing. Under the OSMF view this is acceptable if records stay independent. Untested. | `source_key` marks every Paris-derived row, so the Paris set can always be separated exactly. |
| Cross-source duplicate matching | De-duplicating another source against Paris data would arguably pull that source into the Derivative Database. | Paris sources are excluded from automatic matching (`ODBL_SOURCES` in `research-lib.mjs`). A nearby candidate from another source is flagged for a person to decide; it is not silently dropped. |
| Parent/child links (`parent_id`) | Linking by reference is allowed under the OSMF view, but merging fields is not. | Paris records are never parents or children of other sources' records. |
| Community corrections | Become part of the Derivative Database. | Included in the published extract. |
| Map and list display | Produced Works, so a notice is needed. | Map attribution adds the Ville de Paris/ODbL notice whenever a Paris record is shown; each listing has a "Source and licence" section. |
| Published extract | Satisfies 4.4 and 4.6 for the Derivative Database. | `scripts/export-odbl.mjs` writes `data/paris-odbl-extract.json` on each deploy. It contains only Paris-derived rows, with every stored field except account and moderation fields, under an ODbL header. |

If any of these design elements change, the analysis has to be redone.

## Tests: what they show and what they don't

`scripts/test-odbl-extract.mjs` runs in the migration-test workflow against a disposable Supabase. It checks four things:
- the extract contains exactly the Paris-derived rows, with their fields and licence header;
- it excludes other sources and account fields;
- it changes after a Paris record is corrected;
- the matcher never auto-merges across the ODbL boundary.

These tests show that the code does what the design above intends. **They do not show that the design complies with ODbL.** That question is the one under independent review.
