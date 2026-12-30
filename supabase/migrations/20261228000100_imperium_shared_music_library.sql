-- Private shared Music Bank. This migration creates the isolated data plane only.
-- It deliberately creates no library or membership rows and never changes the
-- existing imperium-private-audio bucket, policies, or workspace records.
begin;

create table if not exists public.imperium_music_libraries (
  id uuid primary key default gen_random_uuid(),
  library_key text not null unique check (length(library_key) between 8 and 120),
  display_name text not null default 'IMPERIUM Shared Music',
  created_at timestamptz not null default now()
);

create table if not exists public.imperium_music_library_members (
  library_id uuid not null references public.imperium_music_libraries(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  member_role text not null default 'contributor' check (member_role in ('owner','contributor')),
  added_at timestamptz not null default now(),
  primary key (library_id, user_id)
);

create table if not exists public.imperium_shared_music_tracks (
  id uuid primary key default gen_random_uuid(),
  library_id uuid not null references public.imperium_music_libraries(id) on delete cascade,
  sha256 char(64) not null check (sha256 ~ '^[a-f0-9]{64}$'),
  title text not null check (length(trim(title)) between 1 and 300),
  artist text not null default '' check (length(artist) <= 300),
  object_path text not null,
  content_type text not null check (content_type in ('audio/aac','audio/flac','audio/m4a','audio/mp3','audio/mp4','audio/mpeg','audio/ogg','audio/wav','audio/webm','audio/x-flac','audio/x-m4a','audio/x-wav')),
  byte_size bigint not null check (byte_size > 0 and byte_size <= 52428800),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  unique (library_id, sha256),
  unique (library_id, object_path),
  check (object_path = library_id::text || '/' || left(sha256, 2) || '/' || sha256)
);

create index if not exists imperium_shared_music_tracks_library_active_idx
  on public.imperium_shared_music_tracks (library_id, archived_at, title);

alter table public.imperium_music_libraries enable row level security;
alter table public.imperium_music_library_members enable row level security;
alter table public.imperium_shared_music_tracks enable row level security;

revoke all on public.imperium_music_libraries from public, anon, authenticated;
revoke all on public.imperium_music_library_members from public, anon, authenticated;
revoke all on public.imperium_shared_music_tracks from public, anon, authenticated;
grant select on public.imperium_music_libraries to authenticated;
grant select on public.imperium_music_library_members to authenticated;
grant select, insert on public.imperium_shared_music_tracks to authenticated;
grant update (sha256, title, artist, object_path, content_type, byte_size, updated_at, archived_at)
  on public.imperium_shared_music_tracks to authenticated;

drop policy if exists "Shared music library members can read libraries" on public.imperium_music_libraries;
create policy "Shared music library members can read libraries"
  on public.imperium_music_libraries for select to authenticated
  using (exists (
    select 1 from public.imperium_music_library_members m
    where m.library_id = imperium_music_libraries.id and m.user_id = (select auth.uid())
  ));

drop policy if exists "Users can read their music memberships" on public.imperium_music_library_members;
create policy "Users can read their music memberships"
  on public.imperium_music_library_members for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Shared music members can read tracks" on public.imperium_shared_music_tracks;
create policy "Shared music members can read tracks"
  on public.imperium_shared_music_tracks for select to authenticated
  using (exists (
    select 1 from public.imperium_music_library_members m
    where m.library_id = imperium_shared_music_tracks.library_id and m.user_id = (select auth.uid())
  ));

drop policy if exists "Shared music members can add tracks" on public.imperium_shared_music_tracks;
create policy "Shared music members can add tracks"
  on public.imperium_shared_music_tracks for insert to authenticated
  with check (
    created_by = (select auth.uid()) and exists (
      select 1 from public.imperium_music_library_members m
      where m.library_id = imperium_shared_music_tracks.library_id and m.user_id = (select auth.uid())
    )
  );

drop policy if exists "Shared music members can edit or archive tracks" on public.imperium_shared_music_tracks;
create policy "Shared music members can edit or archive tracks"
  on public.imperium_shared_music_tracks for update to authenticated
  using (exists (
    select 1 from public.imperium_music_library_members m
    where m.library_id = imperium_shared_music_tracks.library_id and m.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.imperium_music_library_members m
    where m.library_id = imperium_shared_music_tracks.library_id and m.user_id = (select auth.uid())
  ));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'imperium-shared-music', 'imperium-shared-music', false, 52428800,
  array['audio/aac','audio/flac','audio/m4a','audio/mp3','audio/mp4','audio/mpeg','audio/ogg','audio/wav','audio/webm','audio/x-flac','audio/x-m4a','audio/x-wav']
)
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from storage.buckets
    where id = 'imperium-shared-music' and name = 'imperium-shared-music'
      and public is false and file_size_limit = 52428800
      and allowed_mime_types = array['audio/aac','audio/flac','audio/m4a','audio/mp3','audio/mp4','audio/mpeg','audio/ogg','audio/wav','audio/webm','audio/x-flac','audio/x-m4a','audio/x-wav']
  ) then
    raise exception 'imperium-shared-music bucket settings differ from the private audio-only defaults; stop and review the existing bucket before continuing';
  end if;
end $$;

drop policy if exists "Shared music members can read objects" on storage.objects;
create policy "Shared music members can read objects"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'imperium-shared-music' and exists (
      select 1 from public.imperium_music_library_members m
      where m.library_id::text = (storage.foldername(name))[1] and m.user_id = (select auth.uid())
    )
  );

drop policy if exists "Shared music members can upload objects" on storage.objects;
create policy "Shared music members can upload objects"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'imperium-shared-music' and exists (
      select 1 from public.imperium_music_library_members m
      where m.library_id::text = (storage.foldername(name))[1] and m.user_id = (select auth.uid())
    )
  );

-- Shared audio objects are immutable. Replacements create a content-addressed
-- object and update the shared row; old objects are retained for safe review.
drop policy if exists "Shared music members can update objects" on storage.objects;
drop policy if exists "Shared music members can delete objects" on storage.objects;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'imperium_shared_music_tracks'
     ) then
    alter publication supabase_realtime add table public.imperium_shared_music_tracks;
  end if;
end $$;

commit;

-- After review, create one library and add only the two intended auth.users UUIDs:
-- insert into public.imperium_music_libraries (library_key, display_name)
-- values ('<long-random-non-secret-library-key>', 'Monarch & Phoenix Music');
-- insert into public.imperium_music_library_members (library_id, user_id, member_role)
-- select id, '<MONARCH_AUTH_UUID>'::uuid, 'owner' from public.imperium_music_libraries where library_key = '<same-key>'
-- union all
-- select id, '<PHOENIX_AUTH_UUID>'::uuid, 'contributor' from public.imperium_music_libraries where library_key = '<same-key>';
-- Use a distinct library_key and only disposable test UUIDs in a test project/library.

