# Research progress — cumulative

Updated 2026-12-13 (session 4, standing authority — see research/OPERATING.md). Research records only: nothing has
been imported or published. Counts are produced by `python3 scripts/opps/count.py` (deduplicated by external id).

## Pipeline status (2026-12-13, after the audit)

| Stage | Opportunities |
|---|---|
| 1. Discovered | 1,691 records from official sources (plus 85 duplicates dropped before staging) |
| 2. Researched (full official source read) | 1,606 |
| 3. Verified in staging | **705** (individual 43, organisation-only 654, both 8) |
| 4. Approved for import | 0 — approval package ready: `research/import/APPROVAL-PACKAGE.md` |
| 5. Imported into production | 0 |
| 6. Published and visible | 0 |

Unverified 515 · Needs review 30 · Expired/closed 333 · Rejected (not qualifying, cancelled, non-financial) 26 ·
Duplicates removed 8 (5 by audit, 3 NSF fellowships). Audit of the original 590: 581 passed (`research/audit/AUDIT-590.md`).
Import test on a disposable database with all verified candidates: all checks passed.

## Milestone 1 — 590 verified opportunities

| | Count |
|---|---|
| Verified opportunities (research records) | **590** — individual 9, organisation-only 576, both 5 |
| Unverified / needs review | 150 / 2 (each with its reason) |
| Rejected or closed, recorded in `*-rejected.json` | 354 |
| Community services verified / unverified (separate, not counted) | 10 / 3 |

Sources verified this session: Horizon Europe open and forthcoming topics (call conditions + 2026-27 General Annexes),
other EU programmes (call documents: Erasmus+, Creative Europe, CERV, EU4Health, DIGITAL, …), NIH (NIH Guide
announcements), NSF (program solicitations). The earlier session detail follows.


Updated 2026-12-13 (session 3). Research records only: **nothing has been imported or published.** Opportunities count
toward the 25,000 target; community services are tracked separately and never counted toward it.

## Headline

| | Count |
|---|---|
| **Verified opportunities counted toward 25,000** | **0** (none imported) |
| Verified opportunity research records ready for an import decision | **63** (9 for individuals, 5 open to individuals and organisations, 49 for organisations) |
| Verified community-service research records (not counted toward 25,000) | **9** |

## Opportunities — all stages

| Stage | Hand-researched | Bulk-staged (official sources) | Total |
|---|---|---|---|
| Discovered | 32 | 1,983 | 2,015 |
| Researched (official source read) | 27 | 1,630 | 1,657 |
| Verified (research record) | 14 | 49 | 63 |
| Unverified | 10 | 1,579 | 1,589 |
| Needs review | 2 | 0 | 2 |
| Expired / closed to new applicants | 0 | 269 | 269 |
| Duplicate (not staged) | 0 | 85 | 85 |
| Rejected | 1 | 1 | 2 |
| Legally blocked | 0 | 0 | 0 |
| Approved for import / imported / published | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |

Hand-researched now includes the nine bulk records checked by hand this session. Discovered = researched + 5 not yet
researched (hand) + 268 past-deadline and 85 duplicate bulk records excluded before staging.

Changes this session: six NSF/Grants.gov records and two Grants.gov notices moved from bulk Unverified to Verified after
their full solicitations were read; NSF GRFP added by hand; one notice closed to new applicants (BREP), one rejected
(non-financial land-use agreement), one reclassified from "individuals" to organisations/businesses. Legal Aid Ontario
was moved out of the opportunity counts into community services, as instructed.

### Verified opportunity records

| Record | Country | Type | Applicant | Evidence | File |
|---|---|---|---|---|---|
| Stipendium Hungaricum 2027/28 | HU | scholarship | individual | official 2027/28 call | 2026-12-opps-01 |
| Humboldt Research Fellowship | DE | fellowship | individual | Humboldt Foundation page | 2026-12-opps-01 |
| MEXT Research Students | JP | scholarship | individual | 2027 guidelines (Embassy of Japan) | 2026-12-opps-01 |
| NSFAS bursary | ZA | bursary | individual | NSFAS 2027 FAQ booklet | 2026-12-opps-02 |
| NSF Mathematical Sciences Postdoctoral Fellowships | US | fellowship | individual | NSF 23-603 + Grants.gov | 2026-12-opps-03 |
| NSF Astronomy & Astrophysics Postdoctoral Fellowships | US | fellowship | individual | NSF 22-621 + Grants.gov | 2026-12-opps-03 |
| NSF Atmospheric & Geospace Sciences Postdoctoral Fellowships | US | fellowship | individual | NSF 22-639 + Grants.gov | 2026-12-opps-03 |
| NSF Postdoctoral Research Fellowships in Biology | US | fellowship | individual | NSF 26-504 + Grants.gov | 2026-12-opps-03 |
| NSF Graduate Research Fellowship Program | US | fellowship | individual | NSF 26-526 | 2026-12-opps-03 |
| NOAA Bluefin Tuna Research Program | US | research grant | individuals and organisations | NOFO NOAA-NMFS-SE-2027-33642 | 2026-12-opps-04 |
| US Mission Morocco: English Speakers Job Fair award | MA | project award | individuals and organisations | NOFO PAS-MOROCCO-FY27-01 | 2026-12-opps-04 |
| US Embassy Bahrain Public Diplomacy Small Grants FY27 | BH | project grants | individuals and organisations | APS DOS-MANAMA-PD-2027-001 | 2026-12-opps-04 |
| US Embassy Tunis Public Diplomacy grants FY27 | TN | project grants | individuals and organisations | APS PDS-TUNIS-FY2027-01 | 2026-12-opps-04 |
| Sea Duck Joint Venture research grants FY27 | US | research grant | anyone incl. individuals | NOFO F27AS00018 | 2026-12-opps-04 |

All US federal fellowships above require US citizenship, nationality or permanent residence; records say so.

### Verified EU Horizon Europe topics (organisations) — `2026-12-eu-horizon-01.json`

49 of the 99 open Horizon Europe topics are Verified, by `scripts/opps/build-horizon-records.py`. Each topic's own official
conditions (staged from the Funding & Tenders Portal) were checked against the Work Programme 2026-27 General Annexes
(Annex A admissibility and page limits, Annex B eligibility and consortium rules). A topic is Verified only when its
eligibility and page limits follow those annexes, its type is RIA, IA or CSA, and the official data gives budget, grant
size and a future deadline. Topic-specific conditions are carried in full; topics that open funding to named countries
(e.g. US entities in health topics) get those countries added. Three records were compared by hand with the source text.

The other 50 stay Unverified with the reason in each record: own page limits (19), long topic-specific conditions (26),
named countries to check (5), other action types with their own rules (EIC, MSCA, COFUND, JU, PCP, Euratom), or
missing budget data. These records are for organisations, labelled *organisations*, never shown as individual funding.
Their recurrence is recorded as "temporary" (a one-off topic in the 2026-27 work programme) — see the report for this choice.

## Community services (separate count, file `research/services/2026-12-services-01.json`)

| Record | Country | Category | Status |
|---|---|---|---|
| IRS VITA / TCE free tax preparation | US | tax help | Verified |
| CRA free tax clinics (CVITP) | CA | tax help | Verified |
| ATO Tax Help | AU | tax help | Verified |
| Pension Credit | GB (England, Scotland, Wales) | public benefits | Verified |
| Aadhaar enrolment | IN | ID paperwork | Verified |
| Legal Aid Ontario | CA-ON | legal aid | Verified (documents page read this session) |
| NHS 111 | GB (England) | health advice line | Verified |
| 988 Suicide & Crisis Lifeline | US | crisis line | Verified |
| healthdirect helpline | AU | health advice line | Verified |
| Ingreso Mínimo Vital | ES | public benefits | Unverified — no itemised document list on the page read |
| France services | FR | paperwork help | Unverified — the page read dates from 2023 and warns it may be out of date |
| Legal Aid Foundation (法律扶助基金會) | TW | legal aid | Unverified — Judicial Yuan FAQ dates from 2019; current limits are on laf.org.tw (not yet read) |

## Bulk staging (branch `research-staging`)

| Source | Licence | Staged | Status of verification |
|---|---|---|---|
| Grants.gov (787 posted US federal notices) | public domain | 787 | Individual-eligibility review done for the six coded notices and the main "other" notices (see `GRANTSGOV-INDIVIDUALS.md`). The rest are organisation funding: Unverified until each NOFO's documents section is read. |
| EU Funding & Tenders (852 open/forthcoming calls) | CC BY 4.0 (EC); third-party calls facts only | 852 | Horizon Europe General Annexes 2026–27 (Annex B) read; default rule is a consortium of 3 legal entities from 3 Member/Associated countries, with call-specific exceptions. Full conditions of every open topic are now being staged (`sedia-conditions.json`) so each call can be checked against its own conditions. None Verified yet. |

## Coverage so far

- **Countries (opportunities):** HU, DE, CH, TR, IN, KR, ES, MX, FR, CA, GB, JP, AU, ZA, BR, US, MA, EU (bulk).
- **Countries (services):** US, CA, AU, GB, IN, ES, FR, TW.
- **Languages read:** en, es, fr, pt, tr, id, hi (UIDAI site), zh (Judicial Yuan).
- **Gaps:** Africa beyond South Africa and Morocco; Arabic- and Chinese-language sources; food and housing services;
  individual grants outside the US; EU calls not yet checked call by call.

## Source decisions (2026-12-14)

| Source | Decision | Reason |
|---|---|---|
| business.gov.au (AU federal and state grants) | Staging; builder `build-bgau-records.py` | CC BY 3.0 AU (© Commonwealth of Australia); robots.txt allows grant pages. 561 grant pages: 302 open, 244 closed. Program apply/guidelines pages fetched for what to include. Loans, tax measures, guarantees and directories excluded. |
| UKRI Funding Finder | Staging (facts only) | Site is CC BY-NC-SA 4.0; only facts are taken, descriptions are LocalLink's own. robots.txt allows `/opportunity/`. |
| Minciencias (Colombia) convocatorias | Staging | Spanish-language national calls; robots.txt Crawl-delay 10 s honoured. |
| EURAXESS funding offers | Not used | robots.txt disallows `/jobs/*` and query URLs; 121 funding offers, mostly reposted by an aggregator. |
| European Youth Portal (Solidarity Corps placements) | Not used for now | Returned HTTP 429 (rate limit) to the first request; not retried. |
| Commonwealth Scholarships (CSC UK) | Rejected for this cycle | Master's, PhD and Shared Scholarships 2027/28 closed (20 Oct and 10 Dec 2026); Commonwealth Fellowships closed 5 Nov 2026. Next cycle not yet announced. |
| Indonesia KNB scholarship | Not fetched | robots.txt disallows the site. |
| grants.gov.au (GrantConnect), anid.cl, gobusiness.gov.sg | Not reachable | HTTP 403 from the CDN to automated requests; not worked around. |
| myScheme (India) | Not used | Pages render only with JavaScript and the data sits behind an API key; not worked around. |
| Türkiye Scholarships 2027 | Still Unverified | Official site lists the 2026 call only; the 2027 call is not yet published. |

### Added later on 2026-12-14

| Source | Verified | Notes |
|---|---|---|
| UKRI Funding Finder | 50 | 123 open/upcoming read; 1,568 closed. Invitation-only stages and Innovation Funding Service stubs not verified. |
| Innovate UK (Innovation Funding Service) | 15 | All 16 listed competitions read; one is business support with no direct funding (not verified). |
| business.gov.au | 14 | 561 pages; 243 closed; most open items are standing programs with no closing date, or their program pages do not say what to submit. Loans, tax measures, rebates excluded. |
| FAPESP (Brazil, Portuguese) | 7 | 13 open calls read (PDF and HTML). |
| Royal Society | 8 | Dates cross-checked against the official 2027 table; invitation-only stages excluded. |
| Wellcome | 3 | Apply-anytime schemes; schemes recruiting through partner programmes not verified. |
| TWAS (hand) | 1 | TWAS–FAPESP postdoc for developing-country researchers; ANSO–CAS–TWAS PhD unverified (documents on university pages). |
| Minciencias (Colombia) | 0 | All 8 calls read are closed for 2026. |

Also not used: data.iledefrance.fr API (robots.txt disallows `/api`), IDRC funding pages (robots.txt), AUF (browser challenge),
researchnet-recherchenet.ca (robots.txt disallows all), forskningsradet.no (robots check failed), ICTP schools (open calls with
deadlines, but what to submit is only visible after sign-in: left for later as Unverified).

**Licence decisions needed:** the bulk sources are now listed in `research/sources/registry.json` as `pending_review`
(see `research/import/APPROVAL-PACKAGE.md` §2a). Until the owner approves them, the importer refuses their records.
