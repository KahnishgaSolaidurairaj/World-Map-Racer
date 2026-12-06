
-- Reset a guest's temporary game progress when they choose
-- to continue without saving their SpeedBucks.

create or replace function public.reset_guest_session_progress()
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  current_profile public.profiles;
begin
  -- This function is only for an authenticated anonymous user.
  if current_user_id is null then
    raise exception 'You must be signed in';
  end if;

  if coalesce(
    (auth.jwt() ->> 'is_anonymous')::boolean,
    false
  ) is false then
    raise exception 'This action is only available to guest accounts';
  end if;

  -- Reset the guest wallet and car preferences.
  update public.profiles
  set speed_bucks = 0,
      selected_tire_id = 'soft',
      car_color_id = 'red',
      racer_name = 'Guest Racer'
  where user_id = current_user_id
  returning * into current_profile;

  if current_profile.user_id is null then
    raise exception 'Profile not found';
  end if;

  -- Guests return to the default soft tire.
  delete from public.user_tires
  where user_id = current_user_id
    and tire_id <> 'soft';

  insert into public.user_tires (user_id, tire_id)
  values (current_user_id, 'soft')
  on conflict (user_id, tire_id) do nothing;

  -- Clear guest task/reward progress.
  delete from public.roam_task_rewards
  where user_id = current_user_id;

  delete from public.reward_progress
  where user_id = current_user_id;

  return current_profile;
end;
$$;

grant execute
on function public.reset_guest_session_progress()
to authenticated;
