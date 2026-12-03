-- Notifications for every member: "New: Study Room" when the owner sends a What's new (PROJECT_PLAN.md §19).
--
-- Builds on 0040 (the admin's "New access request" notifications), same pieces:
--   - any approved member can now turn notifications on for a device (Settings, or "Notify me" in What's new);
--   - the admin taps "Send notification" next to a What's new entry -> queue_news_push() saves it and pokes
--     the Edge Function notify-admin -> the function claims it (claim_push_jobs) and sends it to every member's device.
--
-- Safety (same as 0040): the poke carries nothing; only the admin can queue news; each entry is sent once
-- (news_pushes.news_id is the key); push_subscriptions and news_pushes have no policies, so nobody reads them
-- directly; only the server's own key gets the device list.
--
-- Deploy the updated notify-admin function BEFORE sending the first news (the old one would mark it sent
-- without sending it). Run after 0049. Safe to run more than once.

-- ---------- 1. What was sent ----------
create table if not exists public.news_pushes (
  news_id   text primary key,          -- the What's new id (src/lib/whatsNew.ts)
  title     text not null,
  body      text not null,
  url       text not null,             -- a page of the app, e.g. /study
  devices   int  not null default 0,   -- how many devices had notifications on when it was queued
  queued_at timestamptz not null default now(),
  sent_at   timestamptz                -- set when the function picks it up
);
alter table public.news_pushes enable row level security;
revoke all on public.news_pushes from anon, authenticated;

-- ---------- 2. Any approved member can turn notifications on (0040: admin only) ----------
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_approved() then raise exception 'Only members can turn on notifications.'; end if;
  -- Only real push services, so the server never sends requests anywhere else.
  if p_endpoint is null or p_endpoint !~ '^https://[^/]+\.(push\.apple\.com|googleapis\.com|mozilla\.com|windows\.com|mozaws\.net)/' then
    raise exception 'Unknown push service.';
  end if;
  if length(p_endpoint) > 1000 or length(p_p256dh) > 200 or length(p_auth) > 100 then
    raise exception 'Subscription too long.';
  end if;

  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;

-- ---------- 3. The admin sends a What's new ----------
-- How many devices of approved members have notifications on.
create or replace function public.member_push_devices()
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int
  from public.push_subscriptions s
  join public.members m on m.user_id = s.user_id
  where m.status = 'approved';
$$;

-- Queue one What's new for every member's device, once. Returns how many devices it goes to.
create or replace function public.queue_news_push(p_news_id text, p_title text, p_body text, p_url text)
returns int language plpgsql volatile security definer set search_path = '' as $$
declare
  v_devices int;
begin
  if not public.is_admin() then raise exception 'Only the admin can do this.'; end if;
  if p_news_id is null or length(p_news_id) not between 1 and 60 then raise exception 'Bad id.'; end if;
  if p_title is null or length(p_title) not between 1 and 80 then raise exception 'Bad title.'; end if;
  if p_body is null or length(p_body) not between 1 and 200 then raise exception 'Bad text.'; end if;
  -- A page of this app only (the service worker also refuses anything else).
  if p_url is null or p_url !~ '^/[A-Za-z0-9/_?=&-]*$' then raise exception 'Bad page.'; end if;

  v_devices := public.member_push_devices();
  insert into public.news_pushes (news_id, title, body, url, devices)
  values (p_news_id, p_title, p_body, p_url, v_devices)
  on conflict (news_id) do nothing;
  if not found then raise exception 'Already sent.'; end if;

  perform public.poke_notify_admin();
  return v_devices;
end;
$$;

-- For the admin's What's new list: devices that would get it, and what was already sent.
create or replace function public.news_push_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only the admin can do this.'; end if;
  return jsonb_build_object(
    'devices', public.member_push_devices(),
    'sent', coalesce((select jsonb_agg(jsonb_build_object('id', news_id, 'at', queued_at, 'devices', devices)) from public.news_pushes), '[]'::jsonb)
  );
end;
$$;

-- ---------- 4. The Edge Function's jobs, now with news (same as 0040, plus 'news' and 'everyone') ----------
create or replace function public.claim_push_jobs()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_requests jsonb;
  v_tests    jsonb;
  v_subs     jsonb;
  v_news     jsonb;
  v_everyone jsonb;
begin
  with claimed as (
    update public.members m set notified_at = now()
    where m.status = 'pending' and m.notified_at is null
    returning m.user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', u.id,
           'email', u.email,
           'name', coalesce(
             nullif(trim(u.raw_user_meta_data ->> 'first_name'), ''),
             nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
             nullif(trim(u.raw_user_meta_data ->> 'name'), '')
           )
         )), '[]'::jsonb)
  into v_requests
  from claimed c join auth.users u on u.id = c.user_id;

  with tested as (
    update public.push_subscriptions s set test_requested_at = null
    where s.test_requested_at is not null
    returning s.endpoint
  )
  select coalesce(jsonb_agg(endpoint), '[]'::jsonb) into v_tests from tested;

  -- Access requests: only phones of accounts that are still admins.
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
  into v_subs
  from public.push_subscriptions s
  join public.members m on m.user_id = s.user_id
  where m.is_admin and m.status = 'approved';

  -- News: each queued one once.
  with claimed_news as (
    update public.news_pushes n set sent_at = now()
    where n.sent_at is null
    returning n.news_id, n.title, n.body, n.url
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', news_id, 'title', title, 'body', body, 'url', url)), '[]'::jsonb)
  into v_news from claimed_news;

  -- News goes to every approved member's devices (only looked up when there is news).
  if jsonb_array_length(v_news) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
    into v_everyone
    from public.push_subscriptions s
    join public.members m on m.user_id = s.user_id
    where m.status = 'approved';
  end if;

  return jsonb_build_object('requests', v_requests, 'tests', v_tests, 'subscriptions', v_subs,
                            'news', v_news, 'everyone', coalesce(v_everyone, '[]'::jsonb));
end;
$$;

-- ---------- 5. Who may call what ----------
revoke all on function public.member_push_devices() from public, anon, authenticated;
revoke all on function public.queue_news_push(text, text, text, text) from public, anon;
revoke all on function public.news_push_status() from public, anon;
revoke all on function public.claim_push_jobs() from public, anon, authenticated;
grant execute on function public.queue_news_push(text, text, text, text) to authenticated;
grant execute on function public.news_push_status() to authenticated;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
grant execute on function public.claim_push_jobs() to service_role;

notify pgrst, 'reload schema';
