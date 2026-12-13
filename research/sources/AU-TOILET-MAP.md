# National Public Toilet Map (Australia) — licence review

**Status: BLOCKED — LICENCE REVIEW REQUIRED.** Nothing from this source is imported. The harvester produces a
report only (no batch file). Reviewed 2026-12-13. This is a factual summary of the published terms, not legal advice.

## 1–6. What the dataset is

| Item | Finding |
|---|---|
| 1. Catalogue entry | data.gov.au, "National Public Toilet Map", package `553b3049-2b8b-46a2-95e6-640d7986a8c1` — https://data.gov.au/data/dataset/national-public-toilet-map |
| 2. Publisher | Department of Health, Disability and Ageing (contact helpline@toiletmap.gov.au). The terms in the description still name the Commonwealth "represented by the Department of Finance and Deregulation" (older wording). |
| 3. Licence shown in the catalogue's licence field | Creative Commons Attribution 3.0 Australia (dataset and CSV resource pages) |
| 4. Version | CC BY **3.0 AU** (not 4.0) |
| 5. Download | A monthly CSV resource ("Toilet Map <Month Year> CSV file"); the exact resource URL, its last-modified date and the resource-level licence are printed by every harvester run (`readMeta` → `resources`). Earlier resource names follow `toiletmapexport_YYMMDD_HHMMSS.csv`. |
| 6. Download date / version | Recorded per run in the harvest log and in each record's `evidence.dataset` (retrieved date + resource last-modified). The dry run of 2026-12-13 used the November 2026 export. |

## 7–14. Whether the rights are clear

**7. Does the licence apply to the downloaded data? — Unclear.** Two sets of terms are attached to the same
dataset:

- the catalogue **licence field**: CC BY 3.0 AU (allows copying, adaptation, redistribution and commercial use
  with attribution);
- the dataset **description**, which says that to download the dataset "you must agree to the following terms
  and conditions" and then sets out a separate licence. In summary (from the catalogue's metadata export):
  - a non-exclusive, perpetual, royalty-free, **non-transferable** licence for a "Permitted Purpose" covering use,
    adaptation, reproduction, publication and derivative products (cl. 3.1);
  - **no sublicensing**: anyone else who needs access must obtain their own copy from the government site and
    comply with the terms (cl. 3.2);
  - the data is largely voluntary and ad hoc, with no warranty (cl. 4);
  - if used to help people find toilets, the copy and derivative products **must be updated** as soon as
    reasonably practicable after each update (cl. 5.1);
  - the Commonwealth claims all IP in the database (cl. 6.1);
  - derivative products shared with third parties must carry a **user disclaimer** (cl. 7.1);
  - the licence can be **terminated** for breach, and the terms can be **varied** on notice (cl. 8–9).

  These terms are not CC BY 3.0 AU. Clause 3.2 (no sublicensing; others must get their own copy) is hard to
  reconcile with publishing the data on a public website, and it conflicts with the CC BY grant in the licence
  field. Which of the two governs the CSV is not stated anywhere I found.

**8. Third-party information.** The description says most data is contributed voluntarily and ad hoc
(councils, businesses and others). Neither set of terms says whether third-party contributions are excluded
or separately licensed. Unresolved.

**9. Attribution.** Under CC BY 3.0 AU: credit the Commonwealth (Department of Health, Disability and Ageing),
name the work, link the licence, and indicate changes. Under the description's terms: a user disclaimer on
derivative products (cl. 7.1). Undetermined which applies.

**10. Modification and redistribution.** CC BY 3.0 AU: allowed. Description terms: adaptation and derivative
products allowed, **sublicensing not allowed**. Conflict.

**11. Commercial use.** CC BY 3.0 AU: allowed. Description terms: limited to the "Permitted Purpose"; not
clearly commercial or non-commercial. LocalLink is non-commercial, but the conflict remains.

**12. Derived datasets.** CC BY 3.0 AU: no share-alike. Description terms: derivative products allowed but must
be kept up to date (cl. 5.1) and carry a disclaimer (cl. 7.1); after termination, derivatives may still be used
but not updated.

**13. Website terms vs dataset.** toiletmap.gov.au's copyright page covers the **website** (text and images:
"© Commonwealth … reproduce in unaltered form only … for your personal, non-commercial use or use within your
organisation") and says its **maps** are Google's. The same page says "The Toilet Map data is published … on
data.gov.au. Licensing conditions are described there." So the website terms are separate from the dataset;
LocalLink uses neither the website text, its images nor its map interface, and does not scrape the site.

**14. Uncertainty.** Conflicting licence field vs description terms; third-party contributions not addressed;
older wording naming a former department. Other mirrors (Data.NSW, AURIN copies) list "License Not Specified"
and are not used.

## Material that must not be used

- toiletmap.gov.au page text, photos and the map interface (separately © Commonwealth / Google).
- Facility detail pages on toiletmap.gov.au (website content, not the dataset).
- Mirrors with no stated licence (Data.NSW, AURIN copies).

## What would unblock it

A written answer from the Department (copyright@health.gov.au or helpline@toiletmap.gov.au) stating that the
CSV is licensed under CC BY 3.0 AU (or 4.0) without the description's click-through terms, and that
third-party contributions are covered. Until then: report only.

## Narrowed criteria (ready if the licence is cleared)

- **Main:** Changing Places; accessible toilets at beaches, public transport facilities, public rest areas;
  accessible park toilets **with published opening hours** (times or "24 hours"; "Variable", "Daylight",
  blank do not count).
- **Optional layer:** other public sites (parks without published hours, sport, community buildings, car parks,
  libraries, campgrounds, jetties…) and accessible toilets at other site types.
- **Excluded:** service stations, shopping centres, food outlets, hotels/clubs/pubs, caravan parks (unless
  Changing Places); records stating "private"; payment required (unless Changing Places); no reliable location;
  in-dataset duplicates.
- Payment information is kept as the source gives it (PaymentRequired true → paid; false → "no payment
  required, per the dataset"; blank → unknown). No operator is named in the data, so `operator` is unknown and
  existence cannot be "source-verified" from this aggregator alone.
