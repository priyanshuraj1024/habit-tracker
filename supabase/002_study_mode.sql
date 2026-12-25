-- Study mode tables. Run once in Supabase: SQL Editor → New query → paste → Run.
-- (Safe to run again: it only creates what's missing.)

-- a term / semester, e.g. "Winter 2026-27"
create table if not exists public.study_terms (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  name       text not null check (char_length(name) between 1 and 60),
  sort       integer not null default 0,
  archived   boolean not null default false,
  created_at timestamptz not null default now()
);

-- a subject inside a term; exams and modules live in `data`:
-- { exams: [{id, name, date, max, score}], modules: [{id, name, done}] }
create table if not exists public.study_subjects (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  term_id    uuid not null references public.study_terms on delete cascade,
  name       text not null check (char_length(name) between 1 and 80),
  code       text,
  color      text not null default '#2f63d6',
  credits    numeric,
  sort       integer not null default 0,
  data       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists study_subjects_user_idx on public.study_subjects (user_id);

-- minutes studied per subject per day
create table if not exists public.study_log (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  subject_id uuid not null references public.study_subjects on delete cascade,
  day        date not null,
  minutes    integer not null check (minutes between 1 and 1440),
  primary key (subject_id, day)
);
create index if not exists study_log_user_idx on public.study_log (user_id, day);

grant select, insert, update, delete on public.study_terms, public.study_subjects, public.study_log to authenticated;

alter table public.study_terms    enable row level security;
alter table public.study_subjects enable row level security;
alter table public.study_log      enable row level security;

drop policy if exists "own terms"    on public.study_terms;
drop policy if exists "own subjects" on public.study_subjects;
drop policy if exists "own log"      on public.study_log;

create policy "own terms" on public.study_terms for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own subjects" on public.study_subjects for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.study_terms t where t.id = term_id and t.user_id = auth.uid()));
create policy "own log" on public.study_log for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.study_subjects s where s.id = subject_id and s.user_id = auth.uid()));
