-- Study Room (2026-12-01): members read their own PDFs (reviewers, notes) inside the app.
-- The PDF itself stays on her device (IndexedDB), never in Supabase: no storage limit, no copyrighted files on
-- the server, and it opens offline. Only what she has read is kept here, so every device shows the same progress.
--
-- study_files: one row per PDF she added. The same PDF on another device is found by its fingerprint
--   (pdf.js reads it from the file), so adding it again there brings her progress back.
--   parts (jsonb): the chapters, from the PDF's bookmarks, or every 10 pages when it has none:
--     [{ "title": "Ch 1 Immunology", "start": 1, "end": 18 }, ...]   (pages are 1-based, end included)
--   pages_read: the pages she has really read (a page counts after a few seconds on screen).
-- study_sessions: one row per sitting (Open the file ... Finish), for the session report and, later, the streak.
--
-- Both: her own rows only (RLS), plus the "approved members only" lock from 0033.
-- mark_pages_read() adds pages to pages_read without losing pages saved from another device at the same time.
-- Safe to run more than once.

create table if not exists study_files (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  fingerprint     text not null check (length(fingerprint) between 1 and 200),
  name            text not null check (length(name) between 1 and 200),
  subject         text not null check (subject in ('CC', 'MICRO', 'HEMA', 'BBIS', 'CM', 'HTMLE', 'MIXED')),
  page_count      int  not null check (page_count between 1 and 10000),
  parts           jsonb not null default '[]'::jsonb check (jsonb_typeof(parts) = 'array'),
  pages_read      int[] not null default '{}',
  last_page       int  not null default 1 check (last_page >= 1),
  reading_seconds int  not null default 0 check (reading_seconds >= 0),
  created_at      timestamptz not null default now(),
  last_read_at    timestamptz,
  unique (owner_id, fingerprint)
);

create table if not exists study_sessions (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  file_id     uuid not null references study_files(id) on delete cascade,
  started_at  timestamptz not null,
  ended_at    timestamptz not null,
  seconds     int not null check (seconds between 0 and 86400),
  first_page  int not null check (first_page >= 1),
  last_page   int not null check (last_page >= 1),
  pages_read  int not null default 0 check (pages_read >= 0),  -- pages read for the first time in this sitting
  created_at  timestamptz not null default now()
);

create index if not exists study_files_owner_idx on study_files(owner_id);
create index if not exists study_sessions_owner_idx on study_sessions(owner_id, ended_at desc);
create index if not exists study_sessions_file_idx on study_sessions(file_id);

alter table study_files enable row level security;
alter table study_sessions enable row level security;

drop policy if exists own_study_files on study_files;
create policy own_study_files on study_files for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists own_study_sessions on study_sessions;
create policy own_study_sessions on study_sessions for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- The same lock as every other table (0033): only approved members.
drop policy if exists "approved members only" on study_files;
create policy "approved members only" on study_files as restrictive for all to authenticated
  using ((select public.is_approved())) with check ((select public.is_approved()));
drop policy if exists "approved members only" on study_sessions;
create policy "approved members only" on study_sessions as restrictive for all to authenticated
  using ((select public.is_approved())) with check ((select public.is_approved()));

-- Adds pages to what she has read (merged, sorted, no repeats), moves her place in the book, and adds reading time.
-- Runs as her (security invoker), so RLS still decides which file she may change.
create or replace function public.mark_pages_read(p_file uuid, p_pages int[], p_last_page int, p_seconds int)
returns void
language sql
security invoker
set search_path = public
as $$
  update study_files f
  set pages_read = (
        select coalesce(array_agg(distinct p order by p), '{}')
        from unnest(f.pages_read || coalesce(p_pages, '{}')) as p
        where p between 1 and f.page_count
      ),
      last_page = least(greatest(coalesce(p_last_page, f.last_page), 1), f.page_count),
      reading_seconds = f.reading_seconds + least(greatest(coalesce(p_seconds, 0), 0), 86400),
      last_read_at = now()
  where f.id = p_file;
$$;

revoke all on function public.mark_pages_read(uuid, int[], int, int) from public, anon;
grant execute on function public.mark_pages_read(uuid, int[], int, int) to authenticated;
