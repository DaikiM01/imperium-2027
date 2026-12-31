# IMPERIUM Mobile Foundation — Recovery and Storage Notes

## Current persistence map

| Data | Current store | Scope / recovery note |
| --- | --- | --- |
| Workspace JSON (including trades, goals, habits, preferences, images stored as data URLs, and personal playlists) | `imperium_workspaces` in Supabase | One row per authenticated user, protected by the existing RLS and timestamp compare-and-swap save. Unknown workspace fields remain in the JSON snapshot. |
| Academy and other research records | `imperium_research` in Supabase | One row per authenticated user and stable record ID, protected by existing RLS. |
| Private audio objects | Private Supabase Storage bucket | User-prefixed object paths and existing ownership policies. Personal backup downloads only references categorized as private and still validates the owner path. |
| Shared Music Cloud metadata and audio | Membership-controlled table and private shared bucket | Available only after the existing membership lookup. Personal exports preserve references; a separate shared export contains shared tracks and verified object bytes, not playlists or private voices. |
| Device-local audio originals/cache | User-namespaced IndexedDB `imperium-local-<user UUID>` | Not a cloud backup by itself. Personal export includes the current authenticated browser’s readable local audio. Originals are retained during restore. |
| Supabase session | Supabase-managed browser storage | Authentication material is not included in any backup. It is not cached by the service worker. |
| Other app shell files | Browser HTTP cache and versioned service-worker cache | Public production build assets only. No authenticated API response or signed media URL is in the shell allowlist. |

Image data URLs inside workspace or research JSON are included with the record export. The inventory counts embedded image data. A failed private audio download is listed by its recording title and produces an incomplete backup rather than blocking structured data export.

## Backup files

### Production error root cause

The old backup loop passed every cloud reference from the workspace into `downloadPrivateAudio()`. Shared Music Cloud references are library-prefixed paths, not user-prefixed private-audio paths. The private downloader rejected them by design with “That audio file does not belong to the signed-in account.” The personal backup path now filters shared references out before private downloads; it preserves those stable IDs and paths in the personal backup, while the separate member-checked shared export downloads and verifies shared objects through the shared bucket.

- **Encrypted personal backup**: workspace, research, available local and owner-private audio, embedded images and shared-track references. When shared references exist, the report says the separate shared library backup is also needed for full media recovery.
- **Emergency data-only backup**: workspace and research even when audio cannot be read. It states that audio bytes were excluded and lists the affected titles when known.
- **Encrypted Shared Music Cloud backup**: shared metadata plus one verified copy of each referenced private cloud object. Membership is checked before each export and restore. Personal playlists, preferences and voice banks are excluded.
- New exports use AES-GCM with a PBKDF2-SHA-256 derived key. Keep the password separately; it is not stored by IMPERIUM and cannot be recovered if lost. Existing version 1 personal JSON exports can still be previewed and restored when they contain the matching account UUID.

Personal restore is account-checked and requires an explicit replacement confirmation after showing the backup date, inventory and missing assets. The workspace write retains its server revision check. Before changing data, restore checks the signed-in UUID and the previewed workspace revision. It stages only missing research IDs before the workspace write; existing research is not modified at that stage. After the workspace write succeeds, research records are conditionally updated or removed using their observed content, and newly created concurrent records are preserved and reported. Local audio is merged by stable ID in one IndexedDB transaction, so a data-only export cannot clear unrelated local files.

The restore still spans Supabase workspace JSON, Supabase research rows and device-local IndexedDB, so it is **not one database transaction**. The client now reports the exact stage that stopped and keeps the selected backup available. Retrying that same backup is idempotent: matching workspace snapshots are recognized, research writes use stable IDs and compare-before-update checks, and stale research entries are removed only after the workspace is confirmed. A changed server revision or research record stops the restore instead of silently overwriting it. If a failure occurs, keep the selected backup, read the displayed stage/error, and retry the same backup only after resolving any conflict. Do not start a different restore until the first attempt is understood. A database RPC would be required for a truly atomic cloud workspace/research restore; no migration or RPC is included or applied.

Shared restore is limited to the same authorized library ID. It validates each file hash and size before touching metadata, adds missing content-addressed objects without deletion, and stops on identity/hash conflicts. A failure can leave a verified, unreferenced object or a subset of metadata restored; existing cloud objects are never removed. Review the shared library after a restore.

## Independent Mac backup plan

No Mac job, credential, external service or schedule has been configured. The available procedure is manual and uses the existing signed-in application:

1. Sign in to each account separately and create one **Encrypted personal backup** per account. Keep the account identity clear in your private file organization; never combine account exports.
2. Create a separate **Encrypted Shared Music Cloud backup** while signed in as an authorized library member. Personal exports contain shared-track references, not shared audio bytes.
3. Copy all three encrypted files to an encrypted external APFS volume and to a second independent protected location. Keep the originals until the second copies are checked. A practical retention policy is 7 daily, 4 weekly and 12 monthly dated sets; do not delete the last known-good set to make room for a new one.
4. For each copy, compare file size after copying and use **Choose encrypted backup → enter its password → Unlock backup preview**. This authenticates and inspects the complete encrypted contents without restoring them. For a shared export, review its track/object counts. Do not test recovery by restoring onto either real account.
5. Keep each backup password in a password manager separate from the backup files. Never store passwords, Supabase service-role keys or session tokens in the archive, Finder notes, repository or an unattended script. A lost password means that encrypted copy cannot be recovered.
6. The personal file contains workspace/research, embedded images and any private voice/audio bytes that could be read and verified at export time. Its inventory lists unavailable media. The separate shared file holds verified Shared Music Cloud audio objects and metadata. A data-only emergency export omits audio and is not a full media backup.
7. If backup creation, copy or verification fails, keep all previous versions, note the displayed stage and error, and retry while the Mac is awake and online. Do not mark the failed file as a valid copy. If the Mac sleeps, the browser can pause or suspend work; if it is offline, cloud audio retrieval may be unavailable; if it is turned off, no backup runs. Restart the manual export after the Mac is awake and connected.

This procedure has no new subscription cost; encrypted storage media or remote storage may cost money. It is not automatic and has no background job. For unattended backups, a signed local agent with credentials in macOS Keychain could be considered later, but that requires explicit owner review and a separate authentication design. It must not use a service-role key in the app or repository. No privileged credentials or production schedule are configured by this update.

## PWA foundation

The manifest and icon identify the same IMPERIUM website in browser and standalone display mode. Production builds enumerate the built Vite assets and public icons into the service worker’s versioned shell allowlist. Installation of a replacement cache must succeed before its worker can activate; an update waits until the user chooses it. The UI blocks the update action while an editor/dialog is open or the workspace save indicator is not confirmed. Only same-origin allowlisted static assets and the application shell are cached. Authenticated APIs, Supabase responses, signed media URLs, workspaces, research, private audio and shared audio are excluded.

This makes the application shell loadable where the browser has retained the cache. It does not make workspace editing or audio available offline. Browser storage estimates and persistence grants are advisory and do not guarantee retention.

## Install on iPhone

Open the production IMPERIUM site in Safari, use **Share → Add to Home Screen**, and launch its new icon. Sign in with the appropriate existing account. The website remains available in Safari; no App Store listing or Apple developer membership is required for this web-app install flow. iOS may still suspend playback and manage local storage according to its own policies.

## Phase III requirements

Before offline editing is enabled, implement account-scoped durable pending operations, stable operation IDs, conflict-aware server revisions, recovery after interrupted sync, logout/switch safeguards, and transactional or resumable restore. Do not treat this app-shell cache or existing IndexedDB audio cache as offline workspace support.
