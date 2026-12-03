-- "Send to my devices first": the admin sees a What's new notification exactly as members will, on her own
-- devices only, as many times as she likes, before the one-time Send to everyone (0050).
--
-- Same pipe: send_news_preview() saves the preview and pokes notify-admin; the function claims it in
-- claim_push_jobs ('previews') and sends it to the devices of the admin who asked. Deploy the updated
-- notify-admin with this (Claude deploys it). Run after 0050. Safe to run more than once.

create table if not exists public.news_previews (
  id           bigint generated always as identity primary key,
  title        text not null,
  body         text not null,
  url          text not null,
  requested_by uuid not null references auth.users(id) on delete cascade,
  queued_at    timestamptz not null default now(),
  sent_at      timestamptz
);
alter table public.news_previews enable row level security;
revoke all on public.news_previews from anon, authenticated;

create or replace function public.send_news_preview(p_title text, p_body text, p_url text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Only the admin can do this.'; end if;
  if p_title is null or length(p_title) not between 1 and 80 then raise exception 'Bad title.'; end if;
  if p_body is null or length(p_body) not between 1 and 200 then raise exception 'Bad text.'; end if;
  if p_url is null or p_url !~ '^/[A-Za-z0-9/_?=&-]*$' then raise exception 'Bad page.'; end if;
  if not exists (select 1 from public.push_subscriptions where user_id = auth.uid()) then
    raise exception 'No device of yours has notifications on.';
  end if;
  insert into public.news_previews (title, body, url, requested_by) values (p_title, p_body, p_url, auth.uid());
  perform public.poke_notify_admin();
end;
$$;

-- The Edge Function's jobs: same as 0050, plus 'previews'.
create or replace function public.claim_push_jobs()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_requests jsonb;
  v_tests    jsonb;
  v_subs     jsonb;
  v_news     jsonb;
  v_everyone jsonb;
  v_previews jsonb;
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

  -- Previews (0051): each to the devices of the admin who asked, once.
  with claimed_previews as (
    update public.news_previews p set sent_at = now()
    where p.sent_at is null
    returning p.id, p.title, p.body, p.url, p.requested_by
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'title', c.title, 'body', c.body, 'url', c.url,
           'subscriptions', (
             select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
             from public.push_subscriptions s where s.user_id = c.requested_by
           )
         )), '[]'::jsonb)
  into v_previews from claimed_previews c;

  return jsonb_build_object('requests', v_requests, 'tests', v_tests, 'subscriptions', v_subs,
                            'news', v_news, 'everyone', coalesce(v_everyone, '[]'::jsonb), 'previews', v_previews);
end;
$$;

revoke all on function public.send_news_preview(text, text, text) from public, anon;
grant execute on function public.send_news_preview(text, text, text) to authenticated;
revoke all on function public.claim_push_jobs() from public, anon, authenticated;
grant execute on function public.claim_push_jobs() to service_role;

notify pgrst, 'reload schema';
