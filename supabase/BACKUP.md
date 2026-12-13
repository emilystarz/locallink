# Independent backup before migrations 004–006

**Status: Prepared. Not taken yet. Only you can take it: it needs the database password, which stays with you.**

The in-database snapshot (`rollback/000_snapshot_before_004.sql`) lives in the same database it protects. It is not
enough on its own. If the project were lost or damaged it would be lost too. Supabase itself recommends that Free-plan projects regularly export
their data with the Supabase CLI `db dump` command and keep off-site backups
(supabase.com/docs/guides/platform/backups). Also check **Dashboard → Database → Backups**. Some sources say Free projects have no downloadable
scheduled backups, so do not rely on that page.

## What the backup contains

- **Roles:** the custom database roles.
- **Schema:** every table, function, trigger, policy and index.
- **Data:** every row, including:
  - listings
  - corrections and verification evidence
  - **reviews, reports, revisions, profiles, organizations and community needs**
  - **sign-in accounts** (the `auth` schema: account emails and hashed sign-in data)

It does **not** include Storage files. LocalLink does not use Storage.

Because it contains personal data (emails, user ids, submitted text), treat the files like a password:

- Keep them **only on your own computer** (or an encrypted drive). Never put them in the `locallink` folder: they could be committed by accident (`*.dump` and `backup-*/` are now git-ignored as a guard).
- Never upload them to GitHub, a chat, an issue, a public link or a shared drive.
- Delete old copies you no longer need.

## Steps (about 10 minutes, on your computer)

You need Node.js (already installed for this project) and Docker Desktop **or** PostgreSQL client tools version ≥ the
server version. The `postgres version` row of the preflight query shows the server version.

1. In Supabase: **Project Settings → Database → Connection string** → choose **Session pooler**, URI format. Copy it
   and replace `[YOUR-PASSWORD]` with your database password (reset it there if you don't know it). Don't send it to anyone.
2. Open a terminal in a folder **outside** the repository, for example `~/locallink-backups`, and run (paste your string where shown):
   ```
   npx supabase db dump --db-url "PASTE-CONNECTION-STRING" -f roles.sql --role-only
   npx supabase db dump --db-url "PASTE-CONNECTION-STRING" -f schema.sql
   npx supabase db dump --db-url "PASTE-CONNECTION-STRING" -f data.sql --use-copy --data-only
   ```
   Each command ends without an error and creates its file. `data.sql` will be the largest.
3. **Confirm it worked.** Check that the data file contains the main tables:
   ```
   grep -c "^COPY" data.sql
   grep "^COPY public.resources\|^COPY public.reviews\|^COPY public.profiles\|^COPY auth.users" data.sql
   ```
   You should see a `COPY` line for each of those four tables. To check row counts properly, restore into a throwaway local database (step 4) and
   compare with the preflight's "Row counts": resources 269, revisions 564, organizations 236, profiles 1 (as of 13 Dec 2026).
4. **Test restore (recommended, local only):**
   ```
   docker run --name ll-restore -e POSTGRES_PASSWORD=test -d -p 55432:5432 postgres:17
   psql "postgresql://postgres:test@localhost:55432/postgres" -f roles.sql -f schema.sql -f data.sql
   psql "postgresql://postgres:test@localhost:55432/postgres" -c "select count(*) from public.resources"
   docker rm -f ll-restore
   ```
   Errors about Supabase-only extensions or roles are expected in a plain Postgres container. The row counts are what matter.
5. Tell me the counts (numbers only). I will then mark the backup as confirmed in the package.

## Restoring from this backup (only with both of us present)

- **Preferred:** restore into a **new** Supabase project, check it, then point the site at it. That never touches the damaged
  project. Supabase's guide is "Backup and restore using the CLI".
- **Restore into the same project:** only after the down scripts have been tried. It replaces data, so it needs a separate explicit decision.

## Why this protects the excluded tables too

Migrations 004–006 never touch reviews, reports, revisions, profiles, organizations, community needs or `auth`:

- they add nothing there, change nothing there and remove nothing there;
- in the disposable-database test, every row of every one of those tables was byte-identical before and after, and after rollback (auth users 3 → 3);
- no RLS policy changes in any table.

So for those tables the risk from the migrations themselves is nil by design and by test. The independent backup is there for
the risks the test cannot rule out: a mistake while running the SQL, a platform problem, or production differing from the repository.
