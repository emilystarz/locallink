# Source decisions — 2026-12-14

Recorded from the owner's message of 2026-12-14 15:13 ET. The per-source detail (licence, version, attribution,
restrictions) is in `research/sources/registry.json`. The importer (`scripts/import-batch.mjs --apply`) refuses any
record whose source is not `approved` / `approved_with_conditions`, and any record still marked `summary_pending`.

## Owner's rules

1. **Conditional approval** for Grants.gov, NIH Guide, NSF, EU Funding & Tenders, Erasmus Mundus, UK Find a Grant and
   business.gov.au. Conditional approval does not override source-specific limits. For each source: record the exact
   licence and version and the required attribution; check that the licence covers the data actually extracted
   (including third-party programme information); check website terms and database/extraction restrictions
   separately; keep URLs and factual evidence; never copy protected descriptions, images or other material; keep
   records blocked while reuse rights are unclear.
2. **Facts-only sources** (UKRI, Innovate UK IFS, FAPESP, Wellcome, Royal Society, Minciencias): research and staging
   continue. "Facts only" is not automatic approval. Before production import, confirm that website terms, database
   rights and extraction restrictions permit the reuse; if uncertain, the source stays pending. No copied text.
3. Research of these and other suitable sources needs no further approval.
4. Nothing here authorises production migrations or live imports.
5. Only genuinely unresolved licensing questions go to the owner.

## Result of the source checks

| Source | Status now | Basis checked | Conditions applied |
|---|---|---|---|
| NIH Guide | approved_with_conditions | NIH web policies: material by federal employees is public domain; contractor material may not be | Credit NIH, link the notice, no logos |
| NSF solicitations | approved_with_conditions | NSF reuse policy: most text public domain; credit line suggested | "Courtesy: U.S. National Science Foundation"; no logo |
| EU Funding & Tenders | approved_with_conditions | Commission legal notice: CC BY 4.0 for EU-owned content; third-party excluded | "© European Union", link, note adaptation; third-party calls facts only |
| UK Find a Grant | approved_with_conditions | Footer: all content under OGL v3.0 unless stated (body links v1) | OGL v3.0 attribution statement; exempt content not used |
| business.gov.au | approved_with_conditions | Copyright page: CC BY 3.0 AU; logos and third-party content excluded; no framing | "© Commonwealth of Australia"; state programmes get LocalLink wording |
| Innovate UK IFS | approved_with_conditions | Its own terms: content may be reproduced under the OGL | OGL attribution; terms also include an indemnity for breach |
| **Grants.gov** | **pending (owner question)** | Data is public domain, but it was read through the Grants.gov API, whose Terms of Service are accepted by use and include an HHS indemnity and an attribution requirement | No further API harvests until decided |
| **Erasmus Mundus** | pending | Catalogue is CC BY 4.0, but deadlines, eligibility and documents come from ~199 consortium websites (third-party) whose terms are not yet checked | Per-site terms check assigned to a research worker |
| UKRI, FAPESP, Wellcome, Royal Society, Minciencias | pending (facts-only) | Terms/database checks not yet done | Records carry LocalLink wording only |

## Copy-protection measures added today

* The repository is public. Staged copies of third-party pages on the `research-staging` branch are now encrypted
  (`scripts/staging-crypt.sh`; public key in the repo, private key only in the research workspace). The branch head
  holds no clear-text copies except public-domain Grants.gov API data and robots.txt files. **Earlier commits on that
  branch still contain clear-text copies** — removing them needs the branch history rewritten (owner decision).
* `scripts/opps/facts-only.py` moves page text extracted by facts-only builders out of the repository and replaces it
  with LocalLink wording (`research/summaries/<source>.json`) or a factual template marked `summary_pending`.
