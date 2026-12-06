create table if not exists public.reward_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  login_streak integer not null default 0 check (login_streak >= 0),
  last_login_date date,
  daily_date date not null default current_date,
  daily_games integer not null default 0 check (daily_games >= 0),
  daily_multiplayer_races integer not null default 0 check (daily_multiplayer_races >= 0),
  daily_multiplayer_wins integer not null default 0 check (daily_multiplayer_wins >= 0),
  weekly_start date not null default date_trunc('week', current_date)::date,
  weekly_login_days integer not null default 0 check (weekly_login_days >= 0),
  weekly_daily_quests integer not null default 0 check (weekly_daily_quests >= 0),
  weekly_games integer not null default 0 check (weekly_games >= 0),
  weekly_multiplayer_races integer not null default 0 check (weekly_multiplayer_races >= 0),
  weekly_multiplayer_wins integer not null default 0 check (weekly_multiplayer_wins >= 0),
  pending_login_reward integer not null default 0 check (pending_login_reward >= 0),
  pending_weekly_login_reward integer not null default 0 check (pending_weekly_login_reward >= 0),
  pending_daily_quest_reward integer not null default 0 check (pending_daily_quest_reward >= 0),
  pending_weekly_quest_reward integer not null default 0 check (pending_weekly_quest_reward >= 0),
  weekly_login_claimed boolean not null default false,
  weekly_daily_quests_claimed boolean not null default false,
  weekly_games_claimed boolean not null default false,
  daily_multiplayer_race_rewarded boolean not null default false,
  daily_multiplayer_win_rewarded boolean not null default false,
  weekly_multiplayer_races_rewarded boolean not null default false,
  weekly_multiplayer_wins_rewarded boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.reward_progress
  add column if not exists daily_multiplayer_races integer not null default 0 check (daily_multiplayer_races >= 0),
  add column if not exists daily_multiplayer_wins integer not null default 0 check (daily_multiplayer_wins >= 0),
  add column if not exists weekly_multiplayer_races integer not null default 0 check (weekly_multiplayer_races >= 0),
  add column if not exists weekly_multiplayer_wins integer not null default 0 check (weekly_multiplayer_wins >= 0),
  add column if not exists pending_daily_quest_reward integer not null default 0 check (pending_daily_quest_reward >= 0),
  add column if not exists pending_weekly_quest_reward integer not null default 0 check (pending_weekly_quest_reward >= 0),
  add column if not exists daily_multiplayer_race_rewarded boolean not null default false,
  add column if not exists daily_multiplayer_win_rewarded boolean not null default false,
  add column if not exists weekly_multiplayer_races_rewarded boolean not null default false,
  add column if not exists weekly_multiplayer_wins_rewarded boolean not null default false;

alter table public.reward_progress enable row level security;

drop policy if exists "Users can view their reward progress" on public.reward_progress;
create policy "Users can view their reward progress"
on public.reward_progress for select
using (auth.uid() = user_id);

create table if not exists public.reward_claims (
  user_id uuid not null references auth.users(id) on delete cascade,
  reward_type text not null,
  period_start date not null,
  amount integer not null check (amount > 0),
  claimed_at timestamptz not null default now(),
  primary key (user_id, reward_type, period_start)
);

alter table public.reward_claims enable row level security;

drop policy if exists "Users can view their reward claims" on public.reward_claims;
create policy "Users can view their reward claims"
on public.reward_claims for select
using (auth.uid() = user_id);

create table if not exists public.multiplayer_race_reward_events (
  user_id uuid not null references auth.users(id) on delete cascade,
  lobby_id uuid not null,
  recorded_at timestamptz not null default now(),
  primary key (user_id, lobby_id)
);

alter table public.multiplayer_race_reward_events enable row level security;
revoke all on public.multiplayer_race_reward_events from public, anon, authenticated;

create or replace function public.record_login_reward()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  today date := current_date;
  current_week date := date_trunc('week', current_date)::date;
  progress_row public.reward_progress;
  new_streak integer;
  login_amount integer := 0;
  weekly_amount integer := 0;
begin
  if current_user_id is null then
    raise exception 'You must be signed in';
  end if;

  insert into public.reward_progress (user_id)
  values (current_user_id)
  on conflict (user_id) do nothing;

  select * into progress_row
  from public.reward_progress
  where user_id = current_user_id
  for update;

  if progress_row.weekly_start <> current_week then
    update public.reward_progress
    set weekly_start = current_week,
        weekly_login_days = 0,
        weekly_daily_quests = 0,
        weekly_games = 0,
        weekly_multiplayer_races = 0,
        weekly_multiplayer_wins = 0,
        weekly_login_claimed = false,
        weekly_daily_quests_claimed = false,
        weekly_games_claimed = false,
        weekly_multiplayer_races_rewarded = false,
        weekly_multiplayer_wins_rewarded = false,
        updated_at = now()
    where user_id = current_user_id
    returning * into progress_row;
  end if;

  if progress_row.daily_date <> today then
    update public.reward_progress
    set daily_date = today,
        daily_games = 0,
        daily_multiplayer_races = 0,
        daily_multiplayer_wins = 0,
        daily_multiplayer_race_rewarded = false,
        daily_multiplayer_win_rewarded = false,
        updated_at = now()
    where user_id = current_user_id
    returning * into progress_row;
  end if;

  -- A refresh on the same day cannot award the login reward twice.
  if progress_row.last_login_date is distinct from today then
    if progress_row.last_login_date = today - 1 then
      new_streak := least(progress_row.login_streak + 1, 4);
    else
      new_streak := 1;
    end if;

    login_amount := case new_streak
      when 1 then 100
      when 2 then 150
      when 3 then 200
      else 300
    end;

    update public.reward_progress
    set login_streak = new_streak,
        last_login_date = today,
        weekly_login_days = least(weekly_login_days + 1, 7),
        pending_login_reward = pending_login_reward + login_amount,
        updated_at = now()
    where user_id = current_user_id
    returning * into progress_row;
  end if;

  if progress_row.weekly_login_days >= 5
     and not progress_row.weekly_login_claimed
     and progress_row.pending_weekly_login_reward = 0 then
    weekly_amount := 1000;

    update public.reward_progress
    set pending_weekly_login_reward = weekly_amount,
        updated_at = now()
    where user_id = current_user_id
    returning * into progress_row;
  end if;

  return jsonb_build_object(
    'login_streak', progress_row.login_streak,
    'weekly_login_days', progress_row.weekly_login_days,
    'daily_games', progress_row.daily_games,
    'daily_multiplayer_races', progress_row.daily_multiplayer_races,
    'daily_multiplayer_wins', progress_row.daily_multiplayer_wins,
    'weekly_daily_quests', progress_row.weekly_daily_quests,
    'weekly_games', progress_row.weekly_games,
    'weekly_multiplayer_races', progress_row.weekly_multiplayer_races,
    'weekly_multiplayer_wins', progress_row.weekly_multiplayer_wins,
    'pending_login_reward', progress_row.pending_login_reward,
    'pending_weekly_login_reward', progress_row.pending_weekly_login_reward,
    'pending_daily_quest_reward', progress_row.pending_daily_quest_reward,
    'pending_weekly_quest_reward', progress_row.pending_weekly_quest_reward
  );
end;
$$;

grant execute on function public.record_login_reward() to authenticated;

create or replace function public.record_multiplayer_race(
  requested_lobby_id uuid,
  requested_is_winner boolean default false
)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  today date := current_date;
  current_week date := date_trunc('week', current_date)::date;
  lobby_player_count integer;
  progress_row public.reward_progress;
  daily_reward integer := 0;
  weekly_reward integer := 0;
begin
  if current_user_id is null then
    raise exception 'You must be signed in';
  end if;

  if not exists (
    select 1
    from public.race_lobbies as lobby
    join public.race_lobby_players as player on player.lobby_id = lobby.id
    where lobby.id = requested_lobby_id
      and lobby.status = 'racing'
      and player.user_id = current_user_id
  ) then
    raise exception 'You are not a racer in this active lobby';
  end if;

  insert into public.multiplayer_race_reward_events (user_id, lobby_id)
  values (current_user_id, requested_lobby_id)
  on conflict (user_id, lobby_id) do nothing;

  if not found then
    return jsonb_build_object('recorded', false, 'duplicate', true);
  end if;

  select count(*) into lobby_player_count
  from public.race_lobby_players
  where lobby_id = requested_lobby_id;

  insert into public.reward_progress (user_id)
  values (current_user_id)
  on conflict (user_id) do nothing;

  select * into progress_row
  from public.reward_progress
  where user_id = current_user_id
  for update;

  if progress_row.weekly_start <> current_week then
    update public.reward_progress
    set weekly_start = current_week,
        weekly_login_days = 0,
        weekly_daily_quests = 0,
        weekly_games = 0,
        weekly_multiplayer_races = 0,
        weekly_multiplayer_wins = 0,
        weekly_login_claimed = false,
        weekly_daily_quests_claimed = false,
        weekly_games_claimed = false,
        weekly_multiplayer_races_rewarded = false,
        weekly_multiplayer_wins_rewarded = false,
        updated_at = now()
    where user_id = current_user_id
    returning * into progress_row;
  end if;

  if progress_row.daily_date <> today then
    update public.reward_progress
    set daily_date = today,
        daily_games = 0,
        daily_multiplayer_races = 0,
        daily_multiplayer_wins = 0,
        daily_multiplayer_race_rewarded = false,
        daily_multiplayer_win_rewarded = false,
        updated_at = now()
    where user_id = current_user_id
    returning * into progress_row;
  end if;

  update public.reward_progress
  set daily_multiplayer_races = daily_multiplayer_races + 1,
      weekly_multiplayer_races = weekly_multiplayer_races + 1,
      daily_multiplayer_wins = daily_multiplayer_wins +
        case when coalesce(requested_is_winner, false) and lobby_player_count > 1 then 1 else 0 end,
      weekly_multiplayer_wins = weekly_multiplayer_wins +
        case when coalesce(requested_is_winner, false) and lobby_player_count > 1 then 1 else 0 end,
      updated_at = now()
  where user_id = current_user_id
  returning * into progress_row;

  if progress_row.daily_multiplayer_races >= 1
     and not progress_row.daily_multiplayer_race_rewarded then
    daily_reward := daily_reward + 100;
  end if;
  if progress_row.daily_multiplayer_wins >= 1
     and not progress_row.daily_multiplayer_win_rewarded then
    daily_reward := daily_reward + 500;
  end if;
  if progress_row.weekly_multiplayer_races >= 10
     and not progress_row.weekly_multiplayer_races_rewarded then
    weekly_reward := weekly_reward + 1000;
  end if;
  if progress_row.weekly_multiplayer_wins >= 5
     and not progress_row.weekly_multiplayer_wins_rewarded then
    weekly_reward := weekly_reward + 2500;
  end if;

  update public.reward_progress
  set daily_multiplayer_race_rewarded =
        daily_multiplayer_race_rewarded or progress_row.daily_multiplayer_races >= 1,
      daily_multiplayer_win_rewarded =
        daily_multiplayer_win_rewarded or progress_row.daily_multiplayer_wins >= 1,
      weekly_multiplayer_races_rewarded =
        weekly_multiplayer_races_rewarded or progress_row.weekly_multiplayer_races >= 10,
      weekly_multiplayer_wins_rewarded =
        weekly_multiplayer_wins_rewarded or progress_row.weekly_multiplayer_wins >= 5,
      pending_daily_quest_reward = pending_daily_quest_reward + daily_reward,
      pending_weekly_quest_reward = pending_weekly_quest_reward + weekly_reward,
      updated_at = now()
  where user_id = current_user_id
  returning * into progress_row;

  return jsonb_build_object(
    'recorded', true,
    'daily_multiplayer_races', progress_row.daily_multiplayer_races,
    'daily_multiplayer_wins', progress_row.daily_multiplayer_wins,
    'weekly_multiplayer_races', progress_row.weekly_multiplayer_races,
    'weekly_multiplayer_wins', progress_row.weekly_multiplayer_wins,
    'pending_daily_quest_reward', progress_row.pending_daily_quest_reward,
    'pending_weekly_quest_reward', progress_row.pending_weekly_quest_reward
  );
end;
$$;

revoke all on function public.record_multiplayer_race(uuid, boolean) from public, anon;
grant execute on function public.record_multiplayer_race(uuid, boolean) to authenticated;

create or replace function public.claim_reward(requested_reward_type text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  progress_row public.reward_progress;
  reward_amount integer := 0;
  reward_period_start date := current_date;
begin
  if current_user_id is null then
    raise exception 'You must be signed in';
  end if;

  select * into progress_row
  from public.reward_progress
  where user_id = current_user_id
  for update;

  if requested_reward_type = 'login' then
    reward_amount := progress_row.pending_login_reward;

    update public.reward_progress
    set pending_login_reward = 0,
        updated_at = now()
    where user_id = current_user_id;
  elsif requested_reward_type = 'weekly_login' then
    reward_amount := progress_row.pending_weekly_login_reward;

    update public.reward_progress
    set pending_weekly_login_reward = 0,
        weekly_login_claimed = true,
        updated_at = now()
    where user_id = current_user_id;
  elsif requested_reward_type = 'daily_quests' then
    reward_amount := progress_row.pending_daily_quest_reward;

    update public.reward_progress
    set pending_daily_quest_reward = 0,
        updated_at = now()
    where user_id = current_user_id;
  elsif requested_reward_type = 'weekly_quests' then
    reward_amount := progress_row.pending_weekly_quest_reward;
    reward_period_start := progress_row.weekly_start;

    update public.reward_progress
    set pending_weekly_quest_reward = 0,
        updated_at = now()
    where user_id = current_user_id;
  else
    raise exception 'Unknown reward type';
  end if;

  if reward_amount = 0 then
    raise exception 'No reward is ready to claim';
  end if;

  update public.profiles
  set speed_bucks = speed_bucks + reward_amount
  where user_id = current_user_id;

  insert into public.reward_claims (user_id, reward_type, period_start, amount)
  values (current_user_id, requested_reward_type, reward_period_start, reward_amount)
  on conflict (user_id, reward_type, period_start) do update
  set amount = public.reward_claims.amount + excluded.amount,
      claimed_at = now();

  return jsonb_build_object(
    'reward_type', requested_reward_type,
    'amount', reward_amount
  );
end;
$$;

grant execute on function public.claim_reward(text) to authenticated;
