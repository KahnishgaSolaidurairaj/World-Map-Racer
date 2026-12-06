alter table public.profiles
  add column if not exists pid text;

create unique index if not exists profiles_pid_unique_idx
  on public.profiles (pid);

create or replace function public.generate_player_pid()
returns text
language plpgsql
volatile
set search_path = pg_catalog
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  generated_pid text := '';
  character_index integer;
begin
  for character_index in 1..5 loop
    generated_pid := generated_pid ||
      substr(alphabet, floor(random() * length(alphabet))::integer + 1, 1);
  end loop;
  return generated_pid;
end;
$$;

revoke all on function public.generate_player_pid() from public, anon, authenticated;

do $$
declare
  profile_record record;
  generated_pid text;
begin
  for profile_record in
    select user_id
    from public.profiles
    where pid is null or pid !~ '^[A-HJ-NP-Z2-9]{5}$'
  loop
    loop
      generated_pid := public.generate_player_pid();
      exit when not exists (
        select 1
        from public.profiles
        where pid = generated_pid
          and user_id <> profile_record.user_id
      );
    end loop;

    update public.profiles
    set pid = generated_pid
    where user_id = profile_record.user_id;
  end loop;
end;
$$;

alter table public.profiles
  alter column pid set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_pid_format_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_pid_format_check
      check (pid ~ '^[A-HJ-NP-Z2-9]{5}$');
  end if;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  generated_pid text;
  inserted_user_id uuid;
begin
  loop
    generated_pid := public.generate_player_pid();
    inserted_user_id := null;

    insert into public.profiles (user_id, racer_name, pid)
    values (
      new.id,
      left(coalesce(new.raw_user_meta_data ->> 'racer_name', 'Racer'), 24),
      generated_pid
    )
    on conflict (pid) do nothing
    returning user_id into inserted_user_id;

    exit when inserted_user_id is not null;
  end loop;

  insert into public.user_tires (user_id, tire_id)
  values (new.id, 'soft');

  return new;
end;
$$;

create table if not exists public.friendships (
  requester_id uuid not null references auth.users(id) on delete cascade,
  addressee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  primary key (requester_id, addressee_id),
  check (requester_id <> addressee_id)
);

create unique index if not exists friendships_pair_unique_idx
  on public.friendships (
    least(requester_id, addressee_id),
    greatest(requester_id, addressee_id)
  );

alter table public.friendships enable row level security;
revoke all on public.friendships from anon, authenticated;

create or replace function public.get_my_pid()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select pid from public.profiles where user_id = auth.uid();
$$;

create or replace function public.send_friend_request(requested_pid text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  target_user_id uuid;
  existing_friendship public.friendships;
begin
  if current_user_id is null then
    raise exception 'You must be signed in to add a friend';
  end if;

  select user_id into target_user_id
  from public.profiles
  where pid = upper(trim(requested_pid));

  if target_user_id is null then
    raise exception 'No player was found with that PID';
  end if;
  if target_user_id = current_user_id then
    raise exception 'You cannot add yourself as a friend';
  end if;

  select * into existing_friendship
  from public.friendships
  where (requester_id = current_user_id and addressee_id = target_user_id)
     or (requester_id = target_user_id and addressee_id = current_user_id)
  for update;

  if existing_friendship.status = 'accepted' then
    return 'accepted';
  end if;

  if existing_friendship.requester_id = target_user_id then
    update public.friendships
    set status = 'accepted',
        accepted_at = now()
    where requester_id = target_user_id
      and addressee_id = current_user_id;
    return 'accepted';
  end if;

  if existing_friendship.requester_id = current_user_id then
    return 'pending';
  end if;

  insert into public.friendships (requester_id, addressee_id)
  values (current_user_id, target_user_id)
  on conflict do nothing;

  select * into existing_friendship
  from public.friendships
  where (requester_id = current_user_id and addressee_id = target_user_id)
     or (requester_id = target_user_id and addressee_id = current_user_id);

  if existing_friendship.status = 'accepted' then
    return 'accepted';
  end if;
  return 'pending';
end;
$$;

create or replace function public.respond_to_friend_request(requester_pid text, accept_request boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  requester_user_id uuid;
begin
  if current_user_id is null then
    raise exception 'You must be signed in to respond to friend requests';
  end if;

  select user_id into requester_user_id
  from public.profiles
  where pid = upper(trim(requester_pid));

  if requester_user_id is null then
    raise exception 'No player was found with that PID';
  end if;

  if accept_request then
    update public.friendships
    set status = 'accepted',
        accepted_at = now()
    where requester_id = requester_user_id
      and addressee_id = current_user_id
      and status = 'pending';

    if not found then
      raise exception 'Friend request is no longer available';
    end if;
  else
    delete from public.friendships
    where requester_id = requester_user_id
      and addressee_id = current_user_id
      and status = 'pending';

    if not found then
      raise exception 'Friend request is no longer available';
    end if;
  end if;
end;
$$;

create or replace function public.remove_friend(requested_pid text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  target_user_id uuid;
begin
  if current_user_id is null then
    raise exception 'You must be signed in to remove a friend';
  end if;

  select user_id into target_user_id
  from public.profiles
  where pid = upper(trim(requested_pid));

  if target_user_id is null then
    raise exception 'No player was found with that PID';
  end if;

  delete from public.friendships
  where status = 'accepted'
    and (
      (requester_id = current_user_id and addressee_id = target_user_id)
      or (requester_id = target_user_id and addressee_id = current_user_id)
    );

  if not found then
    raise exception 'That player is not on your friends list';
  end if;
end;
$$;

drop function if exists public.list_my_friends();

create function public.list_my_friends()
returns table (
  friend_pid text,
  friend_name text,
  friend_user_id uuid,
  status text,
  request_direction text
)
language sql
stable
security definer
set search_path = public
as $$
  select friend.pid,
         coalesce(friend.racer_name, 'Racer'),
         friend.user_id,
         friendship.status,
         case
           when friendship.status = 'accepted' then 'friend'
           when friendship.requester_id = auth.uid() then 'outgoing'
           else 'incoming'
         end
  from public.friendships as friendship
  join public.profiles as friend
    on friend.user_id = case
      when friendship.requester_id = auth.uid() then friendship.addressee_id
      else friendship.requester_id
    end
  where friendship.requester_id = auth.uid()
     or friendship.addressee_id = auth.uid()
  order by friendship.status, friend.racer_name;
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
        'pid', profile.pid,
        'name', coalesce(profile.racer_name, 'Racer'),
        'is_self', player.user_id = auth.uid(),
        'is_host', player.user_id = lobby.host_id,
        'friend_status', coalesce((
          select case
            when friendship.status = 'accepted' then 'friend'
            when friendship.requester_id = auth.uid() then 'request_sent'
            else 'request_received'
          end
          from public.friendships as friendship
          where (friendship.requester_id = auth.uid() and friendship.addressee_id = player.user_id)
             or (friendship.requester_id = player.user_id and friendship.addressee_id = auth.uid())
          limit 1
        ), 'not_friends')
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

revoke all on function public.get_my_pid() from public, anon;
revoke all on function public.send_friend_request(text) from public, anon;
revoke all on function public.respond_to_friend_request(text, boolean) from public, anon;
revoke all on function public.remove_friend(text) from public, anon;
revoke all on function public.list_my_friends() from public, anon;
revoke all on function public.get_race_lobby(uuid) from public, anon;
grant execute on function public.get_my_pid() to authenticated;
grant execute on function public.send_friend_request(text) to authenticated;
grant execute on function public.respond_to_friend_request(text, boolean) to authenticated;
grant execute on function public.remove_friend(text) to authenticated;
grant execute on function public.list_my_friends() to authenticated;
grant execute on function public.get_race_lobby(uuid) to authenticated;
