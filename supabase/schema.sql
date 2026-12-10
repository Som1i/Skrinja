-- Skrinja: podatki vsakega uporabnika v eni vrstici (JSON), zaščiteni z RLS.
-- Zaženi enkrat v Supabase: SQL Editor → New query → Run.

create table if not exists public.budgets (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.budgets enable row level security;

create policy "Uporabnik bere svoje podatke" on public.budgets
  for select using (auth.uid() = user_id);
create policy "Uporabnik ustvari svoje podatke" on public.budgets
  for insert with check (auth.uid() = user_id);
create policy "Uporabnik posodobi svoje podatke" on public.budgets
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Uporabnik izbriše svoje podatke" on public.budgets
  for delete using (auth.uid() = user_id);
