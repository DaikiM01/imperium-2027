-- MANUAL MEMBERSHIP TEMPLATE — do not run until reviewed.
-- Replace all values in angle brackets. The library_key is a public identifier;
-- only rows in imperium_music_library_members grant access.
-- Never place passwords, tokens, or a service-role key in this file.

-- Production shared library: use only the Monarch and Phoenix auth.users UUIDs.
begin;
insert into public.imperium_music_libraries (library_key, display_name)
values ('<PRODUCTION_LIBRARY_KEY_40_OR_MORE_RANDOM_CHARACTERS>', 'Monarch & Phoenix Music')
on conflict (library_key) do nothing;

with target as (
  select id from public.imperium_music_libraries
  where library_key = '<PRODUCTION_LIBRARY_KEY_40_OR_MORE_RANDOM_CHARACTERS>'
), requested(user_id, member_role) as (
  values
    ('<MONARCH_AUTH_USER_UUID>'::uuid, 'owner'),
    ('<PHOENIX_AUTH_USER_UUID>'::uuid, 'contributor')
)
insert into public.imperium_music_library_members (library_id, user_id, member_role)
select target.id, requested.user_id, requested.member_role
from target cross join requested
on conflict (library_id, user_id) do nothing;

-- Verify exactly the two intended UUIDs before enabling the client flag.
select l.library_key, m.user_id, m.member_role
from public.imperium_music_libraries l
join public.imperium_music_library_members m on m.library_id = l.id
where l.library_key = '<PRODUCTION_LIBRARY_KEY_40_OR_MORE_RANDOM_CHARACTERS>'
order by m.user_id;
commit;

-- Test setup is separate. Run only in the disposable test project or use two
-- isolated test-library keys in the same project. Never put a production key
-- here. A and B are disposable test accounts; B must not join the second library.
begin;
insert into public.imperium_music_libraries (library_key, display_name)
values
  ('<TEST_SHARED_LIBRARY_KEY_40_OR_MORE_RANDOM_CHARACTERS>', 'Disposable Shared Music Test'),
  ('<TEST_NONMEMBER_LIBRARY_KEY_40_OR_MORE_RANDOM_CHARACTERS>', 'Disposable Nonmember Test')
on conflict (library_key) do nothing;

with requested(library_key, user_id, member_role) as (
  values
    ('<TEST_SHARED_LIBRARY_KEY_40_OR_MORE_RANDOM_CHARACTERS>', '<DISPOSABLE_USER_A_UUID>'::uuid, 'owner'),
    ('<TEST_SHARED_LIBRARY_KEY_40_OR_MORE_RANDOM_CHARACTERS>', '<DISPOSABLE_USER_B_UUID>'::uuid, 'contributor'),
    ('<TEST_NONMEMBER_LIBRARY_KEY_40_OR_MORE_RANDOM_CHARACTERS>', '<DISPOSABLE_USER_A_UUID>'::uuid, 'owner')
)
insert into public.imperium_music_library_members (library_id, user_id, member_role)
select l.id, r.user_id, r.member_role
from requested r join public.imperium_music_libraries l on l.library_key = r.library_key
on conflict (library_id, user_id) do nothing;

select l.library_key, m.user_id, m.member_role
from public.imperium_music_libraries l
join public.imperium_music_library_members m on m.library_id = l.id
where l.library_key in (
  '<TEST_SHARED_LIBRARY_KEY_40_OR_MORE_RANDOM_CHARACTERS>',
  '<TEST_NONMEMBER_LIBRARY_KEY_40_OR_MORE_RANDOM_CHARACTERS>'
)
order by l.library_key, m.user_id;
commit;

