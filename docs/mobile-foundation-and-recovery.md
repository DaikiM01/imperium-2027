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

Personal restore is account-checked and requires an explicit replacement confirmation after showing the backup date, inventory and missing assets. The workspace write retains its current server revision check. Device-local audio is merged by stable ID so a data-only export cannot clear unrelated local files. Research and workspace rows are separate Supabase operations, however, so the current client restore is **not atomic across both tables and IndexedDB**. An interruption can leave a partial restore. Do not use this as a fully transactional restore procedure for valuable records; export the current account first and test with a disposable account. A transactional restore needs a reviewed database RPC/migration and is not applied here.

Shared restore is limited to the same authorized library ID. It validates each file hash and size before touching metadata, adds missing content-addressed objects without deletion, and stops on identity/hash conflicts. A failure can leave a verified, unreferenced object or a subset of metadata restored; existing cloud objects are never removed. Review the shared library after a restore.

## Independent Mac backup plan

No Mac job, credential, external service or schedule has been configured. The safe immediate procedure is to export both encrypted personal backups (one per account) and the separate encrypted shared-library backup, then copy them to an encrypted external APFS volume and a second independent location. Verify that each file can be unlocked before relying on it. This uses existing application access and has no service subscription cost; encrypted backup media or remote storage may have a cost.

For unattended backups, the recommended next design is a small signed local agent run by macOS `launchd`, with credentials kept in Keychain and no service-role key in the app or repository. It should fetch each account’s RLS-protected workspace/research and the authorized shared objects, create versioned encrypted snapshots, verify hashes, rotate daily/weekly/monthly retention and report failures. That agent is **not implemented or scheduled**: a safe unattended authentication and storage-download flow needs explicit owner review and a separate credential-handling design. A scheduled job can only run while the Mac is powered and awake; the operating system can defer a missed calendar event until wake, while a powered-off Mac cannot run it. Low storage must stop the job and preserve earlier backups.

## PWA foundation

The manifest and icon identify the same IMPERIUM website in browser and standalone display mode. Production builds enumerate the built Vite assets and public icons into the service worker’s versioned shell allowlist. Installation of a replacement cache must succeed before its worker can activate; an update waits until the user chooses it. The UI blocks the update action while an editor/dialog is open or the workspace save indicator is not confirmed. Only same-origin allowlisted static assets and the application shell are cached. Authenticated APIs, Supabase responses, signed media URLs, workspaces, research, private audio and shared audio are excluded.

This makes the application shell loadable where the browser has retained the cache. It does not make workspace editing or audio available offline. Browser storage estimates and persistence grants are advisory and do not guarantee retention.

## Install on iPhone

Open the production IMPERIUM site in Safari, use **Share → Add to Home Screen**, and launch its new icon. Sign in with the appropriate existing account. The website remains available in Safari; no App Store listing or Apple developer membership is required for this web-app install flow. iOS may still suspend playback and manage local storage according to its own policies.

## Phase III requirements

Before offline editing is enabled, implement account-scoped durable pending operations, stable operation IDs, conflict-aware server revisions, recovery after interrupted sync, logout/switch safeguards, and transactional or resumable restore. Do not treat this app-shell cache or existing IndexedDB audio cache as offline workspace support.
