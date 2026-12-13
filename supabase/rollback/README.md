# Applying 004–006 to the live database: what changes, and how to undo it

Nothing here has been applied to production. Tested on a disposable local Supabase by the
"Test migrations and map (disposable database)" workflow (`tests/migration/run.mjs`).

## What each migration changes

| Migration | Adds | Changes | Existing data |
|---|---|---|---|
| **004** all-ages directory | `categories.kind`; 45 categories; 16 columns on `resources` (listing type, recurrence, audiences, access methods, coverage, service area, hours, 24/7, appointment, access requirements, accessibility, languages, event dates, confidential location); 3 columns on `verification_evidence`; `expire_past_events()`; trigger `resources_before_write_v4` | Replaces `resources_before_write()` (website required only for opportunities/organisations; region-wide or confidential services need no pin; phone numbers from 3 digits; sets listing type from category); widens 3 checks (`availability` + temporarily/permanently closed; `corrections.field` + hours/accessibility/closed/relocated/broken_link/dates; evidence `status_set` + expired) | Sets `listing_type` on existing rows from their category (triggers paused so nothing else changes). Tested: every pre-existing value of every row identical, including `updated_at`. |
| **005** documents, funding, provenance | 10 categories; 29 columns on `resources` (documents, funding, facility, map layer, source/licence, review date, tags); 4 on `verification_evidence`; trigger `resources_before_write_v5` (public submissions cannot set source/licence/map layer; validates documents and parent) | none | none |
| **006** map indexes | 3 indexes for bounds queries | none | none |

No RLS policy, auth table or existing column is removed or changed (verified in the test). Each migration ends with
`notify pgrst, 'reload schema'` so the API sees the new columns immediately.

## Order on the day (after the owner's approval)

1. SQL editor: run `000_snapshot_before_004.sql` (copies the 4 affected tables into the private schema
   `backup_before_004`). Note the counts it prints.
2. Run `004`, then `005`, then `006`.
3. Run the read-only "Database stats" workflow and open the site; check listings, sign-in and the map.
4. When satisfied (e.g. after a week): `drop schema backup_before_004 cascade;`

## Undo

- **Schema rollback:** run `006_down.sql`, `005_down.sql`, `004_down.sql` in that order. Tested: the schema afterwards is
  identical to before 004 (columns, constraints, indexes, functions, triggers, policies), and every pre-existing row is
  identical. Data written into the new columns in the meantime is lost; values the old checks would refuse are mapped
  first (temporarily/permanently closed → closed; new correction fields → other; evidence "expired" → needs_review).
- **Data recovery:** the snapshot tables hold the exact pre-migration rows of `resources`, `categories`, `corrections`
  and `verification_evidence`. The test confirms the snapshot equals the rolled-back `resources` table. To restore a
  table's old rows after a rollback, compare by `id` with the snapshot and copy back what differs (do this in the SQL
  editor with the owner present; never bulk-delete community rows).
- **Supabase Free plan:** no point-in-time recovery; that is why the in-database snapshot is taken first.
