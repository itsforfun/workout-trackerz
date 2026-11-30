-- Odyr security fixes (v4.0, 2026-11-30), from the whole-app review.
-- Run once in Supabase → SQL Editor → New query → paste → Run. Safe to run again.

-- 1. Crews: a member may only update their own weekly numbers, never which crew they are in.
--    (Before, the "update own row" rule let someone move themselves into any crew whose id they knew,
--    skipping the invite code and the 8-member limit.)
revoke update on public.crew_members from anon, authenticated;
grant update (week_start, week_leagues, week_workouts, updated_at) on public.crew_members to authenticated;

-- 2. Error reports: a report carries your own user id, or none (before, any id could be written).
drop policy if exists "anyone can report an error" on public.error_log;
create policy "anyone can report an error" on public.error_log
    for insert to anon, authenticated
    with check (char_length(coalesce(message, '')) <= 500 and char_length(coalesce(stack, '')) <= 2000
        and (user_id is null or user_id = auth.uid()));

-- 3. Rest alerts on a shared phone: one phone = one push address. When another account turns alerts on, it takes
--    the address over (the old account's reminders stop arriving there). Only the phone itself knows its address.
create or replace function public.claim_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
begin
    if auth.uid() is null then raise exception 'not signed in'; end if;
    if char_length(p_endpoint) > 1000 or char_length(p_p256dh) > 300 or char_length(p_auth) > 300 then raise exception 'too long'; end if;
    delete from public.push_subscriptions where endpoint = p_endpoint and user_id <> auth.uid();
    insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
    values (p_endpoint, auth.uid(), p_p256dh, p_auth)
    on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth;
end $$;
revoke all on function public.claim_push_subscription(text, text, text) from public, anon;
grant execute on function public.claim_push_subscription(text, text, text) to authenticated;
