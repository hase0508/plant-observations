create table public.feedback (
  id uuid primary key,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('bug','suggestion','opinion')),
  title text not null check (char_length(trim(title)) between 1 and 100),
  body text not null check (char_length(trim(body)) between 1 and 3000),
  created_at timestamptz not null default now()
);
create index feedback_recent on public.feedback(created_at desc, id desc);
alter table public.feedback enable row level security;
revoke all on public.feedback from public, anon, authenticated;
grant insert(id,sender_id,category,title,body) on public.feedback to authenticated;
grant all on public.feedback to service_role;
create policy "Submit own feedback" on public.feedback for insert to authenticated
  with check (sender_id = auth.uid());

alter table public.correction_requests add column proposed_name text
  check (char_length(trim(proposed_name)) between 3 and 120 and position(' ' in trim(proposed_name)) > 0);
grant insert(proposed_name) on public.correction_requests to authenticated;
create index corrections_pending on public.correction_requests(created_at desc, id desc) where status = 'pending';

-- Review only a pending request against the species the moderator actually saw.
create function public.review_correction(p_id uuid, p_expected uuid, p_name text, p_common text,
  p_taxonomy text, p_score double precision)
returns void language plpgsql set search_path = '' as $$
declare
  request public.correction_requests;
  current_species uuid;
  target uuid;
begin
  select * into request from public.correction_requests where id = p_id and status = 'pending' for update;
  if not found then raise exception 'Already reviewed'; end if;
  if p_name is null then
    update public.correction_requests set status = 'rejected' where id = p_id;
    return;
  end if;
  select species_id into current_species from public.observations where id = request.observation_id for update;
  if not found or current_species is distinct from p_expected then raise exception 'Observation changed'; end if;
  if p_score is not null and (p_score < 0.8 or p_score > 1 or request.proposed_name is null
    or lower(regexp_replace(trim(request.proposed_name), '\s+', ' ', 'g')) <> lower(trim(p_name))) then
    raise exception 'Unconfirmed match';
  end if;
  target := (public.claim_species(p_name, p_common, p_taxonomy)->>'id')::uuid;
  update public.observations set species_id = target, identification_status = 'unverified',
    identification_confidence = p_score where id = request.observation_id;
  update public.correction_requests set status = 'approved' where id = p_id;
end;
$$;
revoke execute on function public.review_correction(uuid,uuid,text,text,text,double precision) from public, anon, authenticated;
grant execute on function public.review_correction(uuid,uuid,text,text,text,double precision) to service_role;
