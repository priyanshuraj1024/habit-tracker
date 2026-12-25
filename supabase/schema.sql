-- Habit tracker database
-- Run this once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
-- Every table is private per user: Row Level Security only lets you read and write your own rows.

-- ---------- settings (one row per user: theme, fonts, lock, etc.) ----------
create table if not exists public.settings (
  user_id    uuid primary key default auth.uid() references auth.users on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ---------- habits ----------
create table if not exists public.habits (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  name        text not null check (char_length(name) between 1 and 60),
  color       text not null default '#d6403a',
  kind        text not null default 'check' check (kind in ('check','count','time')),
  goal        numeric,                 -- for count/time habits: e.g. 8 (glasses) or 120 (minutes)
  unit        text,                    -- e.g. 'glasses', 'min'
  per_week    smallint not null default 0 check (per_week between 0 and 7), -- 0 = every day
  sort        integer not null default 0,
  archived    boolean not null default false,
  created_on  date not null default current_date,
  created_at  timestamptz not null default now()
);
create index if not exists habits_user_idx on public.habits (user_id);

-- ---------- entries (one row per habit per day that has something marked) ----------
create table if not exists public.entries (
  user_id   uuid not null default auth.uid() references auth.users on delete cascade,
  habit_id  uuid not null references public.habits on delete cascade,
  day       date not null,
  status    smallint not null default 1 check (status in (1,2)),  -- 1 = done, 2 = rest day
  amount    numeric,                                              -- for count/time habits
  updated_at timestamptz not null default now(),
  primary key (habit_id, day)
);
create index if not exists entries_user_day_idx on public.entries (user_id, day);

-- ---------- day notes ("skipped, exam tomorrow") ----------
create table if not exists public.day_notes (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day     date not null,
  note    text not null check (char_length(note) <= 280),
  primary key (user_id, day)
);

-- ---------- let signed-in users reach these tables through the API ----------
-- (the Row Level Security rules below still limit each user to their own rows)
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.settings, public.habits, public.entries, public.day_notes to authenticated;

-- ---------- Row Level Security ----------
alter table public.settings  enable row level security;
alter table public.habits    enable row level security;
alter table public.entries   enable row level security;
alter table public.day_notes enable row level security;

drop policy if exists "own settings"  on public.settings;
drop policy if exists "own habits"    on public.habits;
drop policy if exists "own entries"   on public.entries;
drop policy if exists "own day notes" on public.day_notes;

create policy "own settings"  on public.settings  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own habits"    on public.habits    for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own day notes" on public.day_notes for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
-- an entry must belong to you AND point at one of your own habits
create policy "own entries"   on public.entries   for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.habits h where h.id = habit_id and h.user_id = auth.uid()));
