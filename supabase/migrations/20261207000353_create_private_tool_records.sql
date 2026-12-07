create table if not exists public.tool_records (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 kind text not null check (kind in ('product','preset','subscription')),
 payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 500000),
 updated_at timestamptz not null default now()
);
create index if not exists tool_records_owner_kind_idx on public.tool_records(user_id,kind,id);
alter table public.tool_records enable row level security;
revoke all on public.tool_records from anon;
grant select,insert,update,delete on public.tool_records to authenticated;
drop policy if exists tool_records_owner on public.tool_records;
create policy tool_records_owner on public.tool_records for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
