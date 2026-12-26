# IMPERIUM

Run the local workspace with `npm install` followed by `npm run dev`. Open the URL printed by Vite. Use `npm test` for the automated checks and `npm run build` for a production build.

## Atmosphere

Open **Atmosphere → Music bank** to browse the supplied catalog labels. Use **Manage track → Attach licensed audio** to make an entry playable, or upload a new file. Catalog entries and external links never play automatically. Assign tracks to sections or create playlists under **Playlists**. **Automation** contains section switching, crossfade, volume, shuffle, repeat and sound-effect settings.

Playback starts only after a user action. If the browser blocks playback, press Play again in the player. Some mobile browsers limit software volume and crossfading, so device volume controls may also be necessary.

**The Steward** offers masculine and feminine profile slots with device-dependent speech previews. Select a device voice for each slot, enable voice, and use Replay. Original recordings can be added to the empty profile registries in `src/stewardVoice.js`. No recordings or music are bundled.

Workspace settings include reduced visual effects and the optional cinematic entrance. The system reduced-motion preference is also respected.

## Storage and transfer

Workspace data, audio files and preferences are stored in the current browser's local database. Use **Workspace settings → Workspace backup and restore** to transfer them to another device. Restoring replaces that device's workspace. Backups include private entries and audio files, so keep them somewhere appropriate.

There is no automatic cloud sync or account service in this project.

## Supabase authentication and private accounts

This version adds a Supabase Auth gate and per-user cloud storage. Before running it:

1. Run `npm install` (this installs `@supabase/supabase-js` and refreshes the lockfile if needed).
2. Confirm `.env.local` contains `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Never put a service-role key in a Vite environment variable.
3. In the Supabase dashboard for this project, open **SQL Editor**, create a new query, paste the contents of `supabase/migrations/20261226000100_imperium_user_isolation.sql`, and run it.
4. Start the app with `npm run dev`.
5. Create a separate login for each person. Do not share credentials.
6. Test with two accounts before adding confidential information.

The workspace and Infinite Sequence research records are stored in Supabase tables protected by user-owned RLS policies. Uploaded audio files remain in browser IndexedDB, but the database is namespaced by authenticated user on each device. Existing legacy data in the old shared browser database is deliberately not imported automatically because its owner cannot be determined safely; it remains untouched in the old `imperium-local` database. Export/restore that data only after deciding which account owns it.

**Security status:** the code and SQL migration are prepared, but account isolation is not active until the migration has been applied in Supabase and two-account tests have passed. Keep confidential data out until then.
