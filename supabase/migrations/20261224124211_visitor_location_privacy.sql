begin;

-- Keep the count RPC compatible with already published builds.
create or replace function public.increment_site_visits(
  visitor_country text default null,
  visitor_country_code text default null,
  visitor_region text default null,
  visitor_region_code text default null,
  visitor_city text default null,
  visitor_neighborhood text default null,
  visitor_precision text default 'unknown',
  visitor_session_id text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_total bigint;
begin
  insert into public.site_visits (id, total_visits)
  values (1, 1)
  on conflict (id)
  do update set
    total_visits = public.site_visits.total_visits + 1,
    updated_at = timezone('utc'::text, now())
  returning total_visits into next_total;

  insert into public.site_visit_events (session_id)
  values (
    case when visitor_session_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      then lower(visitor_session_id)
    end
  );

  return next_total;
end;
$$;

create index site_visit_events_session_recent_idx
  on public.site_visit_events (session_id, created_at desc, id desc)
  where session_id is not null;

create index site_visit_events_recent_idx
  on public.site_visit_events (created_at desc, id desc);

-- A random tab session ID allows one update without granting table writes.
create function admin_private.set_site_visit_location(
  visit_session_id uuid,
  visit_country_code text,
  visit_region text,
  visit_region_code text,
  visit_city text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  country_value text := upper(btrim(visit_country_code));
  region_value text := btrim(visit_region);
  region_code_value text := upper(btrim(visit_region_code));
  city_value text := btrim(visit_city);
begin
  if country_value !~ '^[A-Z]{2}$' or country_value = 'XX' then
    country_value := null;
  end if;
  if region_value !~ '^[[:alpha:] .’''()-]{1,100}$' then
    region_value := null;
  end if;
  if region_code_value !~ '^[A-Z0-9]{1,3}$' then
    region_code_value := null;
  end if;
  if city_value !~ '^[[:alpha:] .’''()-]{1,100}$' then
    city_value := null;
  end if;

  if coalesce(country_value, region_value, region_code_value, city_value) is null then
    return false;
  end if;

  update public.site_visit_events as visit
  set
    country_code = country_value,
    region = region_value,
    region_code = region_code_value,
    city = city_value,
    precision = case
      when city_value is not null then 'city'
      when coalesce(region_value, region_code_value) is not null then 'state'
      else 'unknown'
    end
  where visit.id = (
    select recent.id
    from public.site_visit_events as recent
    where recent.session_id = visit_session_id::text
      and recent.created_at >= now() - interval '1 day'
    order by recent.created_at desc, recent.id desc
    limit 1
  )
    and coalesce(visit.country, visit.country_code, visit.region, visit.region_code, visit.city, visit.neighborhood) is null;

  return found;
end;
$$;

create function public.set_site_visit_location(
  visit_session_id uuid,
  visit_country_code text,
  visit_region text,
  visit_region_code text,
  visit_city text
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select admin_private.set_site_visit_location($1, $2, $3, $4, $5);
$$;

revoke all on function admin_private.set_site_visit_location(uuid, text, text, text, text),
  public.set_site_visit_location(uuid, text, text, text, text)
  from public, anon, authenticated;
grant execute on function admin_private.set_site_visit_location(uuid, text, text, text, text),
  public.set_site_visit_location(uuid, text, text, text, text)
  to anon, authenticated;

create or replace function public.admin_list_recent_visits() returns setof public.site_visit_events
language plpgsql stable security invoker set search_path = ''
as $$
begin
  perform admin_private.require_admin_session();
  return query
    select * from public.site_visit_events order by created_at desc, id desc limit 40;
end;
$$;

notify pgrst, 'reload schema';
commit;
