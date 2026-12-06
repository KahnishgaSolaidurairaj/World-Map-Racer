create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pid text not null unique check (pid ~ '^[A-HJ-NP-Z2-9]{5}$'),
  racer_name text not null default 'Racer' check (char_length(trim(racer_name)) between 2 and 24),
  speed_bucks integer not null default 0 check (speed_bucks >= 0),
  car_color_id text not null default 'red' check (car_color_id in ('red', 'blue', 'green', 'purple')),
  selected_tire_id text not null default 'soft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);


-- allowing Purple as a selectable car color.
-- this also updates databases that already have profiles.
alter table public.profiles
drop constraint if exists profiles_car_color_id_check;

alter table public.profiles
add constraint profiles_car_color_id_check
check (
  car_color_id in ('red', 'blue', 'green', 'purple')
);


create table public.tires (
  id text primary key,
  label text not null,
  price integer not null check (price >= 0)
);

create table public.user_tires (
  user_id uuid not null references auth.users(id) on delete cascade,
  tire_id text not null references public.tires(id),
  purchased_at timestamptz not null default now(),
  primary key (user_id, tire_id)
);

insert into public.tires (id, label, price)
values
  ('soft', 'Soft Tire', 0),
  ('wet', 'Wet Tire', 50),
  ('medium', 'Medium Tire', 75),
  ('hard', 'Hard Tire', 100)
on conflict (id) do update
set label = excluded.label,
    price = excluded.price;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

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

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.tires enable row level security;
alter table public.user_tires enable row level security;

create policy "Users can view their own profile"
on public.profiles for select
using (auth.uid() = user_id);

create policy "Users can update their own profile"
on public.profiles for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- Keep the wallet server-controlled. The client may update profile preferences only.
revoke update on public.profiles from authenticated;
grant update (racer_name, car_color_id, selected_tire_id)
on public.profiles to authenticated;

create policy "Anyone can view tire catalog"
on public.tires for select
using (true);

create policy "Users can view their own tires"
on public.user_tires for select
using (auth.uid() = user_id);

-- The signup trigger creates the initial profile and soft tire.
-- Clients must use this function for paid tire purchases.
create or replace function public.purchase_tire(requested_tire_id text)
returns public.profiles
language plpgsql
security definer set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  current_profile public.profiles;
  requested_tire public.tires;
begin
  if current_user_id is null then
    raise exception 'You must be signed in';
  end if;

  select * into current_profile
  from public.profiles
  where user_id = current_user_id
  for update;

  if current_profile.user_id is null then
    raise exception 'Profile not found';
  end if;

  select * into requested_tire
  from public.tires
  where id = requested_tire_id;

  if requested_tire.id is null then
    raise exception 'Tire not found';
  end if;

  if exists (
    select 1 from public.user_tires
    where user_id = current_user_id and tire_id = requested_tire_id
  ) then
    raise exception 'Tire already owned';
  end if;

  if current_profile.speed_bucks < requested_tire.price then
    raise exception 'Not enough SpeedBucks';
  end if;

  update public.profiles
  set speed_bucks = speed_bucks - requested_tire.price,
      selected_tire_id = requested_tire_id
  where user_id = current_user_id
  returning * into current_profile;

  insert into public.user_tires (user_id, tire_id)
  values (current_user_id, requested_tire_id);

  return current_profile;
end;
$$;

grant execute on function public.purchase_tire(text) to authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;

-- =========================================================
-- SELECT AN OWNED TIRE
-- =========================================================
--
-- The client should only be able to select tires that the
-- player actually owns.
--
-- This keeps selected_tire_id server-controlled instead
-- of relying only on the React UI.
-- =========================================================

create or replace function public.select_tire(requested_tire_id text)

returns public.profiles

language plpgsql

security definer

set search_path = public

as $$

declare
  current_user_id uuid := auth.uid();

  current_profile public.profiles;

begin

  -- Make sure the player is signed in.
  if current_user_id is null then
    raise exception 'You must be signed in';
  end if;


  -- Load the player's profile.
  select *
  into current_profile
  from public.profiles
  where user_id = current_user_id
  for update;


  -- Make sure the profile exists.
  if current_profile.user_id is null then
    raise exception 'Profile not found';
  end if;


  -- Make sure the requested tire has already been purchased.
  if not exists (
    select 1
    from public.user_tires
    where user_id = current_user_id
      and tire_id = requested_tire_id
  ) then
    raise exception 'Tire is not owned';
  end if;


  -- Save the selected tire.
  update public.profiles
  set selected_tire_id = requested_tire_id
  where user_id = current_user_id

  returning *
  into current_profile;


  return current_profile;

end;

$$;


-- Allow signed-in players to call the function.
grant execute
on function public.select_tire(text)
to authenticated;