-- Read-only: files in the `documents` bucket with no documents row (C1).
-- They come from uploads abandoned between the upload to Storage and the
-- "finish" step (tab closed, network lost). Delete them only after review.
--   npx supabase db query --remote --read-only -f supabase/revert/list-orphan-documents.sql
select o.name as storage_path,
       (o.metadata ->> 'size')::bigint as bytes,
       o.metadata ->> 'mimetype' as mime_type,
       o.created_at
from storage.objects o
left join public.documents d on d.storage_path = o.name
where o.bucket_id = 'documents'
  and d.id is null
order by o.created_at desc;
