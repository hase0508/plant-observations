-- CrackleHacks plant observation MVP. Run in the Supabase SQL editor or CLI.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null default 'Explorer' check (char_length(username) between 2 and 40),
  created_at timestamptz not null default now()
);
create function public.create_profile() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, username) values (new.id, 'Explorer ' || left(new.id::text, 4)) on conflict do nothing;
  return new;
end;
$$;
create trigger new_auth_user after insert on auth.users for each row execute function public.create_profile();
insert into public.profiles(id, username) select id, 'Explorer ' || left(id::text, 4) from auth.users on conflict do nothing;

create table public.species (
  id uuid primary key default gen_random_uuid(),
  scientific_name text not null check (char_length(scientific_name) between 3 and 120),
  normalized_name text generated always as (lower(regexp_replace(trim(scientific_name), '\s+', ' ', 'g'))) stored unique,
  common_name text not null check (char_length(common_name) between 1 and 120),
  taxonomy_key text unique,
  description text not null default '',
  source_url text,
  source_license text,
  information_status text not null default 'pending' check (information_status in ('pending','ready','unavailable','failed')),
  enrichment_claim uuid,
  enrichment_started_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.observations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  species_id uuid references public.species(id) on delete restrict,
  image_path text not null unique,
  public_latitude double precision check (public_latitude between -89.95 and 89.95),
  public_longitude double precision check (public_longitude between -179.95 and 179.95),
  observed_day date not null,
  created_at timestamptz not null default now(),
  occurrence_status text not null default 'unknown' check (occurrence_status in ('wild','cultivated','unknown')),
  identification_status text not null default 'unverified' check (identification_status in ('unverified','verified')),
  identification_confidence double precision check (identification_confidence between 0 and 1),
  like_count integer not null default 0 check (like_count >= 0),
  idempotency_key uuid not null,
  unique(user_id, idempotency_key),
  check ((public_latitude is null) = (public_longitude is null))
);
create index observation_location_idx on public.observations(public_latitude, public_longitude) where public_latitude is not null;
create index observation_species_date_idx on public.observations(species_id, observed_day);
create index observation_user_created_idx on public.observations(user_id, created_at desc);
create index observation_created_idx on public.observations(created_at desc);

create table public.likes (
  user_id uuid references public.profiles(id) on delete cascade,
  observation_id uuid references public.observations(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id, observation_id)
);
create table public.favorites (
  user_id uuid references public.profiles(id) on delete cascade,
  observation_id uuid references public.observations(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id, observation_id)
);
create table public.correction_requests (
  id uuid primary key default gen_random_uuid(),
  observation_id uuid not null references public.observations(id) on delete cascade,
  requested_by uuid not null references public.profiles(id) on delete cascade,
  proposal text not null check (char_length(trim(proposal)) between 1 and 500),
  reason text not null check (char_length(trim(reason)) between 1 and 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);
create index correction_observation_idx on public.correction_requests(observation_id);
create table public.identification_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  image_hash text not null,
  candidates jsonb not null,
  created_at timestamptz not null default now()
);
create index identification_user_created_idx on public.identification_sessions(user_id, created_at);
create table public.rate_limits (
  scope text not null,
  bucket_day date not null,
  hits integer not null default 0,
  primary key(scope, bucket_day)
);
create table public.pending_photo_deletions (
  observation_id uuid primary key,
  user_id uuid not null,
  image_path text not null,
  created_at timestamptz not null default now()
);

-- No client can change derived counters, species master records or observation ownership.
create function public.update_like_count() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.observations set like_count = like_count + 1 where id = new.observation_id;
    return new;
  end if;
  update public.observations set like_count = greatest(like_count - 1, 0) where id = old.observation_id;
  return old;
end;
$$;
create trigger likes_count after insert or delete on public.likes for each row execute function public.update_like_count();

alter table public.profiles enable row level security;
alter table public.species enable row level security;
alter table public.observations enable row level security;
alter table public.likes enable row level security;
alter table public.favorites enable row level security;
alter table public.correction_requests enable row level security;
alter table public.identification_sessions enable row level security;
alter table public.rate_limits enable row level security;
alter table public.pending_photo_deletions enable row level security;

create policy "Public profiles" on public.profiles for select to anon, authenticated using (true);
create policy "Edit own profile" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
create policy "Public species" on public.species for select to anon, authenticated using (true);
create policy "Public observations" on public.observations for select to anon, authenticated using (true);

create policy "Read own likes" on public.likes for select to authenticated using (auth.uid() = user_id);
create policy "Insert own likes" on public.likes for insert to authenticated with check (auth.uid() = user_id);
create policy "Delete own likes" on public.likes for delete to authenticated using (auth.uid() = user_id);
create policy "Read own favorites" on public.favorites for select to authenticated using (auth.uid() = user_id);
create policy "Insert own favorites" on public.favorites for insert to authenticated with check (auth.uid() = user_id);
create policy "Delete own favorites" on public.favorites for delete to authenticated using (auth.uid() = user_id);
create policy "Read own suggestions" on public.correction_requests for select to authenticated using (auth.uid() = requested_by);
create policy "Create own suggestions" on public.correction_requests for insert to authenticated with check (auth.uid() = requested_by and status = 'pending');

-- Explicit column grants prevent clients from modifying server-controlled fields.
revoke all on public.profiles, public.species, public.observations, public.likes, public.favorites, public.correction_requests,
 public.identification_sessions, public.rate_limits, public.pending_photo_deletions from anon, authenticated;
grant select(id, username, created_at) on public.profiles to anon, authenticated;
grant update(username) on public.profiles to authenticated;
grant select(id, scientific_name, normalized_name, common_name, taxonomy_key, description, source_url, source_license, information_status, created_at, updated_at) on public.species to anon, authenticated;
grant select(id, user_id, species_id, image_path, public_latitude, public_longitude, observed_day, created_at, occurrence_status, identification_status, identification_confidence, like_count) on public.observations to anon, authenticated;
grant select, delete on public.likes, public.favorites to authenticated;
grant insert(user_id, observation_id) on public.likes, public.favorites to authenticated;
grant select on public.correction_requests to authenticated;
grant insert(observation_id, requested_by, proposal, reason) on public.correction_requests to authenticated;
grant all on public.profiles, public.species, public.observations, public.likes, public.favorites, public.correction_requests,
 public.identification_sessions, public.rate_limits, public.pending_photo_deletions to service_role;

-- Photos are deliberately public after explicit publication. No client write policy.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('plant-photos', 'plant-photos', true, 3145728, array['image/jpeg'])
on conflict (id) do nothing;

create view public.observation_feed with (security_invoker = true) as
  select o.id, o.user_id, o.species_id, o.image_path, o.public_latitude, o.public_longitude,
    o.observed_day, o.created_at, o.occurrence_status, o.identification_status, o.identification_confidence,
    o.like_count, p.username, s.common_name, s.scientific_name, s.description, s.source_url, s.source_license
  from public.observations o
  join public.profiles p on p.id = o.user_id
  left join public.species s on s.id = o.species_id;
grant select on public.observation_feed to anon, authenticated;

-- Server-side species claim: locks only during a short transaction, not during HTTP.
-- A second post reuses the species row even if its first enrichment is still pending.
create function public.claim_species(p_scientific_name text, p_common_name text, p_taxonomy_key text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  found_row public.species;
  normalized text := lower(regexp_replace(trim(p_scientific_name), '\s+', ' ', 'g'));
  token uuid := gen_random_uuid();
  claimed boolean := false;
begin
  lock table public.species in share row exclusive mode;
  select * into found_row from public.species where taxonomy_key = p_taxonomy_key or normalized_name = normalized
    order by (taxonomy_key = p_taxonomy_key) desc nulls last limit 1;
  if found_row.id is null then
    insert into public.species(scientific_name, common_name, taxonomy_key, enrichment_claim, enrichment_started_at)
      values (trim(p_scientific_name), coalesce(nullif(trim(p_common_name), ''), trim(p_scientific_name)), p_taxonomy_key, token, now())
      returning * into found_row;
    claimed := true;
  else
    if p_taxonomy_key is not null and found_row.taxonomy_key is not null and found_row.taxonomy_key <> p_taxonomy_key then
      raise exception 'Conflicting taxonomy identifiers' using errcode = '23505';
    end if;
    if p_taxonomy_key is not null and found_row.taxonomy_key is null then
      update public.species set taxonomy_key = p_taxonomy_key where id = found_row.id returning * into found_row;
    end if;
    if (found_row.information_status = 'pending' and found_row.enrichment_started_at < now() - interval '5 minutes')
      or (found_row.information_status = 'failed' and found_row.updated_at < now() - interval '1 hour') then
      update public.species set information_status = 'pending', enrichment_claim = token, enrichment_started_at = now()
        where id = found_row.id returning * into found_row;
      claimed := true;
    end if;
  end if;
  return jsonb_build_object('id', found_row.id, 'claimed', claimed, 'token', case when claimed then token else null end, 'scientificName', found_row.scientific_name);
end;
$$;

create function public.complete_species_enrichment(p_id uuid, p_token uuid, p_status text, p_description text, p_source_url text, p_license text)
returns void language sql set search_path = '' as $$
  update public.species set information_status = p_status, description = coalesce(p_description, ''), source_url = p_source_url,
    source_license = p_license, enrichment_claim = null, updated_at = now()
  where id = p_id and enrichment_claim = p_token and p_status in ('ready','unavailable','failed');
$$;

-- Atomic quota in UTC; requests are counted before making an external API call.
create function public.consume_quota(p_scope text, p_limit integer) returns boolean
language plpgsql set search_path = '' as $$
declare result integer;
begin
  insert into public.rate_limits(scope, bucket_day, hits) values(p_scope, (now() at time zone 'utc')::date, 1)
  on conflict(scope, bucket_day) do update set hits = public.rate_limits.hits + 1 where public.rate_limits.hits < p_limit
  returning hits into result;
  return result is not null and result <= p_limit;
end;
$$;

-- Returns the path of the user's removed record, including a previous removal
-- whose Storage cleanup failed, so a retry is safe.
create function public.remove_observation(p_id uuid, p_user uuid) returns text
language plpgsql set search_path = '' as $$
declare photo_path text;
begin
  select image_path into photo_path from public.observations where id = p_id and user_id = p_user for update;
  if photo_path is null then
    select image_path into photo_path from public.pending_photo_deletions where observation_id = p_id and user_id = p_user;
    return photo_path;
  end if;
  insert into public.pending_photo_deletions(observation_id, user_id, image_path) values(p_id, p_user, photo_path) on conflict do nothing;
  delete from public.observations where id = p_id and user_id = p_user;
  return photo_path;
end;
$$;

revoke execute on function public.claim_species(text,text,text), public.complete_species_enrichment(uuid,uuid,text,text,text,text),
  public.consume_quota(text,integer), public.remove_observation(uuid,uuid), public.create_profile(), public.update_like_count() from public, anon, authenticated;
grant execute on function public.claim_species(text,text,text), public.complete_species_enrichment(uuid,uuid,text,text,text,text),
  public.consume_quota(text,integer), public.remove_observation(uuid,uuid) to service_role;

-- A viewport query returns real group counts, never merges different species,
-- and keeps unidentified observations individual. Max. 20 detail IDs per group.
create function public.map_observations(
  south double precision, north double precision, west double precision, east double precision,
  map_zoom integer, filter_species uuid, date_from date, date_until date
) returns jsonb language sql stable set search_path = '' as $$
with bounds as (
  select least(90,greatest(-90,south)) as s, least(90,greatest(-90,north)) as n,
    west - floor((west + 180)/360)*360 as w, east - floor((east + 180)/360)*360 as e,
    east-west >= 360 as global_view,
    256 * power(2, greatest(2, least(18, map_zoom))) / 64 as scale
), filtered as (
  select o.id, o.species_id, o.public_latitude lat, o.public_longitude lng, o.created_at, s.common_name,
    floor((o.public_longitude+180)/360*b.scale) xcell,
    floor((0.5-ln(tan(radians(greatest(-85.05112878,least(85.05112878,o.public_latitude)))) + 1/cos(radians(greatest(-85.05112878,least(85.05112878,o.public_latitude)))))/(2*pi()))*b.scale) ycell
  from public.observations o cross join bounds b left join public.species s on s.id=o.species_id
  where o.public_latitude between b.s and b.n
    and (b.global_view or (b.w<=b.e and o.public_longitude between b.w and b.e) or (b.w>b.e and (o.public_longitude>=b.w or o.public_longitude<=b.e)))
    and (filter_species is null or o.species_id=filter_species)
    and (date_from is null or o.observed_day>=date_from)
    and (date_until is null or o.observed_day<date_until)
), groups as (
  select species_id, max(common_name) common_name, avg(lat) lat, avg(lng) lng, count(*) count,
    (array_agg(id order by created_at desc))[1:20] ids
  from filtered group by species_id, xcell, ycell, case when species_id is null then id else null end
), top_groups as (
  select * from groups order by count desc limit 1000
)
select jsonb_build_object(
  'groups', coalesce((select jsonb_agg(to_jsonb(t)) from top_groups t), '[]'::jsonb),
  'observations', (select count(*) from filtered),
  'species', (select count(distinct species_id) from filtered),
  'limited', (select count(*) > 1000 from groups)
);
$$;

create function public.profile_stats(profile_id uuid) returns jsonb language sql stable set search_path = '' as $$
with stats as (
  select count(*) observations, count(distinct species_id) species, coalesce(sum(like_count),0) likes
    from public.observations where user_id=profile_id
)
select jsonb_build_object('id', p.id, 'username', p.username, 'observations', s.observations, 'species',s.species, 'likes',s.likes,
  'xp', s.observations*10+s.species*20, 'level', (s.observations*10+s.species*20)/100+1)
from public.profiles p cross join stats s where p.id=profile_id;
$$;
revoke execute on function public.map_observations(double precision,double precision,double precision,double precision,integer,uuid,date,date), public.profile_stats(uuid) from public;
grant execute on function public.map_observations(double precision,double precision,double precision,double precision,integer,uuid,date,date), public.profile_stats(uuid) to anon, authenticated;
