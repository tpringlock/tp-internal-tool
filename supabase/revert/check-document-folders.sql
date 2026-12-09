-- Read-only check after 0052 (C2 + C3): every list must be empty, and
-- `documents` / `projects` must equal the counts taken before (before 0052
-- the folder table does not exist yet: count documents and projects alone).
--   npx supabase db query --linked --read-only -f supabase/revert/check-document-folders.sql
select json_build_object(
  'documents', (select count(*) from public.documents),
  'projects', (select count(*) from public.projects),
  'folders', (select count(*) from public.document_folders),
  'project_roots', (select count(*) from public.document_folders where project_id is not null and parent_id is null),
  -- documents without a folder, or whose project differs from the folder's
  'doc_folder_mismatch', (
    select coalesce(json_agg(d.id), '[]'::json)
    from public.documents d
    left join public.document_folders f on f.id = d.folder_id
    where f.id is null or d.project_id is distinct from f.project_id
  ),
  -- projects without exactly one root folder
  'projects_without_root', (
    select coalesce(json_agg(p.id), '[]'::json)
    from public.projects p
    where (select count(*) from public.document_folders f
           where f.project_id = p.id and f.parent_id is null) <> 1
  ),
  -- folders whose client differs from their project's client
  'folder_client_mismatch', (
    select coalesce(json_agg(f.id), '[]'::json)
    from public.document_folders f
    join public.projects p on p.id = f.project_id
    where f.client_id is distinct from p.client_id
  ),
  -- children whose zone / client / project / depth differ from the parent's
  'child_parent_mismatch', (
    select coalesce(json_agg(c.id), '[]'::json)
    from public.document_folders c
    join public.document_folders p on p.id = c.parent_id
    where c.zone <> p.zone
       or c.client_id is distinct from p.client_id
       or c.project_id is distinct from p.project_id
       or c.depth <> p.depth + 1
  )
) as check_document_folders;
