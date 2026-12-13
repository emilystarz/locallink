-- =====================================================================
-- Undo 005. Run 006_down.sql first if 006 was applied.
-- LOSES the data stored in 005's columns (documents, funding, facility, provenance fields and
-- verification checklists). Existing rows, reviews, community content and auth are untouched.
-- Categories added by 005 are removed only if no listing uses them.
-- =====================================================================
drop trigger if exists resources_before_write_v5 on public.resources;
drop function if exists public.resources_before_write_v5();

alter table public.resources
  drop column if exists documents_status, drop column if exists required_documents, drop column if exists document_rules,
  drop column if exists application_steps, drop column if exists waiting_list, drop column if exists appeal_info,
  drop column if exists renewal_info, drop column if exists applicant_type, drop column if exists award_text,
  drop column if exists award_min, drop column if exists award_max, drop column if exists award_currency,
  drop column if exists funding_covers, drop column if exists need_based, drop column if exists merit_based,
  drop column if exists selection_criteria, drop column if exists next_cycle, drop column if exists parent_id,
  drop column if exists location_note, drop column if exists facility_features, drop column if exists public_access,
  drop column if exists seasonal_note, drop column if exists map_layer, drop column if exists source_key,
  drop column if exists source_record_id, drop column if exists source_license, drop column if exists source_attribution,
  drop column if exists next_review_at, drop column if exists tags;

alter table public.verification_evidence
  drop column if exists checklist_type, drop column if exists checklist,
  drop column if exists counts_toward_goal, drop column if exists process;

delete from public.categories c
 where c.slug in ('paperwork_help','tax_help','library_of_things','repair_cafe','public_shower','citizen_science',
                  'public_consultation','artist_residency','call_for_submissions','incubator_accelerator')
   and not exists (select 1 from public.resources r where r.category = c.slug)
   and not exists (select 1 from public.community_needs n where n.category = c.slug);

-- let the API see the new/removed columns immediately
notify pgrst, 'reload schema';
