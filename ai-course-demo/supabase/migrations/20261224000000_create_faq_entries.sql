-- ASahaay demo: FAQ entries table.
-- All rows below are fictional demo data.
-- Safe to run more than once in the Supabase SQL Editor.

-- 1. The table
create table if not exists public.faq_entries (
  id           bigint generated always as identity primary key,
  question     text        not null,
  answer       text        not null,
  is_published boolean     not null default false,
  created_at   timestamptz not null default now()
);

-- 2. Turn on Row Level Security: with RLS on, nobody using the public
--    (publishable/anon) key can see or change any row unless a policy allows it.
alter table public.faq_entries enable row level security;

-- 3. Table permissions for the public roles: read only, never write.
grant select on public.faq_entries to anon, authenticated;
revoke insert, update, delete, truncate on public.faq_entries from anon, authenticated;

-- 4. The only policy: anyone may read rows that are published.
--    There are no insert/update/delete policies, so those are denied.
drop policy if exists "Public can read published FAQs" on public.faq_entries;
create policy "Public can read published FAQs"
  on public.faq_entries
  for select
  to anon, authenticated
  using (is_published = true);

-- 5. Three fictional FAQ rows (only added if the table is empty).
insert into public.faq_entries (question, answer, is_published)
select v.question, v.answer, v.is_published
from (values
  ('Where is my order?',
   'Orders usually arrive in 3-5 business days. Track yours with the order number from your confirmation email (e.g. DEMO-1042).',
   true),
  ('How do I return an item?',
   'You can return most items within 30 days. Start a return from ''My Orders'' and print the prepaid label.',
   true),
  ('When will I get my refund?',
   'Refunds are issued to the original payment method within 5-7 business days after we receive the return.',
   true)
) as v(question, answer, is_published)
where not exists (select 1 from public.faq_entries);
