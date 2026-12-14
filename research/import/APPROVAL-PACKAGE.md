# Production approval package — first migration and first opportunity import

Status: **approved by the owner on 2026-12-13 (23:50 ET)**, conditional on §2 (independent backup + preflight). Nothing has been applied to production yet: the backup and the SQL-editor steps are still outstanding.

## 1. What you are asked to approve

1. Apply migrations **004, 005, 006 and 007** to the production Supabase database, in that order, after the
   recovery snapshot (`supabase/rollback/000_snapshot_before_004.sql`).
2. Import the **pilot**: 50 verified opportunities (`research/import/pilot-opportunities-01.json`), then check it.
3. If the pilot passes, import the remaining verified opportunities in batches of up to 500 under the safeguards in §6,
   without asking for each batch.

## 2. What you still need to do first (requires your database password, which only you hold)

| Step | Instructions | Status |
|---|---|---|
| Independent backup + test restore on your computer | `supabase/BACKUP.md` | **waiting for you** |
| Read-only preflight (one query, paste the result) | `supabase/preflight/preflight-one-query.sql` | **waiting for you** |

Send the backup row counts and the preflight output; I compare them with `supabase/preflight/expected-schema.json`
and the counts from the earlier read-only check (269 listings, 1 profile, 0 reviews, 564 revisions).

### 2a. Source licences (decided 2026-12-14 — see research/sources/DECISIONS-2026-12-14.md)

**Update:** the pilot is now `research/import/pilot-opportunities-02.json` (50 records, all from approved sources and with LocalLink wording). `pilot-opportunities-01.json` is superseded: 16 of its records came from Grants.gov and Erasmus Mundus, which are still held.

_Original note:_

`research/VERIFICATION.md` says records from a source are imported only when that source is `approved` or
`approved_with_conditions` in `research/sources/registry.json`. The bulk opportunity sources were never entered there,
so I have added them as **`pending_review`** with the licence as I read it. Approving them is your decision, not mine.
Until you do, `scripts/import-batch.mjs --apply` refuses records from these sources (only the throwaway test database
is exempt). The 50-record pilot has 44 records from these sources.

| Source key | Licence as read | Records in staging |
|---|---|---|
| grants-gov, nih-guide, nsf-solicitations | US federal works, public domain | see counts |
| eu-funding-tenders | CC BY 4.0 (Decision 2011/833); third-party calls facts only | |
| erasmus-mundus | catalogue CC BY 4.0; consortium sites facts only | |
| uk-find-a-grant | Open Government Licence v3.0 | |
| ukri-funding-finder | site CC BY-NC-SA 4.0; facts only, no text reused | |
| business-gov-au | CC BY 3.0 AU, except logos and third-party content | |
| minciencias | provider copyright; facts only | |
| innovate-uk-ifs | GOV.UK service, licence statement not captured; facts only | |
| fapesp | provider copyright; facts only | |
| wellcome | provider copyright; facts only | |
| royal-society | provider copyright; facts only | |

To approve, set `approval` for each key in the registry (or tell me which ones you approve and I will record it).

## 3. What the migrations change

| Migration | Change | Existing data |
|---|---|---|
| 004 | New listing types (services, places, organisations, events), new columns (audiences, access methods, recurrence, appointment, accessibility, …), new categories | No row changed; new columns get defaults |
| 005 | Documents, funding, provenance columns; stricter public submissions (cannot set source/licence) | No row changed |
| 006 | Map indexes and a bounds query | Indexes only |
| 007 | Search column (generated `search_tsv`) and indexes for Discover/Remote filtering | Generated column + indexes only |

Tested on a copy of the live schema in a disposable database (latest run passed every check): every existing row keeps
every value (including `updated_at`); no RLS policy changed; auth users unchanged; each migration re-runs cleanly;
rollback returns the schema and data exactly to the pre-004 state.

## 4. Rollback

`supabase/rollback/007_down.sql` → `006_down.sql` → `005_down.sql` → `004_down.sql` (in that order), or restore the
recovery snapshot `000`. Rolling back 004/005 drops the new columns (their data is lost; no pre-existing data is
touched). Your independent backup is the last resort.

## 5. Import method

`.github/workflows/import-listings.yml` → `scripts/import-batch.mjs` (dry run by default; `apply` requires a limit).
Safeguards enforced in code: community listings, reviews, accounts and organisations are never modified or deleted;
nothing is deleted; matches with community listings are skipped as duplicates; every written row is read back and
compared; network errors are retried; verification evidence is stored per listing.

Tested end to end on the disposable database with all verified candidates (`tests/import/reconcile.mjs`): imported twice,
second run creates nothing, every candidate present exactly once and Verified, community listings and reviews unchanged.

## 6. Safeguards for later batches (after the pilot is approved)

- Only records that pass `validate-batch.mjs` and the audit (`scripts/opps/audit.py`) on the day of import.
- Batches of at most 500; dry run first; apply only if the dry run shows no community-listing conflicts and no invalid rows.
- After each batch: read-back count equals rows written; production verified count by research key equals the batch
  manifest; duplicate check (research key, title + provider) is zero; community listing and review counts unchanged.
- Any failed check stops the sequence and is reported; nothing is rolled back automatically.
- Expired listings are hidden by the existing expiry rules; records are re-checked on their `next_review_at` date.

## 7. Pilot contents

50 records across every source: 6 hand-researched, 10 Erasmus Mundus scholarships, 5 NSF, 8 NIH, 10 EU calls,
6 other US federal, 5 UK government grants. By applicant: 16 individual, 33 organisation, 1 both.
Pilot checks: rows read back; listing pages render applicant type, eligibility, deadline and source; Discover filters
find them; map unaffected (opportunities are not places).
