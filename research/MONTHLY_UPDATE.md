# Monthly research update (manual, done with Claude)

LocalLink does **not** run a paid search API or an automatic web crawler. New opportunities are found by
asking Claude to do a research session, which writes a batch file into this repository. Nothing reaches the
live site until you run the import yourself, first as a dry run, then a small test, then the rest once you've
approved it.

The automatic part is just the link checker (`.github/workflows/monthly-update.yml`, 1st of each month).
It re-checks source links, marks passed deadlines as expired, and never deletes anything.

## What to say to Claude

Copy this into a new conversation with Claude, with the `emilystarz/locallink` repository connected:

> Run the LocalLink monthly research update. Follow `research/MONTHLY_UPDATE.md` exactly.
> Focus this month on: **[e.g. Latin America and Southeast Asia, paid internships and youth councils]**.
> Search in **[languages, e.g. Spanish, Portuguese, Indonesian, Vietnamese]** as well as English.
> Aim for about **[30]** new candidates, plus re-checking listings whose deadlines are coming up or have passed.
> Write the batch, validate it, push it, run the import as a dry run, then import **5** records as a test
> and verify them in Supabase. Then stop and show me the report. Do not import the rest until I approve.

To review only, without new research:

> Run the LocalLink monthly review only: check listings closing in the next 60 days or closed in the
> last 60 days, find the next cycle's dates on official pages, and prepare an update batch. Dry run only.

## The steps Claude follows

1. **Read the state.** Open `research/coverage.json`: last session, gaps and leads not yet researched.
   Pick the month's focus from what you asked for, then from the gaps.
2. **Review existing listings first.**
   - Listings with a deadline in the next 60 days, or one that passed in the last 60 days.
   - Listings marked Needs review.
   - Anything the link checker reported as failing.

   For each one, open the official page and record the next cycle's dates if they're published. If they
   aren't, set `availability: "closed"` and say so in `verification_note`. Don't guess dates. Reuse the
   listing's existing `key`, so the importer updates it instead of creating a copy.
3. **Find new candidates.** Search by country, by language and by category. Prefer official
   organisations, governments, universities and established non-profits. Aggregator sites (scholarship
   lists, "opportunity desk"-type sites) only provide leads; confirm the details on the official page.
4. **Write a record for each candidate** in a new file, `research/batches/YYYY-MM-<focus>-NN.json`
   (format below). Keep descriptions specific and in your own words, with no copying.
   - Leave unknown fields out or set them to `unknown`. Never fill gaps with guesses.
   - **verified:** an official, current page confirms the key details (who can apply, cost, dates).
   - **unverified:** some details come from secondary sources or are missing. `verification_note` must say exactly what is unconfirmed.
   - **needs_review:** the program exists but its status is unclear (for example, paused or restructured).
   - **rejected:** couldn't confirm it is real or current, or it isn't relevant. Give a `rejection_reason`. Rejected records are only reported, never imported.
5. **Validate** with `node scripts/validate-batch.mjs research/batches/<file>.json`. This also flags
   look-alikes of starter listings. Then run `npm run test:db`, which writes every row into a test copy of
   the database.
6. **Update `research/coverage.json`:** the queries used, languages, counts by status, new gaps, and
   leads still to research.
7. **Commit and push.** No API keys or secrets ever go into the repository.
8. **Dry run.** Go to Actions → *Import research batch* → Run workflow, with the batch file and mode
   `dry-run`. The run summary lists what would be created or updated and what was skipped as a duplicate.
9. **Small test.** Run mode `apply` with limit `5`. The importer reads every row back and reports only
   rows that saved correctly. Check a couple of them on the live site.
10. **Report and stop.** The report covers:
    - Countries and categories covered, languages, queries and sources used.
    - Candidates, and how many were verified, unverified, needs review and rejected.
    - Duplicates found, records actually imported, and any errors.
    - Limitations.

    Then wait for your approval before importing the rest, with a larger limit.

## Batch file format

```json
{
  "batch": "2027-01-latam-01",
  "created": "2027-01-05",
  "focus": "…",
  "listings": [
    {
      "key": "lowercase-stable-key",          // reuse an existing key to update that listing
      "status": "verified | unverified | needs_review | rejected",
      "title": "…", "description": "80–3000 characters, specific, in your own words",
      "category": "internship | research | summer_program | competition | olympiad | scholarship | volunteering | mentorship | fellowship | apprenticeship | youth_council | leadership | entrepreneurship | career_development | workshop | conference | education_program | tutoring | exchange | community_project | grant_award | community_resource | support_service | event",
      "subcategory": "free text", "subjects": ["see scripts/research-lib.mjs SUBJECTS"],
      "organization": { "name": "…", "website_url": "…", "country_code": "XX", "city": "…" },
      "country_code": "XX", "region": "…", "city": "…",
      "lat": 0, "lng": 0, "location_precision": "exact | approximate | city | country",   // omit lat/lng for remote
      "mode": "in_person | remote | hybrid",
      "eligibility_scope": "worldwide | specific_countries | national | local | unknown", "eligible_countries": ["XX"],
      "international_applicants": "yes | no | unknown", "travel_required": "yes | no | unknown",
      "min_age": 13, "max_age": 18, "grade_min": 9, "grade_max": 12,
      "education_levels": ["primary","middle","secondary","recent_graduate","undergraduate","graduate","adult"],
      "education_text": "as the source words it", "eligibility": "…",
      "residency_requirements": "…", "academic_requirements": "…", "experience_requirements": "…",
      "compensation": "paid | stipend | unpaid | not_applicable | unknown",
      "compensation_amount": 0, "compensation_currency": "USD", "compensation_period": "hour | week | month | year | total",
      "cost_type": "free | paid | varies | unknown", "cost_amount": 0, "cost_currency": "USD",
      "application_fee": "none | required | unknown", "application_fee_amount": 0, "application_fee_currency": "USD",
      "funding_available": "yes | no | unknown",
      "application_opens": "YYYY-MM-DD", "deadline": "YYYY-MM-DD", "program_start": "YYYY-MM-DD", "program_end": "YYYY-MM-DD",
      "availability": "open | rolling | ongoing | closed | unknown",
      "duration_text": "…", "time_commitment": "full_time | part_time | flexible | unknown", "hours_per_week": 10,
      "website_url": "…", "application_url": "…", "source_url": "the page the facts came from",
      "additional_sources": ["…"], "details": "…",
      "checked_at": "YYYY-MM-DD", "verification_note": "what is and isn't confirmed",
      "rejection_reason": "only for rejected", "language": "en"
    }
  ]
}
```

## Safety rules the importer enforces

- Community (People Sent) listings, reviews and contributors are never modified or deleted. A candidate
  that matches one is reported as a duplicate and skipped.
- A candidate that matches an existing AI Found listing updates that listing (same id), so its reviews and
  history stay. It's matched by the same key, the same specific source or application link, the same title
  and place, or the same organisation with a near-identical title or description.
- Nothing is ever deleted.
- `apply` always needs a `limit`.
- A listing whose deadline has passed is imported as closed or expired, never as open.
- Every saved row is read back before it's counted as imported, and each import run is logged in `update_runs`.
- The service key exists only as a GitHub Actions secret. It is never in the repository or the website.


## Larger batches (since session 2)

- Batches of several hundred listings are fine. The **Import listings** workflow defaults to `limit = 1000`; use a small limit only for a first trial of a new kind of record.
- Always run `dry-run` first and read the plan: *create*, *update*, *duplicate*, *reject*, *invalid*. Rejected and invalid candidates are never written; duplicates of database rows are skipped; listings with community "people sent" data are never modified.
- Batch `status` may be `verified`, `unverified`, `needs_review`, `expired` or `rejected`. `expired` is stored as an unverified (or, with `verified_before_expiry: true`, verified) listing marked expired and closed, so it stays visible under "show closed".
- A shared *source* page alone no longer counts as a duplicate (news articles and directories list many programmes); it must come with a similar title. A shared specific *application* link still does.


## Verification standard and open data (since session 3)

- **Verified** means an official source (the operator's own site, a government directory or the operator's/government's own dataset) was opened and checked for: the listing exists, who runs it, its location or service area, who can use it, how to access it, and that it is currently operating. Batches with `"format": 2` must record this in `evidence` (`source_kind`, `url`, `checked_fields`); the importer writes it to `verification_evidence`.
- Only verified, current listings with such an evidence record count toward the 10,000 goal (`Database summary` workflow prints the counter). Listings verified before session 3 must be re-checked.
- **Open data:** `scripts/harvest/sources.mjs` lists official datasets; `Harvest open data` (Actions) downloads them, skips records the publisher marks out of service, gives `unverified` to records from datasets older than 12 months, and dry-runs (or, with `mode=apply`, imports) them. Run `Probe research sources` first to see a new dataset's fields.
- Physical places are de-duplicated by position (unnamed street furniture within 20 m; named places within 60 m with similar names).
- One-time events are never imported by research; they belong in People Sent and expire after their date.
