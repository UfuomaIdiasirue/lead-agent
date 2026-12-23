-- Optional: FK workspace_members.user_id -> profiles.id so PostgREST can
-- embed profiles in future. The app does NOT need this (Settings fetches
-- members and profiles separately since 23 Dec 2026). Safe/idempotent:
-- skips if the constraint exists or if orphan member rows would violate it.
do $$
begin
  if exists (
    select 1 from pg_constraint where conname = 'workspace_members_user_profile_fk'
  ) then
    raise notice 'FK already exists, skipping';
  elsif exists (
    select 1 from public.workspace_members m
    left join public.profiles p on p.id = m.user_id
    where p.id is null
  ) then
    raise notice 'Orphan workspace_members rows exist, skipping FK';
  else
    alter table public.workspace_members
      add constraint workspace_members_user_profile_fk
      foreign key (user_id) references public.profiles (id) on delete cascade;
    raise notice 'FK added';
  end if;
end $$;

notify pgrst, 'reload schema';
