-- IMPERIUM per-user workspace storage. Apply in the Supabase SQL Editor.
-- Every row is owned by one authenticated Supabase user; RLS is mandatory.
create table if not exists public.imperium_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  workspace jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.imperium_research (
  user_id uuid not null references auth.users(id) on delete cascade,
  record_id text not null,
  record jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, record_id)
);

alter table public.imperium_workspaces enable row level security;
alter table public.imperium_research enable row level security;

revoke all on public.imperium_workspaces from anon;
revoke all on public.imperium_research from anon;
grant select, insert, update, delete on public.imperium_workspaces to authenticated;
grant select, insert, update, delete on public.imperium_research to authenticated;

drop policy if exists "Users can read their own workspace" on public.imperium_workspaces;
create policy "Users can read their own workspace" on public.imperium_workspaces
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users can create their own workspace" on public.imperium_workspaces;
create policy "Users can create their own workspace" on public.imperium_workspaces
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users can update their own workspace" on public.imperium_workspaces;
create policy "Users can update their own workspace" on public.imperium_workspaces
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users can delete their own workspace" on public.imperium_workspaces;
create policy "Users can delete their own workspace" on public.imperium_workspaces
  for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users can read their own research" on public.imperium_research;
create policy "Users can read their own research" on public.imperium_research
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users can create their own research" on public.imperium_research;
create policy "Users can create their own research" on public.imperium_research
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users can update their own research" on public.imperium_research;
create policy "Users can update their own research" on public.imperium_research
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users can delete their own research" on public.imperium_research;
create policy "Users can delete their own research" on public.imperium_research
  for delete to authenticated using ((select auth.uid()) = user_id);
