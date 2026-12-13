-- =====================================================================
-- Recovery snapshot — run in the Supabase SQL editor IMMEDIATELY BEFORE migration 004.
-- Copies every table that 004/005/006 touch into a private schema inside the same database.
-- Nothing leaves the database; the schema is not exposed through the API (only "public" is).
-- Restore procedure: supabase/rollback/README.md. Delete the schema once the migration is confirmed:
--   drop schema backup_before_004 cascade;
-- =====================================================================
create schema if not exists backup_before_004;
revoke all on schema backup_before_004 from public, anon, authenticated;

create table backup_before_004.resources as table public.resources;
create table backup_before_004.categories as table public.categories;
create table backup_before_004.corrections as table public.corrections;
create table backup_before_004.verification_evidence as table public.verification_evidence;
create table backup_before_004.taken_at as select now() as taken_at,
  (select count(*) from public.resources) as resources, (select count(*) from public.categories) as categories,
  (select count(*) from public.corrections) as corrections, (select count(*) from public.verification_evidence) as evidence;

-- belt and braces: no API role can read the copies even if schema usage were granted later
revoke all on all tables in schema backup_before_004 from public, anon, authenticated;

select * from backup_before_004.taken_at;
