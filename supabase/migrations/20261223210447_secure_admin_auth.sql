begin;

create schema admin_private;
revoke all on schema admin_private from public, anon, authenticated;
grant usage on schema admin_private to anon, authenticated;

create table admin_private.site_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table admin_private.site_admins enable row level security;
revoke all on table admin_private.site_admins from public, anon, authenticated;

create function admin_private.has_admin_session()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from admin_private.site_admins as admins
    join auth.sessions as sessions on sessions.user_id = admins.user_id
    where admins.user_id = (select auth.uid())
      and sessions.id = (select (auth.jwt() ->> 'session_id')::uuid)
      and (sessions.not_after is null or sessions.not_after > now())
  );
$$;

create function admin_private.require_admin_session()
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if not admin_private.has_admin_session() then
    raise exception 'Acesso administrativo negado.' using errcode = '42501';
  end if;
end;
$$;

revoke all on function admin_private.has_admin_session() from public, anon, authenticated;
revoke all on function admin_private.require_admin_session() from public, anon, authenticated;
grant execute on function admin_private.has_admin_session() to anon, authenticated;
grant execute on function admin_private.require_admin_session() to authenticated;

-- Remove as assinaturas antigas no mesmo commit que instala as políticas novas.
drop function if exists public.admin_list_reviews(text);
drop function if exists public.admin_update_review_status(uuid, text, text);
drop function if exists public.admin_delete_review(uuid, text);
drop function if exists public.admin_list_gallery_entries(text);
drop function if exists public.admin_insert_gallery_entry(text, text, text, text);
drop function if exists public.admin_update_gallery_entry_description(uuid, text, text);
drop function if exists public.admin_publish_gallery_entries(text);
drop function if exists public.admin_publish_gallery_entries_by_ids(text, uuid[]);
drop function if exists public.admin_delete_gallery_entry(uuid, text);
drop function if exists public.admin_upsert_editable_media_asset(text, text, text);
drop function if exists public.admin_list_recent_visits(text);

-- Estas tabelas pertencem ao site. Substitui também eventuais políticas antigas
-- que concedam permissões mais amplas por meio de combinações permissivas.
do $$
declare
  old_policy record;
begin
  for old_policy in
    select tablename, policyname from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename in ('reviews', 'gallery_entries', 'editable_media_assets', 'site_visits', 'site_visit_events')
  loop
    execute format('drop policy %I on public.%I', old_policy.policyname, old_policy.tablename);
  end loop;
end;
$$;

alter table public.reviews enable row level security;
alter table public.gallery_entries enable row level security;
alter table public.editable_media_assets enable row level security;
alter table public.site_visits enable row level security;
alter table public.site_visit_events enable row level security;

revoke all on table public.reviews, public.gallery_entries, public.editable_media_assets,
  public.site_visits, public.site_visit_events from public, anon, authenticated;

do $$
declare
  app_table record;
begin
  for app_table in
    select table_name, string_agg(quote_ident(column_name), ', ' order by ordinal_position) as columns
    from information_schema.columns
    where table_schema = 'public'
      and table_name in ('reviews', 'gallery_entries', 'editable_media_assets', 'site_visits', 'site_visit_events')
    group by table_name
  loop
    execute format('revoke all privileges (%s) on table public.%I from public, anon, authenticated',
      app_table.columns, app_table.table_name);
  end loop;
end;
$$;

grant select (id, stars, comment, status, created_at) on public.reviews to anon, authenticated;
-- Mantém o payload público anterior, mas aceita apenas campos de localização vazios.
grant insert (stars, comment, status, country, country_code, region, region_code, city, neighborhood, precision)
  on public.reviews to anon, authenticated;
grant update (status, approved_at), delete on public.reviews to authenticated;
grant select on public.gallery_entries, public.editable_media_assets to anon, authenticated;
grant insert (category, name, image_path, status), update (description, status, published_at), delete
  on public.gallery_entries to authenticated;
grant insert (media_key, storage_path, updated_at), update (storage_path, updated_at)
  on public.editable_media_assets to authenticated;
grant select (id, total_visits) on public.site_visits to anon, authenticated;
grant select on public.site_visit_events to authenticated;

create policy reviews_read_public_or_admin on public.reviews for select to anon, authenticated
using (status = 'approved' or (select admin_private.has_admin_session()));
create policy reviews_create_pending on public.reviews for insert to anon, authenticated
with check (
  status in ('private', 'pending') and approved_at is null
  and country is null and country_code is null and region is null
  and region_code is null and city is null and neighborhood is null and precision = 'unknown'
);
create policy reviews_update_admin on public.reviews for update to authenticated
using ((select admin_private.has_admin_session())) with check ((select admin_private.has_admin_session()));
create policy reviews_delete_admin on public.reviews for delete to authenticated
using ((select admin_private.has_admin_session()));

create policy gallery_read_public_or_admin on public.gallery_entries for select to anon, authenticated
using (status = 'published' or (select admin_private.has_admin_session()));
create policy gallery_insert_admin on public.gallery_entries for insert to authenticated
with check ((select admin_private.has_admin_session()) and status = 'draft');
create policy gallery_update_admin on public.gallery_entries for update to authenticated
using ((select admin_private.has_admin_session())) with check ((select admin_private.has_admin_session()));
create policy gallery_delete_admin on public.gallery_entries for delete to authenticated
using ((select admin_private.has_admin_session()));

create policy editable_media_read_public on public.editable_media_assets for select to anon, authenticated
using (true);
create policy editable_media_insert_admin on public.editable_media_assets for insert to authenticated
with check ((select admin_private.has_admin_session()));
create policy editable_media_update_admin on public.editable_media_assets for update to authenticated
using ((select admin_private.has_admin_session())) with check ((select admin_private.has_admin_session()));

create policy visits_read_counter on public.site_visits for select to anon, authenticated using (id = 1);
create policy visit_events_read_admin on public.site_visit_events for select to authenticated
using ((select admin_private.has_admin_session()));

revoke all on function public.increment_site_visits(text, text, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.increment_site_visits(text, text, text, text, text, text, text, text)
  to anon, authenticated;

update storage.buckets set public = false where id = 'site-gallery';
drop policy if exists "public can read site-gallery bucket" on storage.objects;
drop policy if exists "anon can upload site-gallery files" on storage.objects;
drop policy if exists "anon can delete site-gallery files" on storage.objects;

create index if not exists editable_media_assets_storage_path_idx on public.editable_media_assets (storage_path);

-- As barreiras restritivas protegem este bucket até na presença de políticas
-- permissivas globais. Os demais buckets continuam sujeitos às próprias regras.
create policy site_gallery_read on storage.objects for select to anon, authenticated
using (bucket_id = 'site-gallery');
create policy site_gallery_read_boundary on storage.objects as restrictive for select to anon, authenticated
using (
  bucket_id is distinct from 'site-gallery'
  or (select admin_private.has_admin_session())
  or exists (
    select 1 from public.gallery_entries as entry
    where entry.image_path = storage.objects.name and entry.status = 'published'
  )
  or exists (select 1 from public.editable_media_assets as asset where asset.storage_path = storage.objects.name)
);

create policy site_gallery_write on storage.objects for all to authenticated
using (bucket_id = 'site-gallery' and (select admin_private.has_admin_session()))
with check (bucket_id = 'site-gallery' and (select admin_private.has_admin_session()));
create policy site_gallery_insert_boundary on storage.objects as restrictive for insert to anon, authenticated
with check (bucket_id is distinct from 'site-gallery' or (select admin_private.has_admin_session()));
create policy site_gallery_update_boundary on storage.objects as restrictive for update to anon, authenticated
using (bucket_id is distinct from 'site-gallery' or (select admin_private.has_admin_session()))
with check (bucket_id is distinct from 'site-gallery' or (select admin_private.has_admin_session()));
create policy site_gallery_delete_boundary on storage.objects as restrictive for delete to anon, authenticated
using (bucket_id is distinct from 'site-gallery' or (select admin_private.has_admin_session()));

create function public.is_site_admin() returns boolean
language sql stable security invoker set search_path = ''
as $$ select admin_private.has_admin_session(); $$;

-- Os campos históricos das avaliações não fazem parte da leitura pública.
create function admin_private.list_reviews() returns setof public.reviews
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform admin_private.require_admin_session();
  return query select * from public.reviews order by created_at desc;
end;
$$;

create function public.admin_list_reviews() returns setof public.reviews
language sql stable security invoker set search_path = ''
as $$ select * from admin_private.list_reviews(); $$;

create function public.admin_update_review_status(review_id uuid, next_status text) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  perform admin_private.require_admin_session();
  if next_status is null or next_status not in ('private', 'pending', 'approved', 'hidden') then
    raise exception 'Status inválido.';
  end if;

  update public.reviews
  set status = next_status, approved_at = case when next_status = 'approved' then now() end
  where id = review_id;
  if not found then raise exception 'Avaliação não encontrada.'; end if;
end;
$$;

create function public.admin_delete_review(review_id uuid) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  perform admin_private.require_admin_session();
  delete from public.reviews where id = review_id;
  if not found then raise exception 'Avaliação não encontrada.'; end if;
end;
$$;

create function public.admin_list_gallery_entries() returns setof public.gallery_entries
language plpgsql stable security invoker set search_path = ''
as $$
begin
  perform admin_private.require_admin_session();
  return query select * from public.gallery_entries order by created_at desc;
end;
$$;

create function public.admin_insert_gallery_entry(entry_category text, entry_name text, entry_image_path text)
returns public.gallery_entries
language plpgsql security invoker set search_path = ''
as $$
declare
  inserted_row public.gallery_entries;
begin
  perform admin_private.require_admin_session();
  if not exists (
    select 1 from storage.objects
    where bucket_id = 'site-gallery' and name = entry_image_path
      and split_part(name, '/', 1) = entry_category
  ) then raise exception 'Arquivo da galeria não encontrado.'; end if;

  insert into public.gallery_entries (category, name, image_path, status)
  values (entry_category, entry_name, entry_image_path, 'draft')
  returning * into inserted_row;
  return inserted_row;
end;
$$;

create function public.admin_update_gallery_entry_description(entry_id uuid, next_description text) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  perform admin_private.require_admin_session();
  update public.gallery_entries set description = coalesce(next_description, '') where id = entry_id;
  if not found then raise exception 'Foto não encontrada.'; end if;
end;
$$;

create function public.admin_publish_gallery_entries_by_ids(entry_ids uuid[]) returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  affected_rows integer;
begin
  perform admin_private.require_admin_session();
  update public.gallery_entries
  set status = 'published', published_at = coalesce(published_at, now())
  where id = any(entry_ids) and status = 'draft';
  get diagnostics affected_rows = row_count;
  return affected_rows;
end;
$$;

create function public.admin_delete_gallery_entry(entry_id uuid) returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  removed_path text;
begin
  perform admin_private.require_admin_session();
  delete from public.gallery_entries where id = entry_id returning image_path into removed_path;
  if not found then raise exception 'Foto não encontrada.'; end if;
  return removed_path;
end;
$$;

create function public.admin_upsert_editable_media_assets(assets jsonb) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  perform admin_private.require_admin_session();
  if exists (
    select 1 from jsonb_to_recordset(assets) as asset(media_key text, storage_path text)
    where not exists (
      select 1 from storage.objects
      where bucket_id = 'site-gallery' and name = asset.storage_path
        and split_part(name, '/', 1) = 'editable-media'
        and split_part(name, '/', 2) = asset.media_key
    )
  ) then raise exception 'Arquivo de mídia não encontrado.'; end if;

  insert into public.editable_media_assets (media_key, storage_path, updated_at)
  select asset.media_key, asset.storage_path, now()
  from jsonb_to_recordset(assets) as asset(media_key text, storage_path text)
  on conflict (media_key) do update set
    storage_path = excluded.storage_path,
    updated_at = excluded.updated_at;
end;
$$;

create function public.admin_list_recent_visits() returns setof public.site_visit_events
language plpgsql stable security invoker set search_path = ''
as $$
begin
  perform admin_private.require_admin_session();
  return query select * from public.site_visit_events order by created_at desc limit 20;
end;
$$;

revoke all on function admin_private.list_reviews(), public.is_site_admin(), public.admin_list_reviews(),
  public.admin_update_review_status(uuid, text), public.admin_delete_review(uuid),
  public.admin_list_gallery_entries(), public.admin_insert_gallery_entry(text, text, text),
  public.admin_update_gallery_entry_description(uuid, text), public.admin_publish_gallery_entries_by_ids(uuid[]),
  public.admin_delete_gallery_entry(uuid), public.admin_upsert_editable_media_assets(jsonb), public.admin_list_recent_visits()
  from public, anon, authenticated;
grant execute on function admin_private.list_reviews(), public.is_site_admin(), public.admin_list_reviews(),
  public.admin_update_review_status(uuid, text), public.admin_delete_review(uuid),
  public.admin_list_gallery_entries(), public.admin_insert_gallery_entry(text, text, text),
  public.admin_update_gallery_entry_description(uuid, text), public.admin_publish_gallery_entries_by_ids(uuid[]),
  public.admin_delete_gallery_entry(uuid), public.admin_upsert_editable_media_assets(jsonb), public.admin_list_recent_visits()
  to authenticated;

notify pgrst, 'reload schema';
commit;
