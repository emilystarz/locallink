# Paris open data (ODbL 1.0): what LocalLink must do

Covers: Ville de Paris *Sanisettes de Paris* and *Fontaines à boire* (opendata.paris.fr), both published under the
Open Database License 1.0 (ODbL). The harvester reads the licence from each dataset's catalogue entry and
refuses to build a batch if it is not ODbL. This note is not legal advice.

## Which ODbL roles apply

| What LocalLink does | ODbL term | Consequence |
|---|---|---|
| Copies records, renames fields, rewrites them as listings with titles, descriptions, categories and checklists | Adaptation → **Derivative Database** (s. 1) | Share-alike applies once it is "publicly used" |
| Shows those listings on the public site and map | **Produced Work** made from the Derivative Database, publicly used (s. 4.3, 4.4, 4.6) | Notice needed on the work; the Derivative Database must be offered (s. 4.6) |
| Stores Paris records in the same table as other sources | Paris rows stay a separable part of a larger collection | Only the Paris-derived part has to be offered under ODbL; other sources and user content are **not** relicensed, as long as Paris rows are never merged into rows from other sources |

## Obligations and how each is met

1. **Notice on Produced Works (s. 4.3).** Every Paris listing shows, on its detail page and in the map attribution:
   "Contains information from *Sanisettes de Paris* / *Fontaines à boire*, Ville de Paris, which is made
   available here under the Open Database License (ODbL)", with links to the dataset and to the licence. The
   central "Data sources & licences" page repeats it but is not relied on alone. → `source_attribution` field +
   detail-page provenance block + map attribution.
2. **Derivative Database under ODbL (s. 4.4).** The Paris-derived records are published as a separate file,
   `paris-odbl-extract.json`, licensed ODbL 1.0, containing every field LocalLink stores for those records (no
   user data, no data from other sources). It is regenerated after each import or correction.
3. **Offer the Derivative Database (s. 4.6).** The extract is free, machine-readable and linked from every Paris
   listing and from the sources page. The public harvester script (`scripts/harvest-open-data.mjs` +
   `scripts/harvest/`) documents the method as well, which ODbL also accepts, but the full extract is offered so
   nobody needs to re-run it.
4. **Keep notices intact (s. 4.2).** The extract carries a header naming the source datasets, the Ville de Paris
   and ODbL 1.0.
5. **No technical restrictions (s. 4.7).** The extract is a plain file, no sign-in, no DRM.
6. **Do not merge.** A Paris toilet is never combined with a record from another source (for example the parent
   linking step only links Paris toilets to Paris records). Corrections by users to a Paris record are part of the
   Derivative Database and appear in the next extract.

## Does the planned extract satisfy the licence?

Yes, if all of these are true before the first Paris import: the extract file is built and published; it covers
every Paris-derived field LocalLink stores; each Paris listing shows the notice and links to the extract; and the
extract is regenerated after each import or correction. Until then, **Paris data is not imported**.

## Not covered by the licence

The datasets contain no images. Photos on paris.fr pages are not part of the datasets and are not reused.
