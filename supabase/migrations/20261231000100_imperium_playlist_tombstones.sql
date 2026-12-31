-- Preserve explicit playlist deletions when an older IMPERIUM client writes a
-- full workspace snapshot without the current playlist tombstone metadata.
-- This migration does not backfill or rewrite existing rows at application time.
-- It does not change table grants, RLS policies, ownership, audio objects, or
-- any workspace field outside workspace.audio.playlists and the two command /
-- tombstone arrays documented below.
--
-- Intentional recovery: a current client may submit one backed-up playlist in
-- audio.playlists and include its stable ID in audio.restoredPlaylistIds for
-- that write. This trigger clears only that ID's tombstone, and only if the
-- corresponding playlist object is present in that same incoming array. The
-- transient restoredPlaylistIds field is removed before persistence. Other
-- deleted playlist IDs remain tombstoned.

create or replace function public.imperium_preserve_deleted_playlist_tombstones()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $$
declare
  old_audio jsonb;
  audio_value jsonb;
  prior_ids jsonb := '[]'::jsonb;
  incoming_ids jsonb := '[]'::jsonb;
  requested_restores jsonb := '[]'::jsonb;
  effective_playlists jsonb;
  restored_ids jsonb := '[]'::jsonb;
  all_ids jsonb := '[]'::jsonb;
  retained_playlists jsonb;
begin
  if tg_op = 'UPDATE' and jsonb_typeof(old.workspace) = 'object' then
    old_audio := old.workspace -> 'audio';
  end if;

  -- Do not let a malformed root value erase the previous valid workspace.
  if jsonb_typeof(new.workspace) is distinct from 'object' then
    if tg_op = 'UPDATE' and jsonb_typeof(old.workspace) = 'object' then
      new.workspace := old.workspace;
    end if;
    return new;
  end if;

  -- Older or malformed snapshots can omit audio or send a non-object. Keep
  -- the complete previous audio object in that case, including private audio
  -- metadata, unknown fields, playlist order, and deletion tombstones.
  if jsonb_typeof(new.workspace -> 'audio') = 'object' then
    audio_value := new.workspace -> 'audio';
  elsif tg_op = 'UPDATE' and jsonb_typeof(old_audio) = 'object' then
    audio_value := old_audio;
  else
    return new;
  end if;

  if jsonb_typeof(old_audio -> 'deletedPlaylistIds') = 'array' then
    prior_ids := old_audio -> 'deletedPlaylistIds';
  end if;
  if jsonb_typeof(audio_value -> 'deletedPlaylistIds') = 'array' then
    incoming_ids := audio_value -> 'deletedPlaylistIds';
  end if;
  if jsonb_typeof(audio_value -> 'restoredPlaylistIds') = 'array' then
    requested_restores := audio_value -> 'restoredPlaylistIds';
  end if;

  -- Prefer the incoming order. If an older client omitted prior playlists,
  -- append only those still-live entries in their previous order. A modern
  -- deletion is represented by a tombstone and is filtered from both sources.
  if jsonb_typeof(audio_value -> 'playlists') = 'array' then
    effective_playlists := audio_value -> 'playlists';
  elsif jsonb_typeof(old_audio -> 'playlists') = 'array' then
    effective_playlists := old_audio -> 'playlists';
    -- A restore command without an incoming playlist array is not a valid
    -- restoration and must not clear any tombstone.
    requested_restores := '[]'::jsonb;
  else
    effective_playlists := null;
    requested_restores := '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(distinct value order by value), '[]'::jsonb)
    into restored_ids
    from jsonb_array_elements(requested_restores) as requested(value)
   where jsonb_typeof(value) = 'string'
     and exists (
       select 1
         from jsonb_array_elements(coalesce(effective_playlists, '[]'::jsonb)) as active(playlist)
        where active.playlist -> 'id' = requested.value
     );

  select coalesce(jsonb_agg(to_jsonb(id) order by id), '[]'::jsonb)
    into all_ids
    from (
      select distinct value #>> '{}' as id
        from jsonb_array_elements(prior_ids || incoming_ids) as entries(value)
       where jsonb_typeof(value) = 'string'
         and not exists (
           select 1 from jsonb_array_elements(restored_ids) as restored(value)
            where restored.value = entries.value
         )
    ) as ids;

  if effective_playlists is not null then
    select coalesce(jsonb_agg(items.playlist order by items.source_order, items.item_order), '[]'::jsonb)
      into retained_playlists
      from (
        select incoming.playlist, 0 as source_order, incoming.ordinality as item_order
          from jsonb_array_elements(effective_playlists) with ordinality as incoming(playlist, ordinality)
         where not exists (
           select 1 from jsonb_array_elements(all_ids) as tombstones(value)
            where tombstones.value = incoming.playlist -> 'id'
         )
        union all
        select previous.playlist, 1 as source_order, previous.ordinality as item_order
          from jsonb_array_elements(case when jsonb_typeof(old_audio -> 'playlists') = 'array'
            then old_audio -> 'playlists' else '[]'::jsonb end) with ordinality as previous(playlist, ordinality)
         where jsonb_typeof(old_audio -> 'playlists') = 'array'
           and not exists (
             select 1 from jsonb_array_elements(all_ids) as tombstones(value)
              where tombstones.value = previous.playlist -> 'id'
           )
           and not exists (
             select 1 from jsonb_array_elements(effective_playlists) as incoming(playlist)
              where incoming.playlist -> 'id' = previous.playlist -> 'id'
           )
      ) as items;
    audio_value := jsonb_set(audio_value, '{playlists}', retained_playlists, true);
  end if;

  audio_value := jsonb_set(audio_value, '{deletedPlaylistIds}', all_ids, true) - 'restoredPlaylistIds';
  new.workspace := jsonb_set(new.workspace, '{audio}', audio_value, true);
  return new;
end;
$$;

revoke all on function public.imperium_preserve_deleted_playlist_tombstones() from public, anon, authenticated;

drop trigger if exists imperium_preserve_deleted_playlist_tombstones on public.imperium_workspaces;
create trigger imperium_preserve_deleted_playlist_tombstones
before insert or update of workspace on public.imperium_workspaces
for each row execute function public.imperium_preserve_deleted_playlist_tombstones();

-- Rollback, only if approved and necessary:
-- drop trigger if exists imperium_preserve_deleted_playlist_tombstones on public.imperium_workspaces;
-- drop function if exists public.imperium_preserve_deleted_playlist_tombstones();
