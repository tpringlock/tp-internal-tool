-- 0051 (C1): more document file types, and contact fields on the company profile.
--
-- DRAFT for review: move to supabase/migrations/ only once approved.
--
-- 1. documents.mime_type: PDF only -> the C1 list (lib/documents/file-types.ts).
--    Every existing row is a PDF, so the new check holds for them.
-- 2. documents bucket: 50 MiB per object and the same MIME list. Uploads now
--    go straight from the browser to Storage with a signed upload URL (the
--    4.5 MB Vercel request limit rules out the server action for big files),
--    so the bucket is what enforces size and declared type on the bytes.
--    The project-wide "Upload file size limit" (Storage settings) must stay
--    >= 50 MB (it already is for the academy bucket, 0019).
-- 3. company_profile: email, website, Zalo (footer of the share pages, C4/C6;
--    edited at /admin/company). Not printed on the HSTT.
-- Billing tables are untouched (check-real-contracts.sql is unaffected).

alter table public.documents
  drop constraint if exists documents_mime_type_check;

alter table public.documents
  add constraint documents_mime_type_check check (mime_type in (
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/zip',
    'application/vnd.rar'
  ));

update storage.buckets
  set file_size_limit = 52428800,  -- 50 MiB
      allowed_mime_types = array[
        'application/pdf',
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/heic',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/zip',
        'application/vnd.rar'
      ]
  where id = 'documents';

alter table public.company_profile
  add column if not exists email   text not null default '',
  add column if not exists website text not null default '',
  add column if not exists zalo    text not null default '';
