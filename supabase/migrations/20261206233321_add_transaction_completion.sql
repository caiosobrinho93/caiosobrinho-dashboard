alter table public.transactions add column if not exists done boolean not null default true;
