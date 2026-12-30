-- Private, account-owned audio vault. Apply only after reviewing the project bucket state.
-- No existing local IndexedDB files are moved or deleted by this migration.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'imperium-private-audio',
  'imperium-private-audio',
  false,
  52428800,
  array['audio/aac','audio/flac','audio/m4a','audio/mp3','audio/mp4','audio/mpeg','audio/ogg','audio/wav','audio/webm','audio/x-flac','audio/x-m4a','audio/x-wav']
)
on conflict (id) do update set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Imperium audio owner read" on storage.objects;
drop policy if exists "Imperium audio owner upload" on storage.objects;
drop policy if exists "Imperium audio owner update" on storage.objects;
drop policy if exists "Imperium audio owner delete" on storage.objects;

create policy "Imperium audio owner read"
on storage.objects for select to authenticated
using (bucket_id = 'imperium-private-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "Imperium audio owner upload"
on storage.objects for insert to authenticated
with check (bucket_id = 'imperium-private-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "Imperium audio owner update"
on storage.objects for update to authenticated
using (bucket_id = 'imperium-private-audio' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'imperium-private-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "Imperium audio owner delete"
on storage.objects for delete to authenticated
using (bucket_id = 'imperium-private-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
