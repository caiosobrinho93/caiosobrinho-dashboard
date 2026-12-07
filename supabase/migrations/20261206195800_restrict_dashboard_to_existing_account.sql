begin;

create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon;
revoke all on schema private from authenticated;

create table if not exists private.dashboard_account_allowlist (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table private.dashboard_account_allowlist enable row level security;
revoke all on private.dashboard_account_allowlist from public;
revoke all on private.dashboard_account_allowlist from anon;
revoke all on private.dashboard_account_allowlist from authenticated;

-- Preserve the one account that already exists in this Supabase project.
insert into private.dashboard_account_allowlist (user_id)
select id from auth.users
on conflict (user_id) do nothing;

create or replace function private.prevent_unauthorized_dashboard_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $func$
begin
  if not exists (
    select 1
    from private.dashboard_account_allowlist
    where user_id = new.id
  ) then
    raise exception 'Cadastro desabilitado. Este dashboard é privado.'
      using errcode = '42501';
  end if;

  return new;
end;
$func$;

revoke all on function private.prevent_unauthorized_dashboard_signup() from public;
revoke all on function private.prevent_unauthorized_dashboard_signup() from anon;
revoke all on function private.prevent_unauthorized_dashboard_signup() from authenticated;

drop trigger if exists private_dashboard_only_account on auth.users;
create trigger private_dashboard_only_account
  before insert on auth.users
  for each row execute function private.prevent_unauthorized_dashboard_signup();

commit;
