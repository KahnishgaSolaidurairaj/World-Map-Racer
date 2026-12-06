create table if not exists public.roam_task_types (
  id text primary key,
  label text not null,
  reward integer not null check (reward >= 0)
);

insert into public.roam_task_types (id, label, reward)
values
  ('collectible', 'Fuel Can', 3),
  ('checkpoint', 'Checkpoint', 5),
  ('delivery', 'Delivery', 10)
on conflict (id) do update
set label = excluded.label,
    reward = excluded.reward;

-- One row per task the player completes while roaming.
create table if not exists public.roam_task_rewards (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  task_type_id text not null references public.roam_task_types(id),
  amount integer not null check (amount >= 0),
  awarded_at timestamptz not null default now()
);

create index if not exists roam_task_rewards_user_day
on public.roam_task_rewards (user_id, awarded_at desc);

alter table public.roam_task_types enable row level security;
alter table public.roam_task_rewards enable row level security;

create policy "Anyone can view roam task catalog"
on public.roam_task_types for select
using (true);

create policy "Users can view their own roam rewards"
on public.roam_task_rewards for select
using (auth.uid() = user_id);

-- Clients must use this function to be paid for a roam task.
-- The wallet stays server-controlled, exactly like purchase_tire.
create or replace function public.award_roam_task(requested_task_type_id text)
returns public.profiles
language plpgsql
security definer set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  current_profile public.profiles;
  requested_task public.roam_task_types;
  awarded_today integer;
  daily_cap constant integer := 200;
begin
  if current_user_id is null then
    raise exception 'You must be signed in';
  end if;

  select * into requested_task
  from public.roam_task_types
  where id = requested_task_type_id;

  if requested_task.id is null then
    raise exception 'Unknown roam task';
  end if;

  select * into current_profile
  from public.profiles
  where user_id = current_user_id
  for update;

  if current_profile.user_id is null then
    raise exception 'Profile not found';
  end if;

  -- Limit how much a single day of roaming can pay out.
  select coalesce(sum(amount), 0) into awarded_today
  from public.roam_task_rewards
  where user_id = current_user_id
    and awarded_at >= date_trunc('day', now());

  if awarded_today + requested_task.reward > daily_cap then
    raise exception 'Daily Roam reward cap reached';
  end if;

  update public.profiles
  set speed_bucks = speed_bucks + requested_task.reward
  where user_id = current_user_id
  returning * into current_profile;

  insert into public.roam_task_rewards (user_id, task_type_id, amount)
  values (current_user_id, requested_task.id, requested_task.reward);

  return current_profile;
end;
$$;

grant execute on function public.award_roam_task(text) to authenticated;
