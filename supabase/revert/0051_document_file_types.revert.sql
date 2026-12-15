-- Revert 0051 (hand-written, NOT a migration). Run only if 0051 must be undone.
-- Fails on the check while a non-PDF document exists: delete those documents
-- (app, admin) or keep 0051.
alter table public.documents
  drop constraint if exists documents_mime_type_check;
alter table public.documents
  add constraint documents_mime_type_check check (mime_type = 'application/pdf');

update storage.buckets
  set file_size_limit = null,
      allowed_mime_types = null
  where id = 'documents';

alter table public.company_profile
  drop column if exists email,
  drop column if exists website,
  drop column if exists zalo;
