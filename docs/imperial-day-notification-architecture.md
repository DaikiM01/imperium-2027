# Imperial Day notification delivery proposal

Status: design only. No production migration, VAPID credential, subscription, or scheduled job has been created or activated.

## What is implemented in the app

- Reminder and report preferences are stored in the existing account workspace under `imperialDay`; AUREA continues using its existing `aurea.notification` settings.
- The service worker accepts a future Web Push payload only for an allowlisted category, uses generic wording unless a server payload explicitly says `personalized`, and only routes clicks to fixed in-app destinations.
- Browser permission and local notification testing are user initiated. A local notification test is not proof of Web Push delivery.
- No client code stores a VAPID private key, Supabase service-role key, device endpoint, or push auth key.
- Push delivery is not operational until a migration and server configuration are reviewed, tested, and deployed.
- Per-device category switches are stored in browser local storage under an authenticated-account-specific key. They express a device preference only; they do not create a push subscription and are not included in workspace backups.

## Proposed additive schema — review draft only

This draft adds two tables and does not alter workspace, research, audio, or shared-music data. It must be tested in an isolated Supabase project before approval. It deliberately stores no notification body, journal text, financial amount, trade result, personal code, or audio URL.

```sql
begin;

create table if not exists public.imperium_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null,
  endpoint_hash text not null,
  endpoint text not null,
  p256dh text not null,
  auth_secret text not null,
  device_label text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint imperium_push_endpoint_hash_length check (char_length(endpoint_hash) = 64),
  constraint imperium_push_device_label_length check (char_length(device_label) <= 80),
  constraint imperium_push_endpoint_length check (char_length(endpoint) between 1 and 2048),
  constraint imperium_push_keys_nonempty check (char_length(p256dh) > 0 and char_length(auth_secret) > 0),
  constraint imperium_push_owner_endpoint_unique unique (user_id, endpoint_hash)
);

create index if not exists imperium_push_subscriptions_active_user_idx
  on public.imperium_push_subscriptions (user_id, last_seen_at desc)
  where revoked_at is null;

alter table public.imperium_push_subscriptions enable row level security;
revoke all on public.imperium_push_subscriptions from public;
revoke all on public.imperium_push_subscriptions from anon;
revoke all on public.imperium_push_subscriptions from authenticated;
grant all on public.imperium_push_subscriptions to service_role;

create table if not exists public.imperium_notification_delivery_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null,
  category text not null,
  local_day date not null,
  schedule_key text not null,
  idempotency_key text not null unique,
  state text not null default 'claimed'
    check (state in ('claimed', 'sent', 'retry', 'expired', 'revoked', 'failed')),
  attempt_count integer not null default 0 check (attempt_count between 0 and 12),
  claimed_at timestamptz not null default now(),
  next_attempt_at timestamptz,
  delivered_at timestamptz,
  expires_at timestamptz not null,
  last_status_code integer,
  constraint imperium_notification_category_check check
    (category in ('aurea', 'discipline', 'forge', 'memento', 'nocturne', 'dispatch')),
  constraint imperium_notification_schedule_key_length check (char_length(schedule_key) between 1 and 160)
);

create index if not exists imperium_notification_claim_retry_idx
  on public.imperium_notification_delivery_claims (next_attempt_at)
  where state in ('claimed', 'retry');

alter table public.imperium_notification_delivery_claims enable row level security;
revoke all on public.imperium_notification_delivery_claims from anon;
revoke all on public.imperium_notification_delivery_claims from authenticated;
revoke all on public.imperium_notification_delivery_claims from public;
grant all on public.imperium_notification_delivery_claims to service_role;

commit;
```

RLS is enabled with no browser-role policies; `PUBLIC`, `anon`, and `authenticated` have no direct table privileges. Only the server-side `service_role` functions can access endpoint material. Registration and revocation must derive `user_id` only from the verified Supabase JWT, reject any conflicting client-supplied owner ID, and return sanitized device status. The endpoint hash is computed server-side. This avoids direct browser reads or writes of endpoint material.

The claim table intentionally has no client policies. A server function claims a delivery in a transaction with the unique idempotency key before sending. Duplicate scheduler invocations then see the existing claim and do not send twice. A stale claim can be retried only under bounded rules; expired reminders are marked `expired`, never sent as a backlog. HTTP 404/410 from a push endpoint marks that subscription revoked. Delivery attempts contain no content.

## Server functions and schedule

1. `register-push-device`: requires a current authenticated JWT, explicit browser opt-in, a valid PushSubscription, and an allowed device ID; validates origin, body size, and endpoint host; upserts the owner’s device row.
2. `revoke-push-device`: requires the same owner JWT; marks the current device revoked and unsubscribes locally. Call before logout/account switching when online. If offline, show that remote revocation is pending.
3. `send-imperium-notifications`: private Edge Function invoked by `pg_cron` + `pg_net` (or an approved equivalent). It reads current workspace preferences and confirmed completion state, computes local wall time with an IANA timezone, checks quiet hours, checks active workout/session state, creates an idempotent claim, and sends a short allowlisted payload.
4. `test-imperium-push`: authenticated, explicit user action; sends one generic test to the current account/device and returns a server-confirmed result. Do not count `showNotification()` local tests as push tests.
5. Click destinations are enums only. Service worker clicks navigate to the app origin and still pass through normal authentication. No notification can include a direct signed audio URL or skip login.

Use UTC scheduler ticks (for example every five minutes), then evaluate local category schedules for each enabled device. `DISCIPLINA` filters today's due habits against the latest server-confirmed completion, then combines remaining due habits into one concise daily message per account/device/window. If completion sync is uncertain, suppress or send a generic reminder instead of claiming a habit remains incomplete. Forge checks the scheduled day, rest-day setting, active workout, and confirmed completion. MEMENTO, AUREA, NOCTURNE (including a separately keyed wind-down), and DISPATCH use distinct category/day/schedule keys. A single tick must not create a distinct Vercel Schedule for every user. For a small two-account deployment, one shared Supabase cron job is simpler; the exact interval and quotas need a disposable-project measurement. Store the cron invocation secret with Supabase Vault/Edge Function secrets, not in the client or SQL history. Keep `SUPABASE_SERVICE_ROLE_KEY`, VAPID private key, and any cron bearer secret in server secret storage only. The VAPID public key may be sent to the browser at runtime, but is not a credential.

Before `DISCIPLINA` sends, evaluate the latest server-confirmed habit completion. Before Forge reminders, check the actual workout session and routine. Since workspace synchronization acceptance is still deferred, reminders must disclose that an offline completion may not yet be known by the server and must err on the side of suppressing uncertain reminders. Do not use an offline stale workspace snapshot as confirmation.

## Compatibility, rollout, and rollback

- The SQL is additive and does not alter current tables, RLS, workspace JSON, installed PWA records, pending operations, or older clients. Older clients ignore the new workspace field because it is additive JSON.
- Deploy order after approval: isolated database migration → server functions and secrets → direct two-account RLS tests → disposable browser subscription and push test → scheduler disabled while validating → new app build with explicit opt-in → enable one scheduler → confirm duplicate prevention, timezone behavior, and revocation → production rollout.
- Roll back delivery by disabling the cron schedule first, then disabling function routes/credentials. Preserve subscription rows and claims during investigation. Delete rows only after a backup/export and owner approval. Dropping the tables is not the first rollback step.
- A partially created registration must remain disabled until server confirmation. Revocation should be idempotent. If a provider send succeeds but the response is lost, a retry may still deliver twice at the transport layer; the claim limits duplicates, but Web Push itself is not an exactly-once transport.
- No production migration, secret, cron schedule, or notification delivery was created as part of this branch work.

## Costs to review before approval

No additional services have been activated, so this work has created no new recurring charge. One Supabase function invocation every five minutes is about 8,640 calls/month, below Supabase’s published 500,000 Free Edge Function invocation quota if the current project is on Free and has that quota available. Supabase currently lists $2 per million over-quota invocations on paid tiers. This estimate excludes current project usage, egress, compute, and project activity; no plan usage was inspected. Vercel Schedules currently allows 5,000 runs and 500 schedule creations/month on Hobby, so one five-minute schedule would exceed its run allowance. Current Vercel Pro pricing is $20/month; Supabase Pro is listed from $25/month. Schedule runs on Vercel Pro/Enterprise are listed from $5 per million and creations from $10 per million. These are current list prices/limits, not a recommendation or claim that an upgrade is needed. No paid service should be activated without approval.

Reference documentation: [Apple Web Push support for Home Screen web apps](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers), [Supabase scheduled Edge Functions](https://supabase.com/docs/guides/functions/schedule-functions), [Supabase Edge Function invocation quotas](https://supabase.com/docs/guides/platform/manage-your-usage/edge-function-invocations), [Supabase plan pricing](https://supabase.com/pricing), and [Vercel Schedules limits and pricing](https://vercel.com/changelog/vercel-schedules-is-now-in-public-beta).

## Remaining limitations

- Push permissions, subscriptions, server delivery, scheduling, renewal, cleanup, and delivery receipts are not operational in this implementation.
- Browser notification permission can be revoked outside the app. A device that is offline or suspended cannot reliably receive or execute app logic; remote revocation can only take effect when the device reconnects and the server subscription is disabled.
- iPhone Web Push requires the installed Home Screen web app on supported iOS; browser permission alone does not establish an installed PWA subscription.
- The current browser-local test notification only proves that the local browser displayed a notification. It does not test Web Push, server scheduling, or iPhone Lock Screen delivery.
