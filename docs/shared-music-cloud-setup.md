# Shared Music Cloud setup

The migration is intentionally not applied by this change. It adds a separate private shared-music data plane and leaves existing workspaces, private voice recordings, and the imperium-private-audio bucket untouched.

## Required approval and production setup

1. Review supabase/migrations/20261228000100_imperium_shared_music_library.sql.
2. In Supabase SQL Editor, apply that migration only after approval. It creates three RLS-protected tables and a new private 50 MiB audio bucket. No library or membership records are inserted by the migration.
3. Obtain the two intended account UUIDs from Supabase Authentication → Users. Do not use email/password values in the SQL.
4. In a separate reviewed SQL Editor statement, create a long random library key (it is an identifier, not an authorization secret) and add exactly the Monarch and Phoenix UUIDs to imperium_music_library_members. Use supabase/manual/shared_music_membership_template.sql as a placeholder template; replace every placeholder, verify that the SELECT result lists exactly those two UUIDs, and do not add test users to this real library.
5. Configure Vercel and the local preview with VITE_IMPERIUM_SHARED_MUSIC_ENABLED=true and VITE_IMPERIUM_SHARED_MUSIC_LIBRARY_KEY=<same-library-key>. The key is not a credential; RLS membership is the security boundary. Keep these values unset until both account and storage tests pass.
6. For tests, provision a separate test library with both disposable test users as members and a second test library with only test user A as member. Put only those two library keys in ignored .env.test.local as IMPERIUM_SHARED_MUSIC_TEST_LIBRARY_KEY and IMPERIUM_SHARED_MUSIC_TEST_NONMEMBER_LIBRARY_KEY. This lets B be tested as an authenticated nonmember without needing a third account. Never add the production library key to test setup.
7. Run npm test. The live shared-library test is intentionally reported as skipped until all test-only migration/library credentials above are present; existing live private workspace and audio isolation tests remain unchanged and run when their existing credentials are configured. That live test retains one stable synthetic track and audio object in each disposable test library because authenticated clients intentionally cannot permanently delete shared objects.

## Data consolidation behavior

The app's Music Bank has an explicit Share existing playable music action. It reads only files in the currently signed-in account's namespaced local cache or that account's existing private audio path, hashes the actual bytes, then uploads/verifies in the shared library. It never deletes the original or private cloud object. Repeating the action reuses a row with the same SHA-256. Existing track IDs and playlist references remain unchanged in each workspace. Music preferences stay per-account. Steward and Oracle data are not considered by this path.

New Music Bank audio uploads go directly to the shared library only when the shared feature is enabled and membership is confirmed. If sharing fails, the local file remains and the track offers retry. Existing music not yet shared remains in the current personal/private path.

## Limits before approval

No production migration, membership, or real-account audio consolidation has occurred. Until a separate test library is provisioned and the live direct-member/nonmember checks pass, shared access remains disabled by default. No shared Storage cleanup is implemented; archive hides a row for both members and retains every object.

