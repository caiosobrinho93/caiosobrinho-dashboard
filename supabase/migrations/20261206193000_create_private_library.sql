begin;

create table if not exists public.library_files (
  id uuid primary key,
  user_id uuid not null default auth.uid()
    references auth.users(id) on delete cascade,
  file_name text not null
    check (char_length(file_name) between 1 and 180),
  mime_type text not null default 'application/octet-stream'
    check (char_length(mime_type) between 1 and 180),
  file_size bigint not null
    check (file_size between 1 and 52428800),
  object_path text not null unique,
  category text not null
    check (category in (
      'Documento', 'Imagem', 'Código', 'Planilha',
      'Apresentação', 'Compactado', 'Áudio e vídeo', 'Outros'
    )),
  description text not null default ''
    check (char_length(description) <= 2000),
  tags text[] not null default '{}'::text[]
    check (cardinality(tags) <= 20),
  extracted_text text not null default ''
    check (char_length(extracted_text) <= 500000),
  favorite boolean not null default false,
  search_document tsvector not null default ''::tsvector,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint library_files_user_path_check
    check (object_path like user_id::text || '/%')
);

create index if not exists library_files_user_created_idx
  on public.library_files (user_id, created_at desc);
create index if not exists library_files_user_category_idx
  on public.library_files (user_id, category);
create index if not exists library_files_search_document_idx
  on public.library_files using gin (search_document);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists library_files_set_updated_at on public.library_files;
create trigger library_files_set_updated_at
  before update on public.library_files
  for each row execute function public.set_updated_at();

create or replace function public.refresh_library_search_document()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $func$
begin
  new.search_document :=
    setweight(to_tsvector('simple'::regconfig, coalesce(new.file_name, '')), 'A') ||
    setweight(to_tsvector('simple'::regconfig, coalesce(new.description, '')), 'B') ||
    setweight(to_tsvector('simple'::regconfig, coalesce(array_to_string(new.tags, ' '), '')), 'B') ||
    setweight(to_tsvector('simple'::regconfig, coalesce(new.extracted_text, '')), 'C');
  return new;
end;
$func$;

drop trigger if exists library_files_refresh_search_document on public.library_files;
create trigger library_files_refresh_search_document
  before insert or update on public.library_files
  for each row execute function public.refresh_library_search_document();

alter table public.library_files enable row level security;

drop policy if exists "library_files_own_rows" on public.library_files;
create policy "library_files_own_rows"
  on public.library_files
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.library_files from anon;
grant select, insert, update, delete on public.library_files to authenticated;

insert into storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
)
values (
  'private-library', 'private-library', false, 52428800, null
)
on conflict (id) do update set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = null;

drop policy if exists "private_library_select_own_folder" on storage.objects;
create policy "private_library_select_own_folder"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'private-library'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "private_library_insert_own_folder" on storage.objects;
create policy "private_library_insert_own_folder"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'private-library'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "private_library_update_own_folder" on storage.objects;
create policy "private_library_update_own_folder"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'private-library'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'private-library'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "private_library_delete_own_folder" on storage.objects;
create policy "private_library_delete_own_folder"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'private-library'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

comment on table public.library_files is
  'Metadados e texto indexável dos arquivos privados de cada usuário do dashboard.';
comment on column public.library_files.extracted_text is
  'Texto extraído no cliente para formatos de texto e código; arquivos binários usam busca por metadados até receberem um extrator específico.';
comment on column public.library_files.search_document is
  'Índice full-text ponderado por nome, descrição, tags e texto extraído.';

commit;
