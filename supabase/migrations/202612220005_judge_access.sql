-- Anonymous sessions may identify a photo, but cannot write to community tables.
create policy "Registered profile edits" on public.profiles as restrictive for update to authenticated
  using (not coalesce((auth.jwt()->>'is_anonymous')::boolean, false));
create policy "Registered likes" on public.likes as restrictive for insert to authenticated
  with check (not coalesce((auth.jwt()->>'is_anonymous')::boolean, false));
create policy "Registered favorites" on public.favorites as restrictive for insert to authenticated
  with check (not coalesce((auth.jwt()->>'is_anonymous')::boolean, false));
create policy "Registered suggestions" on public.correction_requests as restrictive for insert to authenticated
  with check (not coalesce((auth.jwt()->>'is_anonymous')::boolean, false));
create policy "Registered feedback" on public.feedback as restrictive for insert to authenticated
  with check (not coalesce((auth.jwt()->>'is_anonymous')::boolean, false));

-- Guest identification returns candidates immediately and does not need a public profile.
create or replace function public.create_profile() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not new.is_anonymous then
    insert into public.profiles(id, username) values (new.id, 'Explorer ' || left(new.id::text, 4)) on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger converted_guest_profile after update of is_anonymous on auth.users
  for each row when (old.is_anonymous and not new.is_anonymous) execute function public.create_profile();
