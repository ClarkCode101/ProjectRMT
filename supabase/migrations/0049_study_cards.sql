-- Study Room cards (2026-12-01): flashcards she makes from what she reads. She selects a sentence in her PDF,
-- hides the key words (a "cloze" card), and it comes back for spaced review (FSRS, like Flashcards).
-- Apart from the question bank: these cards aren't multiple choice, so they don't touch the bank's scores.
--
-- study_cards: one row per card.
--   page, quote: where it came from (the page, and the sentence she selected; null for a typed card)
--   front, back: what the card shows (front with blanks, back with the answer)
--   rects (jsonb): where the sentence sits on the page, for the yellow mark: [[x, y, w, h], ...] as shares of
--     the page's width and height (0–1), so it fits any screen size. '[]' for a typed card.
--   due ... last_review: the FSRS schedule, the same fields as review_states.
-- Her own rows only (RLS), plus the "approved members only" lock from 0033. Removing a PDF removes its cards.
-- Safe to run more than once.

create table if not exists study_cards (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  file_id         uuid not null references study_files(id) on delete cascade,
  page            int  not null check (page >= 1),
  quote           text check (quote is null or length(quote) <= 2000),
  front           text not null check (length(front) between 1 and 2000),
  back            text not null check (length(back) between 1 and 2000),
  rects           jsonb not null default '[]'::jsonb check (jsonb_typeof(rects) = 'array'),
  due             timestamptz not null default now(),
  stability       double precision,
  difficulty      double precision,
  elapsed_days    int,
  scheduled_days  int,
  reps            int,
  lapses          int,
  state           int,
  last_review     timestamptz,
  created_at      timestamptz not null default now()
);

create index if not exists study_cards_owner_due_idx on study_cards(owner_id, due);
create index if not exists study_cards_file_idx on study_cards(file_id, page);

alter table study_cards enable row level security;

drop policy if exists own_study_cards on study_cards;
create policy own_study_cards on study_cards for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists "approved members only" on study_cards;
create policy "approved members only" on study_cards as restrictive for all to authenticated
  using ((select public.is_approved())) with check ((select public.is_approved()));
