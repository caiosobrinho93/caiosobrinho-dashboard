begin;

-- Keep trigger helpers on a fixed path and remove public RPC execution.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $func$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$func$;

-- These functions are called by trusted database triggers/event triggers,
-- not by application clients through the Data API.
revoke all on function public.handle_new_dashboard_user() from public;
revoke all on function public.handle_new_dashboard_user() from anon;
revoke all on function public.handle_new_dashboard_user() from authenticated;

revoke all on function public.rls_auto_enable() from public;
revoke all on function public.rls_auto_enable() from anon;
revoke all on function public.rls_auto_enable() from authenticated;

-- Evaluate auth.uid() once per statement rather than once per row.
drop policy if exists "settings_own_rows" on public.dashboard_settings;
create policy "settings_own_rows"
  on public.dashboard_settings
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "tasks_own_rows" on public.tasks;
create policy "tasks_own_rows"
  on public.tasks
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "shopping_own_rows" on public.shopping_items;
create policy "shopping_own_rows"
  on public.shopping_items
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "transactions_own_rows" on public.transactions;
create policy "transactions_own_rows"
  on public.transactions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "media_own_rows" on public.media_links;
create policy "media_own_rows"
  on public.media_links
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "goals_own_rows" on public.goals;
create policy "goals_own_rows"
  on public.goals
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "notes_own_rows" on public.notes;
create policy "notes_own_rows"
  on public.notes
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

commit;
