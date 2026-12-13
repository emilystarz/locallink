-- READ-ONLY. One SELECT that returns every preflight check as rows, so a single Run in the Supabase SQL editor
-- shows all results in one table. Nothing is changed. Copy the result table (or export it as CSV) and send it.
select 'owner' as check_name, tablename as item, tableowner as value
  from pg_tables where schemaname = 'public' and tablename in ('resources','categories','corrections','verification_evidence')
union all
select 'trigger on resources', tgname, case tgenabled when 'O' then 'enabled' when 'D' then 'DISABLED' else tgenabled::text end
  from pg_trigger where tgrelid = 'public.resources'::regclass and not tgisinternal
union all
select 'constraint 004 replaces', conrelid::regclass::text || '.' || conname, 'present'
  from pg_constraint where conname in ('resources_availability_check','corrections_field_check','verification_evidence_status_set_check')
union all
select 'function', proname, 'present'
  from pg_proc where pronamespace = 'public'::regnamespace
   and proname in ('resources_before_write','resources_before_write_v4','resources_before_write_v5','expire_past_events')
union all
select 'rls + policy count', c.relname, case when c.relrowsecurity then 'RLS on' else 'RLS OFF' end || ', ' || count(p.polname) || ' policies'
  from pg_class c left join pg_policy p on p.polrelid = c.oid
 where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' group by c.relname, c.relrowsecurity
union all
select 'leftover backup schema', nspname, 'EXISTS' from pg_namespace where nspname = 'backup_before_004'
union all
select 'size', 'database', pg_size_pretty(pg_database_size(current_database()))
union all
select 'size', 'resources table', pg_size_pretty(pg_total_relation_size('public.resources'))
union all
select 'postgres version', 'server', current_setting('server_version')
order by 1, 2;
