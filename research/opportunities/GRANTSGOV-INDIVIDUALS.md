# Grants.gov: which notices are genuinely open to individuals

Updated 2026-12-13. Read from each notice's full announcement (NOFO), fetched as text by
`.github/workflows/fetch-documents.yml` into the `research-staging` branch (`docs/`). Grants.gov data is US federal
public-domain material; summaries are LocalLink's own words.

The bulk harvester marks a notice "open to individuals" only when Grants.gov's applicant-type code 21 ("Individuals")
is present. That code is unreliable in both directions, so every candidate is checked against the notice text.

## The six notices coded "Individuals"

| Grants.gov id | Notice | What the full text says | Outcome |
|---|---|---|---|
| 363729 | NOAA SEFSC Bluefin Tuna Research Program | Individuals are eligible alongside universities, nonprofits, companies and governments. $25k–$300k cooperative agreements; full proposals by 31 Dec 2026 via Grants.gov; SAM/eRA registration needed (6+ weeks). | **Verified** (batch 04), labelled *individuals and organisations*; the record warns about registration lead time. |
| 364333 | US Mission Morocco: English Speakers Job Fair (3rd edition) | Individuals, nonprofits, international and government bodies may apply; individuals need no UEI. One award up to $25k; email to Rabatgrants@state.gov by 2 Feb 2027. | **Verified** (batch 04) as a project-delivery award, *individuals and organisations*. Not presented as a personal grant. |
| 363692 | NOAA National Bycatch Reduction Engineering Program | Individuals eligible, but pre-proposals were due 5 Oct 2026 and only those who sent one may submit a full proposal (22 Jan 2027). | **Expired for new applicants** this cycle. Not counted. |
| 362034 | NOAA Alaska Marine Education and Training Mini-Grants | "Individuals" means individuals *as legal entities* (sole proprietorships, LLCs), alongside companies, governments, universities and nonprofits. | **Reclassified: organisations/businesses**, not individuals. Stays Unverified in the organisation bucket. |
| 352845 | FWS Cooperative Agriculture | A non-financial land-use agreement to farm on wildlife refuges ($0 funding). | **Rejected**: not a funding opportunity. |
| 332894 | Army LPS Qubit Collaboratory (BAA) | Grants.gov gives no eligibility text; the BAA documents were not read. | **Unverified**: research collaboration BAA; needs the BAA text before any decision. |

## Genuinely individual awards found in the "other" notices

The applicant-type code for these is "Others", so the harvester classed them as organisational. Each was checked
against its own solicitation.

| Grants.gov id | Award | Who applies | Outcome |
|---|---|---|---|
| 349280 | NSF Mathematical Sciences Postdoctoral Research Fellowships | The fellow, directly in Research.gov | **Verified** (batch 03) |
| 342747 | NSF Astronomy and Astrophysics Postdoctoral Fellowships | The fellow, directly | **Verified** (batch 03) |
| 343875 | NSF Atmospheric and Geospace Sciences Postdoctoral Fellowships | The fellow, directly; accepted any time | **Verified** (batch 03) |
| 361249 | NSF Postdoctoral Research Fellowships in Biology (AI-biology) | The fellow, directly | **Verified** (batch 03) |
| — | NSF Graduate Research Fellowship Program (not in the Grants.gov feed) | The student, directly | **Verified** (batch 03); FY2027 round closed Oct 2026 |

## Checked and not individual (applicant is an institution)

- 355270 EPSCoR Graduate Fellowships, 364033 DOE Genesis Mission Graduate Fellowship Pilot, 359861 NIGMS BURT,
  348985 REU Sites: institutions apply; students benefit later. Kept as organisation funding (Unverified).
- NIH Kirschstein NRSA F31/F32/F33 (358830–358848): individual fellowships, but submitted by a sponsoring institution.
  Classed *both* only after the parent announcement is read (pending).

## Project grants that individuals may apply for (read this session)

| Grants.gov id | Notice | Outcome |
|---|---|---|
| 364307 | US Embassy Bahrain Public Diplomacy Small Grants ($5k–$80k; rounds 31 Jan, 31 May, 15 Aug 2027) | **Verified** (batch 04) |
| 364343 | US Embassy Tunis Public Diplomacy grants ($10k–$200k; rounds 8 Jan, 12 Apr, 30 Jun 2027) | **Verified** (batch 04); notice favours organisations with 2 years' experience — stated in the record |
| 364351 | FWS Sea Duck Joint Venture grants ($10k–$400k; due 13 Mar 2027) | **Verified** (batch 04) |

## Still to read (individuals named in the eligibility text)

364099 / 364142 NOAA BAAs (multi-year broad announcements),
361896 Arctic Doctoral Dissertation Research Improvement Grants (deadline 15 Dec 2026). Older embassy APS notices with no
deadline (Australia 2017, Geneva 2020/2023, Italy, Spain 2022, Libya) look stale and are not counted unless a current
notice is found.
