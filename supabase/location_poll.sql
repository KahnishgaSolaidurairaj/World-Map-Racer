
create table if not exists public.race_lobby_location_options (
  id uuid primary key default gen_random_uuid(),
  lobby_id uuid not null references public.race_lobbies(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 50),
  created_by uuid references auth.users(id) on delete set null,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  unique (lobby_id, name),
  unique (lobby_id, id)
);

create table if not exists public.race_lobby_location_votes (
  lobby_id uuid not null,
  option_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (lobby_id, user_id),
  foreign key (lobby_id, option_id)
    references public.race_lobby_location_options(lobby_id, id) on delete cascade
);

alter table public.race_lobby_location_options enable row level security;
alter table public.race_lobby_location_votes enable row level security;
revoke all on public.race_lobby_location_options, public.race_lobby_location_votes from anon, authenticated;

create or replace function public.get_lobby_location_poll(requested_lobby_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if auth.uid() is null or not exists (
    select 1 from public.race_lobby_players
    where lobby_id = requested_lobby_id and user_id = auth.uid()
  ) then
    raise exception 'You must be in this lobby to view its location poll';
  end if;

  if not exists (select 1 from public.race_lobbies where id = requested_lobby_id and status = 'racing') then
    insert into public.race_lobby_location_options (lobby_id, name, is_default)
    values (requested_lobby_id, 'Chicago Map', true), (requested_lobby_id, 'Default Map', true)
    on conflict (lobby_id, name) do nothing;
  end if;

  select jsonb_build_object(
    'current_user_id', auth.uid(),
    'options', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', option.id,
        'name', option.name,
        'is_default', option.is_default,
        'voters', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', vote.user_id,
            'name', coalesce(profile.racer_name, 'Racer')
          ) order by profile.racer_name)
          from public.race_lobby_location_votes vote
          left join public.profiles profile on profile.user_id = vote.user_id
          where vote.lobby_id = option.lobby_id and vote.option_id = option.id
        ), '[]'::jsonb)
      ) order by option.is_default desc, option.created_at, option.name)
      from public.race_lobby_location_options option
      where option.lobby_id = requested_lobby_id
    ), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

create or replace function public.add_lobby_location_option(
  requested_lobby_id uuid,
  requested_location text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_option_id uuid;
  clean_name text := trim(requested_location);
begin
  if auth.uid() is null or not exists (
    select 1 from public.race_lobby_players
    where lobby_id = requested_lobby_id and user_id = auth.uid()
  ) then
    raise exception 'You must be in this lobby to add a location';
  end if;
  if not exists (select 1 from public.race_lobbies where id = requested_lobby_id and status = 'waiting') then
    raise exception 'The location poll is closed';
  end if;
  if clean_name is null or char_length(clean_name) not between 2 and 50 then
    raise exception 'Location must be between 2 and 50 characters';
  end if;

  insert into public.race_lobby_location_options (lobby_id, name, created_by)
  values (requested_lobby_id, clean_name, auth.uid())
  on conflict (lobby_id, name) do nothing
  returning id into new_option_id;

  if new_option_id is null then
    raise exception 'That location has already been suggested';
  end if;
  return new_option_id;
end;
$$;

create or replace function public.vote_lobby_location(
  requested_lobby_id uuid,
  requested_option_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.race_lobby_players
    where lobby_id = requested_lobby_id and user_id = auth.uid()
  ) then
    raise exception 'You must be in this lobby to vote';
  end if;
  if not exists (select 1 from public.race_lobbies where id = requested_lobby_id and status = 'waiting') then
    raise exception 'The location poll is closed';
  end if;
  if not exists (
    select 1 from public.race_lobby_location_options
    where lobby_id = requested_lobby_id and id = requested_option_id
  ) then
    raise exception 'That location is not part of this poll';
  end if;

  insert into public.race_lobby_location_votes (lobby_id, option_id, user_id)
  values (requested_lobby_id, requested_option_id, auth.uid())
  on conflict (lobby_id, user_id)
  do update set option_id = excluded.option_id, created_at = now();
end;
$$;

revoke all on function public.get_lobby_location_poll(uuid) from public, anon;
revoke all on function public.add_lobby_location_option(uuid, text) from public, anon;
revoke all on function public.vote_lobby_location(uuid, uuid) from public, anon;
grant execute on function public.get_lobby_location_poll(uuid) to authenticated;
grant execute on function public.add_lobby_location_option(uuid, text) to authenticated;
grant execute on function public.vote_lobby_location(uuid, uuid) to authenticated;
