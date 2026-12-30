-- ASahaay demo: thumbs up/down feedback on chat answers.
-- Visitors may only ADD feedback. Nobody using the public key can read, change or delete it.
-- Safe to run more than once in the Supabase SQL Editor.

-- 1. The table
create table if not exists public.answer_feedback (
  id           uuid        primary key default gen_random_uuid(),
  user_message text        not null check (char_length(user_message) between 1 and 300),
  faq_id       bigint,                       -- which FAQ answered (null = greeting/fallback reply)
  answer       text        not null check (char_length(answer) between 1 and 1000),
  helpful      boolean     not null,         -- true = thumbs up, false = thumbs down
  created_at   timestamptz not null default now()
);

-- 2. Row Level Security on: blocked for the public unless a policy allows it.
alter table public.answer_feedback enable row level security;

-- 3. Public roles may insert only. No select, update or delete.
revoke all on public.answer_feedback from anon, authenticated;
grant insert on public.answer_feedback to anon, authenticated;

-- 4. The only policy: anyone may add a feedback row.
drop policy if exists "Public can add feedback" on public.answer_feedback;
create policy "Public can add feedback"
  on public.answer_feedback
  for insert
  to anon, authenticated
  with check (true);
