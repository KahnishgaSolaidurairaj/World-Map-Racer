drop policy if exists "Lobby members can receive lobby chat" on realtime.messages;
drop policy if exists "Lobby members can send lobby chat" on realtime.messages;
drop policy if exists "Friends can receive direct messages" on realtime.messages;
drop policy if exists "Friends can send direct messages" on realtime.messages;

create or replace function public.is_race_lobby_chat_member(topic text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.race_lobby_players as player
    where player.lobby_id::text = split_part(topic, ':', 2)
      and player.user_id = auth.uid()
  );
$$;

create or replace function public.is_friend_dm_member(topic text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.friendships as friendship
    where friendship.status = 'accepted'
      and (friendship.requester_id = auth.uid() or friendship.addressee_id = auth.uid())
      and topic =
        'dm:' ||
        least(friendship.requester_id::text, friendship.addressee_id::text) ||
        ':' ||
        greatest(friendship.requester_id::text, friendship.addressee_id::text)
  );
$$;

revoke all on function public.is_race_lobby_chat_member(text) from public, anon;
revoke all on function public.is_friend_dm_member(text) from public, anon;
grant execute on function public.is_race_lobby_chat_member(text) to authenticated;
grant execute on function public.is_friend_dm_member(text) to authenticated;

create policy "Lobby members can receive lobby chat"
on realtime.messages
for select
to authenticated
using (
  split_part(realtime.topic(), ':', 1) = 'lobby-chat'
  and public.is_race_lobby_chat_member(realtime.topic())
);

create policy "Lobby members can send lobby chat"
on realtime.messages
for insert
to authenticated
with check (
  split_part(realtime.topic(), ':', 1) = 'lobby-chat'
  and public.is_race_lobby_chat_member(realtime.topic())
);

create policy "Friends can receive direct messages"
on realtime.messages
for select
to authenticated
using (
  split_part(realtime.topic(), ':', 1) = 'dm'
  and public.is_friend_dm_member(realtime.topic())
);

create policy "Friends can send direct messages"
on realtime.messages
for insert
to authenticated
with check (
  split_part(realtime.topic(), ':', 1) = 'dm'
  and public.is_friend_dm_member(realtime.topic())
);
