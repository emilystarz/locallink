# Migrations 004–006: approval package

**Status: Prepared and tested on disposable databases. Not run on production.** Nothing in this package has been run against the live LocalLink database. The only contact with production so far is the read-only preflight described in step 1. It sends GET/HEAD requests and prints counts.

Production today has 001, 002 and 003. Migrations 004, 005 and 006 have run only in two places:
- the embedded test database (PGlite, `npm run test:db`);
- a throwaway local Supabase started inside GitHub Actions by "Test migrations and map (disposable database)". That database is created and deleted on every run.

## Files and order

| Order | File | What it is | Changes data? |
|---|---|---|---|
| 0a | `supabase/preflight/preflight.sql` | Read-only checks (SELECT only) | No |
| 0b | `supabase/rollback/000_snapshot_before_004.sql` | Private copy of 4 tables | Adds a private schema `backup_before_004` (copies only) |
| 1 | `supabase/migrations/004_all_ages_directory.sql` | All-ages directory fields | Adds columns/categories; fills `listing_type` on existing rows |
| 2 | `supabase/migrations/005_documents_funding_provenance.sql` | Documents, funding, provenance fields | Adds columns/categories only |
| 3 | `supabase/migrations/006_map_indexes.sql` | 3 indexes | No |
| undo | `supabase/rollback/006_down.sql` → `005_down.sql` → `004_down.sql` | Reverse, in that order | Removes what 004–006 added |

Each file depends on the one before it:
- 005 needs `categories.kind` from 004.
- 006 needs `map_layer` from 005.
- 004 needs 001–003 as they are in this repository.

## What each migration does

### 004 — all-ages directory

| Item | Detail |
|---|---|
| Tables | No new tables. Changes `categories`, `resources`, `corrections`, `verification_evidence`. |
| Columns | `categories.kind` (not null, default 'opportunity'). 16 on `resources`: `listing_type`, `recurrence`, `audiences`, `access_methods`, `coverage_level`, `service_area`, `hours_text`, `open_24_7`, `appointment`, `access_requirements`, `accessibility`, `accessibility_text`, `languages_served`, `event_date`, `event_end`, `location_confidential`. 3 on `verification_evidence`: `source_kind`, `checked_fields`, `checked_at`. |
| Defaults on existing rows | `listing_type` 'opportunity' (then set from the category), `recurrence`/`coverage_level`/`appointment`/`accessibility` 'unknown', arrays '{}', `location_confidential` false. The rest are null. |
| Rows changed | Categories: 45 rows added; `kind` set on 4 existing ones (support_service, community_resource, tutoring → service; event → event). `kind` is a new column, so no existing value changes. Resources: `listing_type` is set from each row's category, with user triggers paused for that one statement so `updated_at` and other fields stay as they are. |
| Constraints | New checks on the new columns. Re-created, wider: `resources_availability_check` (+ temporarily_closed, permanently_closed), `corrections_field_check` (+ hours, accessibility, closed, relocated, broken_link, dates), `verification_evidence_status_set_check` (+ expired). Wider means every value allowed before is still allowed. |
| Indexes | `resources_listing_type_idx` |
| Functions / triggers | Replaces `resources_before_write()`: URL required only for opportunities and organisations; phone from 3 digits instead of 6; location may be blank for confidential or region-wide services; sets `listing_type` from the category. Adds trigger `resources_before_write_v4`. Adds `expire_past_events()`, executable by service_role only. |
| RLS / permissions | No policy changes. `grant all on all tables in schema public to service_role` (Supabase normally grants this already; the server key also bypasses RLS). |
| App compatibility | The site now live works with both the old and the new schema. It probes once and falls back. Tested on the old schema, the new schema and after rollback. |
| Can fail if | Production differs from 001–003 (preflight checks this); the user running it does not own the tables (preflight block 1); an `availability`, `corrections.field` or `status_set` value exists outside the old lists (preflight section 3). |
| Rollback | `004_down.sql`: maps new values back to old ones, restores the 3 checks and the 001 function, drops the added columns, function, trigger and unused categories. |

**The edit made to 004 during the previous phase (Doc A item):**

| Question | Answer |
|---|---|
| What changed | The statement that fills `listing_type` on existing rows is now wrapped in `alter table public.resources disable trigger user; … enable trigger user;`. `notify pgrst, 'reload schema';` was added at the end. |
| Why | Without the pause, the update fired two triggers on every existing listing. `resources_touch` would have changed `updated_at` (making every listing look recently edited). `resources_before_write` would have re-normalised fields. The migration test found it: rows were not byte-identical afterwards. |
| Has it run anywhere? | Only in PGlite and the disposable Supabase. Never in production. 004 was never run in production before the edit either, so production has no "old 004" to reconcile. |
| Safe on the current production schema? | Yes, if production matches 001–003. The preflight checks that from outside (columns, categories, values) and with `preflight.sql` from inside (owner, triggers, constraint names, functions, policies). |
| Side effects of the pause | `DISABLE TRIGGER USER` takes a short exclusive lock on `resources` (269 rows: well under a second) and needs the table owner, which is `postgres` in the SQL editor. If the statement fails half-way, the triggers stay off. The migration runs as one transaction in the SQL editor, so a failure rolls everything back, including the pause. See "If something fails". |

### 005 — documents, funding, provenance

| Item | Detail |
|---|---|
| Columns | 29 on `resources`: documents and process (`documents_status`, `required_documents`, `document_rules`, `application_steps`, …); funding (`applicant_type`, award amount/currency/period, `funding_covers`, …); facility (`parent_id`, `facility_features`, `public_access`, `map_layer`); provenance (`source_key`, `source_record_id`, `source_license`, `source_attribution`, `next_review_at`, `tags`). 4 on `verification_evidence`: `checklist_type`, `checklist`, `counts_toward_goal`, `process`. |
| Defaults on existing rows | Text statuses 'unknown', arrays '{}', `required_documents` '[]', `map_layer` 'main', `counts_toward_goal` false; the rest null. |
| Rows changed | 10 categories added. No existing values change. |
| Constraints | Checks on the new columns only; `parent_id` references `resources(id)` (on delete set null) and cannot point to itself. |
| Indexes | `resources_parent_idx`, `resources_source_key_idx` (not unique), `resources_next_review_idx` |
| Functions / triggers | `resources_before_write_v5`: signed-in members of the public cannot set source/licence/review fields or the map layer. It rejects a hidden or missing parent (BAD_PARENT) and malformed document lists (BAD_DOCUMENTS). Imports and admins use the server key and are not affected. |
| RLS / permissions | No policy changes; same service_role grant as 004. |
| Can fail if | 004 has not run. |
| Rollback | `005_down.sql` |

### 006 — map indexes

Three indexes, no data, no policies: `resources_lat_lng_idx`, `resources_layer_lat_lng_idx`, `resources_type_mode_idx`. Needs `map_layer` from 005. Rollback with `006_down.sql`, which drops the indexes.

## Test results (disposable database, GitHub Actions run 49140446020)

| Check | Result |
|---|---|
| 004 → 005 → 006 apply on a production-like copy (001–003, plus seeded users, listings, reviews, corrections, evidence) | Pass |
| Each applies twice without error (idempotent) | Pass |
| Schema difference after migration | +53 columns, +20 constraints, 3 constraints widened, +7 indexes, +3 functions, 1 function replaced, +2 triggers, 0 policy or RLS changes |
| Every pre-existing row, every column, compared by primary key | Unchanged, including `updated_at` (categories: +55 new rows) |
| Rollback 006 → 005 → 004 | Schema identical to before; every pre-existing row identical |
| Snapshot tables equal the rolled-back tables | Pass |
| Re-apply after rollback | Same schema as the first apply |
| Behaviour (submissions, moderation, rate limit, RLS) before and after | Pass |
| Built site against old schema, new schema and rolled-back schema | Pass |

**What the test cannot prove.** The disposable database was built from this repository's 001–003 plus synthetic data. It cannot show:
- whether someone changed production by hand, for example in the dashboard;
- whether production holds values the synthetic data does not;
- how the live API and its cache behave.

That is why the preflight exists. Passing tests is not proof of production safety. The preflight narrows the gap; it does not close it. The snapshot and rollback cover what remains.

## Step 1 — preflight (read-only)

1. GitHub → Actions → **Production preflight (read-only)** → Run workflow. Open the run summary.
   - Expected: "No differences found in what the REST API can see."
   - If it says PROBLEM, stop and send me the summary. It contains counts and names only.
2. Supabase dashboard → SQL editor → New query. Paste one numbered block from `supabase/preflight/preflight.sql` at a time and press Run. Expected:
   - block 1: owner `postgres` for all 4 tables;
   - block 2: triggers `resources_before_write` and `resources_touch`;
   - block 3: 3 rows;
   - block 4: only `resources_before_write`;
   - block 5: note the policy counts;
   - block 6: no rows;
   - block 7: size well under 500 MB.

## Step 2 — snapshot (beginner guide)

**What it is.** A copy of the four tables the migrations touch: `resources`, `categories`, `corrections` and `verification_evidence`. The copy sits in a separate, private schema called `backup_before_004`, inside the same database. It is not a file and is never downloaded.

**What it contains.**
- Every listing, including `submitted_by`. That is the account id of whoever submitted it, not a name or email.
- Every correction, including the account id of the person who sent it and the text they suggested.
- All verification evidence and the category list.

It does not contain reviews, reports, profiles or sign-in data. None of those are touched by 004–006.

**How it is protected.** The script removes access for `public`, `anon` and `authenticated`, so the website and the public API cannot read it. Only the dashboard (SQL editor) and the server key can.

**Never:**
- export it;
- download it as CSV;
- paste its rows into GitHub, an issue, a chat or a log;
- make it a public view.

**Create it.** In the SQL editor, paste all of `supabase/rollback/000_snapshot_before_004.sql` and run it.
- Expected result: a small table showing `taken_at` and the four row counts.

**Confirm it.**
1. The counts must equal the preflight's "Row counts" section.
2. Also run `select * from backup_before_004.taken_at;`. You should see the same numbers.

If they differ, stop.

**Restore (only if needed, with me present).**
1. First run the down scripts (below).
2. Then compare each table with its backup by `id`, and copy back only rows that differ.
3. Never delete community rows in bulk.

The down scripts alone already return every pre-existing row to its earlier state (tested). The snapshot is the second safety net.

**Remove it** once you are satisfied (about a week): `drop schema backup_before_004 cascade;`

## Step 3 — run the migrations (only after your explicit approval)

For each of 004, 005 and 006, in that order:
1. SQL editor → New query.
2. Paste the whole file.
3. Press Run.

| File | Expected message | Then check |
|---|---|---|
| 004 | "Success. No rows returned" | `select count(*) from categories;` → previous count + 45 |
| 005 | "Success. No rows returned" | `select count(*) from categories;` → + 10 more |
| 006 | "Success. No rows returned" | `select indexname from pg_indexes where tablename='resources' and indexname like 'resources_%lat%';` → 2 rows |

Afterwards:
- Run **Production preflight (read-only)** again. It will now report the 004–006 columns as "already present", which is expected. Row counts must be unchanged, apart from categories.
- Open the site, check that the map and listings load, sign in, and open a listing.

## If something fails

- **An error during a file.** The SQL editor runs the file as a single transaction, so nothing from that file is kept, including the trigger pause in 004. Copy the error text and send it to me. Do not run the next file.
  - Check with `select tgname, tgenabled from pg_trigger where tgrelid='public.resources'::regclass and not tgisinternal;`. Every row should show `O` (enabled).
  - If a trigger shows `D`, run `alter table public.resources enable trigger user;`.
- **004 succeeded but 005 failed.** Leave 004 in place. It is compatible with the current site. Send me the error.
- **The site misbehaves afterwards.** Run `006_down.sql`, `005_down.sql`, then `004_down.sql`, each as a separate query.
  - Expected: "Success. No rows returned".
  - Then confirm that the counts match the snapshot.
  - Data entered into the new columns in the meantime is lost by the undo. Nothing existing is lost.

## Not approved, not done

- Running any of this on production.
- Any production SQL other than the read-only preflight.
- Imports, publication of pilot records, deletion of any existing row.
