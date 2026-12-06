begin;

-- The allowlist belongs to a private schema and must remain inaccessible
-- to all API client roles, even if schema exposure is changed later.
drop policy if exists "dashboard_allowlist_deny_api" on private.dashboard_account_allowlist;
create policy "dashboard_allowlist_deny_api"
  on private.dashboard_account_allowlist
  for all
  to anon, authenticated
  using (false)
  with check (false);

-- Realtime is opt-in per table. Add the user's dashboard tables only once.
do $migration$
declare
  table_name text;
begin
  if exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) then
    foreach table_name in array array[
      'dashboard_settings',
      'tasks',
      'shopping_items',
      'transactions',
      'media_links',
      'goals',
      'notes',
      'library_files'
    ]
    loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = table_name
      ) then
        execute format('alter publication supabase_realtime add table public.%I', table_name);
      end if;
    end loop;
  end if;
end;
$migration$;

commit;
