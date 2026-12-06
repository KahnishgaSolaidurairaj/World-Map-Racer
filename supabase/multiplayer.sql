create extension if not exists pgcrypto with schema extensions;

create table if not exists public.race_lobbies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 40),
  host_id uuid not null references auth.users(id) on delete cascade,
  password_hash text,
  status text not null default 'waiting' check (status in ('waiting', 'racing')),
  created_at timestamptz not null default now()
);

create table if not exists public.race_lobby_players (
  lobby_id uuid not null references public.race_lobbies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (lobby_id, user_id)
);

create index if not exists race_lobbies_waiting_created_at_idx
  on public.race_lobbies (created_at desc)
  where status = 'waiting';

alter table public.race_lobbies enable row level security;
alter table public.race_lobby_players enable row level security;
revoke all on public.race_lobbies, public.race_lobby_players from anon, authenticated;

create or replace function public.list_race_lobbies()
returns table (
  id uuid,
  name text,
  host_name text,
  player_count integer,
  is_private boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select lobby.id,
         lobby.name,
         coalesce(profile.racer_name, 'Racer'),
         count(player.user_id)::integer,
         lobby.password_hash is not null
  from public.race_lobbies as lobby
  join public.race_lobby_players as player on player.lobby_id = lobby.id
  left join public.profiles as profile on profile.user_id = lobby.host_id
  where lobby.status = 'waiting'
  group by lobby.id, lobby.name, profile.racer_name, lobby.password_hash, lobby.created_at
  order by lobby.created_at desc;
$$;

create or replace function public.create_race_lobby(requested_name text, requested_password text default null)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  current_user_id uuid := auth.uid();
  new_lobby_id uuid;
  clean_name text := trim(requested_name);
  clean_password text := nullif(trim(requested_password), '');
begin
  if current_user_id is null then
    raise exception 'You must be signed in to create a lobby';
  end if;
  if clean_name is null or char_length(clean_name) not between 1 and 40 then
    raise exception 'Lobby name must be between 1 and 40 characters';
  end if;

  insert into public.race_lobbies (name, host_id, password_hash)
  values (
    clean_name,
    current_user_id,
    case when clean_password is null then null else extensions.crypt(clean_password, extensions.gen_salt('bf')) end
  )
  returning id into new_lobby_id;

  insert into public.race_lobby_players (lobby_id, user_id)
  values (new_lobby_id, current_user_id);

  return new_lobby_id;
end;
$$;

create or replace function public.join_race_lobby(requested_id uuid, requested_password text default null)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  current_user_id uuid := auth.uid();
  target_lobby public.race_lobbies;
  current_player_count integer;
begin
  if current_user_id is null then
    raise exception 'You must be signed in to join a lobby';
  end if;

  select * into target_lobby
  from public.race_lobbies
  where id = requested_id
  for update;

  if target_lobby.id is null or target_lobby.status <> 'waiting' then
    raise exception 'This lobby is no longer available';
  end if;
  if target_lobby.password_hash is not null
     and extensions.crypt(coalesce(requested_password, ''), target_lobby.password_hash) <> target_lobby.password_hash then
    raise exception 'Incorrect lobby password';
  end if;

  if exists (
    select 1 from public.race_lobby_players
    where lobby_id = requested_id and user_id = current_user_id
  ) then
    return requested_id;
  end if;

  select count(*) into current_player_count
  from public.race_lobby_players
  where lobby_id = requested_id;

  if current_player_count >= 4 then
    raise exception 'This lobby is full';
  end if;

  insert into public.race_lobby_players (lobby_id, user_id)
  values (requested_id, current_user_id);

  return requested_id;
end;
$$;

create or replace function public.get_race_lobby(requested_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if auth.uid() is null or not exists (
    select 1 from public.race_lobby_players
    where lobby_id = requested_id and user_id = auth.uid()
  ) then
    raise exception 'You are not a member of this lobby';
  end if;

  select jsonb_build_object(
    'id', lobby.id,
    'name', lobby.name,
    'host_id', lobby.host_id,
    'status', lobby.status,
    'is_private', lobby.password_hash is not null,
    'is_host', lobby.host_id = auth.uid(),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', player.user_id,
        'name', coalesce(profile.racer_name, 'Racer'),
        'is_host', player.user_id = lobby.host_id
      ) order by player.joined_at)
      from public.race_lobby_players as player
      left join public.profiles as profile on profile.user_id = player.user_id
      where player.lobby_id = lobby.id
    ), '[]'::jsonb)
  ) into result
  from public.race_lobbies as lobby
  where lobby.id = requested_id;

  if result is null then
    raise exception 'Lobby not found';
  end if;
  return result;
end;
$$;

create or replace function public.leave_race_lobby(requested_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  lobby_host_id uuid;
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'You must be signed in to leave a lobby';
  end if;

  select host_id into lobby_host_id
  from public.race_lobbies
  where id = requested_id
  for update;

  if lobby_host_id is null then
    return;
  end if;

  if lobby_host_id = current_user_id then
    delete from public.race_lobbies where id = requested_id;
  else
    delete from public.race_lobby_players
    where lobby_id = requested_id and user_id = current_user_id;
  end if;
end;
$$;

create or replace function public.start_race_lobby(requested_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.race_lobbies
  set status = 'racing'
  where id = requested_id
    and host_id = auth.uid()
    and status = 'waiting'
    and exists (
      select 1 from public.race_lobby_players
      where lobby_id = requested_id and user_id = auth.uid()
    );

  if not found then
    raise exception 'Only the host can start a waiting lobby';
  end if;
end;
$$;

revoke all on function public.list_race_lobbies() from public, anon;
revoke all on function public.create_race_lobby(text, text) from public, anon;
revoke all on function public.join_race_lobby(uuid, text) from public, anon;
revoke all on function public.get_race_lobby(uuid) from public, anon;
revoke all on function public.leave_race_lobby(uuid) from public, anon;
revoke all on function public.start_race_lobby(uuid) from public, anon;
grant execute on function public.list_race_lobbies() to authenticated;
grant execute on function public.create_race_lobby(text, text) to authenticated;
grant execute on function public.join_race_lobby(uuid, text) to authenticated;
grant execute on function public.get_race_lobby(uuid) to authenticated;
grant execute on function public.leave_race_lobby(uuid) to authenticated;
grant execute on function public.start_race_lobby(uuid) to authenticated;



-- Adding a color setting to each lobby.
-- Existing lobbies will default to cyan.

alter table public.race_lobbies
add column if not exists lobby_color text not null default 'cyan';

-- Only allow the six colors supported by the app.
alter table public.race_lobbies
drop constraint if exists race_lobbies_lobby_color_check;

alter table public.race_lobbies
add constraint race_lobbies_lobby_color_check
check (
  lobby_color in ('cyan', 'red', 'purple', 'green', 'orange', 'blue')
);


-- Updating the function that lists available lobbies.
-- Include lobby_color so the browser can show each lobby's selected accent color.
drop function if exists public.list_race_lobbies();

create function public.list_race_lobbies()
returns table (
  id uuid,
  name text,
  host_name text,
  player_count integer,
  is_private boolean,
  lobby_color text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    lobby.id,
    lobby.name,
    coalesce(profile.racer_name, 'Racer'),
    count(player.user_id)::integer,
    lobby.password_hash is not null,
    lobby.lobby_color
  from public.race_lobbies as lobby
  join public.race_lobby_players as player
    on player.lobby_id = lobby.id
  left join public.profiles as profile
    on profile.user_id = lobby.host_id
  where lobby.status = 'waiting'
  group by
    lobby.id,
    lobby.name,
    profile.racer_name,
    lobby.password_hash,
    lobby.created_at,
    lobby.lobby_color
  order by lobby.created_at desc;
$$;


-- Updating the lobby creation function.
-- It now accepts a third parameter: requested_color.

-- Remove the previous two-parameter version.
drop function if exists public.create_race_lobby(text, text);

create function public.create_race_lobby(
  requested_name text,
  requested_password text default null,
  requested_color text default 'cyan'
)
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  current_user_id uuid := auth.uid();
  new_lobby_id uuid;
  clean_name text := trim(requested_name);
  clean_password text := nullif(trim(requested_password), '');
  clean_color text := lower(trim(coalesce(requested_color, '')));
begin
  if current_user_id is null then
    raise exception 'You must be signed in to create a lobby';
  end if;

  if clean_name is null or char_length(clean_name) not between 1 and 40 then
    raise exception 'Lobby name must be between 1 and 40 characters';
  end if;

  if clean_color not in ('cyan', 'red', 'purple', 'green', 'orange', 'blue') then
    raise exception 'Invalid lobby color';
  end if;

  insert into public.race_lobbies (
    name,
    host_id,
    password_hash,
    lobby_color
  )
  values (
    clean_name,
    current_user_id,
    case
      when clean_password is null then null
      else extensions.crypt(clean_password, extensions.gen_salt('bf'))
    end,
    clean_color
  )
  returning id into new_lobby_id;

  -- Automatically put the host into the lobby.
  insert into public.race_lobby_players (lobby_id, user_id)
  values (new_lobby_id, current_user_id);

  return new_lobby_id;
end;
$$;


-- Returning the lobby color when loading a lobby.
-- This allows everyone in the lobby to see the same color.
create or replace function public.get_race_lobby(requested_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.race_lobby_players
    where lobby_id = requested_id
      and user_id = auth.uid()
  ) then
    raise exception 'You are not a member of this lobby';
  end if;

  select jsonb_build_object(
    'id', lobby.id,
    'name', lobby.name,
    'host_id', lobby.host_id,
    'status', lobby.status,
    'is_private', lobby.password_hash is not null,
    'is_host', lobby.host_id = auth.uid(),

    -- NEW: Include the saved lobby color.
    'lobby_color', lobby.lobby_color,

    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', player.user_id,
        'name', coalesce(profile.racer_name, 'Racer'),
        'is_host', player.user_id = lobby.host_id
      ) order by player.joined_at)
      from public.race_lobby_players as player
      left join public.profiles as profile
        on profile.user_id = player.user_id
      where player.lobby_id = lobby.id
    ), '[]'::jsonb)
  ) into result
  from public.race_lobbies as lobby
  where lobby.id = requested_id;

  if result is null then
    raise exception 'Lobby not found';
  end if;

  return result;
end;
$$;


-- Only the host can change the lobby color.
-- The lobby must still be waiting for racers.
create or replace function public.update_race_lobby_color(
  requested_id uuid,
  requested_color text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  clean_color text := lower(trim(coalesce(requested_color, '')));
begin
  if current_user_id is null then
    raise exception 'You must be signed in';
  end if;

  if clean_color not in ('cyan', 'red', 'purple', 'green', 'orange', 'blue') then
    raise exception 'Invalid lobby color';
  end if;

  update public.race_lobbies
  set lobby_color = clean_color
  where id = requested_id
    and host_id = current_user_id
    and status = 'waiting'
    and exists (
      select 1
      from public.race_lobby_players
      where lobby_id = requested_id
        and user_id = current_user_id
    );

  if not found then
    raise exception 'Only the host can customize a waiting lobby';
  end if;
end;
$$;


-- Setting function permissions.
revoke all on function public.list_race_lobbies()
from public, anon;

revoke all on function public.create_race_lobby(text, text, text)
from public, anon;

revoke all on function public.get_race_lobby(uuid)
from public, anon;

revoke all on function public.update_race_lobby_color(uuid, text)
from public, anon;

grant execute on function public.list_race_lobbies()
to authenticated;

grant execute on function public.create_race_lobby(text, text, text)
to authenticated;

grant execute on function public.get_race_lobby(uuid)
to authenticated;

grant execute on function public.update_race_lobby_color(uuid, text)
to authenticated;
