-- READ-ONLY checks to run in the Supabase SQL editor BEFORE migrations 004–006.
-- Every statement is a SELECT. Nothing is changed. Paste the whole file and press Run;
-- the editor shows the last result, so run each numbered block on its own if you want to see all of them.

-- 1. Who owns the tables 004 touches (004 pauses triggers with ALTER TABLE ... DISABLE TRIGGER USER,
--    which needs the owner; in the SQL editor you are "postgres"). Expected: postgres for all four.
select tablename, tableowner from pg_tables
where schemaname = 'public' and tablename in ('resources','categories','corrections','verification_evidence');

-- 2. Triggers on resources. Expected after 001–003: resources_before_write and resources_touch (names may
--    show as listed in 001). Anything else means production has drifted from the repository.
select tgname, tgenabled from pg_trigger
where tgrelid = 'public.resources'::regclass and not tgisinternal order by 1;

-- 3. Check constraints 004 drops and re-creates. Expected: resources_availability_check,
--    corrections_field_check, verification_evidence_status_set_check all exist.
select conrelid::regclass as table_name, conname from pg_constraint
where conname in ('resources_availability_check','corrections_field_check','verification_evidence_status_set_check');

-- 4. Functions 004/005 replace or add. Expected: resources_before_write exists;
--    resources_before_write_v4, resources_before_write_v5 and expire_past_events do NOT exist yet.
select proname from pg_proc where pronamespace = 'public'::regnamespace
and proname in ('resources_before_write','resources_before_write_v4','resources_before_write_v5','expire_past_events');

-- 5. Row-level security is on and the policy count (write the number down; it must be the same afterwards).
select c.relname, c.relrowsecurity, count(p.polname) as policies
from pg_class c left join pg_policy p on p.polrelid = c.oid
where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
group by 1,2 order by 1;

-- 6. No backup schema left from an earlier attempt. Expected: no rows.
select nspname from pg_namespace where nspname = 'backup_before_004';

-- 7. Database size (Free plan limit is 500 MB; the snapshot roughly doubles the size of the four tables).
select pg_size_pretty(pg_database_size(current_database())) as database_size,
       pg_size_pretty(pg_total_relation_size('public.resources')) as resources_size;
