alter table public.observations add column map_position smallint not null default 50
  check (map_position between 0 and 100);
grant select(map_position) on public.observations to anon, authenticated;

create or replace view public.observation_feed with (security_invoker = true) as
  select o.id, o.user_id, o.species_id, o.image_path, o.public_latitude, o.public_longitude,
    o.observed_day, o.created_at, o.occurrence_status, o.identification_status, o.identification_confidence,
    o.like_count, p.username, s.common_name, s.scientific_name, s.description, s.source_url, s.source_license,
    o.map_position
  from public.observations o
  join public.profiles p on p.id = o.user_id
  left join public.species s on s.id = o.species_id;
