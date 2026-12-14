# Research throughput — bottleneck audit (2026-12-14)

All figures are measured from the repository (`scripts/opps/throughput.py` → `research/THROUGHPUT.json`), not estimated.

## Pipeline totals (all sources)

| Stage | Count |
|---|---|
| Pages/items read by fetchers (staged) | UKRI 1,691 · business.gov.au 561 + 264 linked · Grants.gov 787 postings + 201 NOFOs · EU 852 topics + 117 call documents · NIH/NSF ~330 notices · Erasmus Mundus 199 programmes · UK Find a grant 118 · smaller sources ~60 |
| Records built (open/upcoming candidates) | 1,698 |
| Verified in staging | 815 (48% of records built) |
| Unverified (evidence incomplete) | 844 |
| Needs review | 39 |
| Closed / expired / rejected at build | 2,180 |
| Duplicates removed by audit | 8 (plus 85 dropped at harvest) |
| Approved for import (approved source + LocalLink wording) | 612 |
| Held — source licence pending | 191 (Grants.gov 74, UKRI 50, Erasmus Mundus 49, Royal Society 8, FAPESP 7, Wellcome 3) |
| Held — LocalLink summary pending | 12 (business.gov.au state programmes) |
| Individual or "both" applicant types among verified | 88 (11%) |
| Non-English records | 18 |

## Verified over time (export manifest history)

| Time (ET) | Verified |
|---|---|
| 13 Dec (start of directive) | 590 audited → 581 passed |
| 13 Dec 21:56 | 687 |
| 14 Dec 06:26 | 717 |
| 14 Dec 08:33 | 767 |
| 14 Dec 09:23 | 815 |

The last single-worker block (06:26–09:23) produced **98 verified in about 3 hours (~33/hour)**. At that rate 25,000 would
take ~730 working hours. Most wall-clock time was spent waiting on sequential runner fetches.

## Yield by source (verified ÷ records built)

| Source | Built | Verified | Rate | Note |
|---|---|---|---|---|
| Innovate UK IFS | 16 | 15 | 94% | Structured pages list every application question |
| NIH Guide | 199 | 178 | 89% | Very regular notices |
| EU Funding & Tenders | 412 | 319 | 77% | Structured topic data + call documents |
| NSF | 109 | 72 | 66% | Deadline rules sometimes not machine-readable |
| FAPESP | 13 | 7 | 54% | Portuguese; PDFs |
| Royal Society | 15 | 8 | 53% | |
| UKRI | 123 | 50 | 41% | 1,568 of 1,691 pages fetched were closed (93% wasted fetches) |
| Grants.gov NOFOs | 204 | 74 | 36% | Eligibility/amount often only in attachments |
| Erasmus Mundus | 199 | 49 | 25% | 127 lack a confirmed current deadline |
| UK Find a grant | 118 | 19 | 16% | 66 applicant type unclear, 62 amount not stated |
| business.gov.au | 256 | 14 | 5% | 234 do not say what to submit; 162 are standing programmes without a closing date |

## Why records fail verification (unverified + needs review, 883 records; a record can have several reasons)

| Reason | Records |
|---|---|
| No confirmed deadline or current cycle | 388 |
| What to submit (documents) not stated | 382 |
| Amount not stated | 313 |
| Eligibility not found | 163 |
| Applicant type unclear | 124 |
| Invitation-only stage | 16 |

## Bottlenecks found

1. **Serial fetching.** `fetch-documents` had one concurrency group, so parallel requests cancelled or queued each
   other; long crawls (UKRI ~70 min, business.gov.au linked pages ~95 min) blocked the next step. *Fixed:* one group
   per run/batch, longer push retries, socket timeouts, Crawl-delay honoured.
2. **One researcher.** Every source was discovered, fetched, parsed and verified in sequence by one agent. *Fixed:*
   parallel workers by region/source family (`research/WORKERS.md`), each with its own queue.
3. **Wasted fetches on closed items.** Sitemaps include closed calls (UKRI 93% closed). *Next:* prefer listing pages
   that filter open calls; record per-source open ratios in the queue files.
4. **Low-yield bulk sources** (business.gov.au, UK Find a grant) fail on documents/amount. Their remaining records need
   per-programme pages, which costs more than new high-yield sources. Deprioritised.
5. **Licensing held 191 verified records**, and copied text in facts-only records would have blocked import. *Fixed:*
   source decisions recorded; facts-only wording step; approved-for-import file separated from held records.
6. **Coverage concentration:** 89% organisation-only, 98% English, almost all US/EU/UK. Workers are assigned to
   Africa, Latin America, MENA/Central Asia, East Asia, South/Southeast Asia, global organisations and non-English Europe.

## What is automated / what stays manual

Automated (source-specific builders + audit): status and deadline extraction, closed-call rejection, applicant-type
and eligibility extraction, document lists, duplicate detection (external id, title+provider, `find-dup.py`),
licence tier, last-checked dates, URL presence. Manual (workers): reading irregular official pages, judging whether
the upcoming cycle is confirmed, writing LocalLink's own wording, and source licence/terms review.
