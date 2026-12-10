-- Skrinja – celotna shema baze (Supabase / PostgreSQL 15+).
-- Zaženi enkrat: Supabase → SQL Editor → New query → prilepi → Run.
--
-- Vsaka tabela ima stolpec user_id; pravila RLS dovolijo branje in pisanje le lastniku vrstice.
-- ID-ji so besedilni ID-ji aplikacije (npr. »c-hrana«), zato je primarni ključ (user_id, id).
-- Vsi zneski so cela števila v centih (ADR-05); negativen znesek pomeni odliv.

-- ---------- Profil in nastavitve ----------
create table if not exists public.profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  name text not null default '',
  ai_enabled boolean not null default true,
  monthly_summary boolean not null default true,
  -- Dvofaktorska prijava (TOTP, RFC 6238); rezervne kode le kot SHA-256.
  totp_secret text,
  totp_backup_hashes text[] not null default '{}',
  totp_enabled_at timestamptz,
  -- Obvestila
  notify_enabled boolean not null default true,
  notify_channel text not null default 'webpush' check (notify_channel in ('webpush', 'ntfy')),
  ntfy_url text not null default '',
  notify_overspent boolean not null default true,
  notify_large boolean not null default true,
  notify_subscription boolean not null default true,
  notify_private boolean not null default false,
  large_threshold bigint not null default 10000 check (large_threshold >= 0),
  updated_at timestamptz not null default now()
);

-- ---------- Računi ----------
create table if not exists public.accounts (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  position int not null default 0,
  name text not null,
  type text not null check (type in ('tekoci', 'gotovina', 'prihranki', 'kartica')),
  iban text,
  start_balance bigint not null default 0,
  start_date date not null,
  primary key (user_id, id)
);

-- ---------- Skupine kategorij in kategorije ----------
create table if not exists public.category_groups (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  position int not null default 0,
  name text not null,
  primary key (user_id, id)
);

create table if not exists public.categories (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  position int not null default 0,
  group_id text not null,
  name text not null,
  hidden boolean not null default false,
  goal_amount bigint check (goal_amount is null or goal_amount > 0),
  goal_by text check (goal_by is null or goal_by ~ '^\d{4}-\d{2}$'),
  primary key (user_id, id),
  foreign key (user_id, group_id) references public.category_groups (user_id, id) on delete cascade
);

-- ---------- Transakcije in razdelitve ----------
create table if not exists public.transactions (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  account_id text not null,
  date date not null,
  amount bigint not null,
  payee text not null default '',
  memo text not null default '',
  status text not null default 'potrjena' check (status in ('nova', 'potrjena')),
  source text not null default 'rocno' check (source in ('rocno', 'csv')),
  external_id text, -- zgoščena vrstica CSV, prepreči podvojen uvoz
  transfer_id text, -- povezana transakcija pri prenosu med računi
  manual_category boolean not null default false,
  suggested_category_id text,
  receipt_text text,
  receipt_image text,
  receipt_time timestamptz,
  primary key (user_id, id),
  foreign key (user_id, account_id) references public.accounts (user_id, id) on delete cascade
);
create unique index if not exists transactions_external_id on public.transactions (user_id, external_id) where external_id is not null;
create index if not exists transactions_date on public.transactions (user_id, date);

-- Razdelitev transakcije po kategorijah. Prejemki gredo v »Še za razporeditev« (is_income).
create table if not exists public.transaction_splits (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  transaction_id text not null,
  position int not null,
  category_id text,
  is_income boolean not null default false,
  amount bigint not null,
  primary key (user_id, transaction_id, position),
  foreign key (user_id, transaction_id) references public.transactions (user_id, id) on delete cascade,
  foreign key (user_id, category_id) references public.categories (user_id, id) on delete set null (category_id),
  check (not (is_income and category_id is not null))
);

-- ---------- Proračun: dodeljeno po mesecih ----------
create table if not exists public.budget_assignments (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  category_id text not null,
  amount bigint not null,
  primary key (user_id, month, category_id),
  foreign key (user_id, category_id) references public.categories (user_id, id) on delete cascade
);

-- ---------- Pravila za razvrščanje ----------
create table if not exists public.rules (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  position int not null default 0,
  field text not null check (field in ('payee', 'memo')),
  op text not null check (op in ('vsebuje', 'je', 'zacne')),
  value text not null,
  category_id text,
  is_income boolean not null default false,
  primary key (user_id, id),
  foreign key (user_id, category_id) references public.categories (user_id, id) on delete cascade,
  check (is_income <> (category_id is not null))
);

-- ---------- AI pomočnik ----------
create table if not exists public.conversations (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  title text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  primary key (user_id, id)
);

create table if not exists public.chat_messages (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  conversation_id text not null,
  position int not null default 0,
  role text not null check (role in ('uporabnik', 'pomocnik')),
  text text not null,
  created_at timestamptz not null,
  tools jsonb, -- klicana orodja in povzetki
  tx_ids text[], -- upoštevane transakcije
  action jsonb, -- predlagano dejanje (prenos ali transakcija) s stanjem potrditve
  primary key (user_id, id),
  foreign key (user_id, conversation_id) references public.conversations (user_id, id) on delete cascade
);

create table if not exists public.action_log (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  time timestamptz not null,
  label text not null,
  action_id text not null,
  undone boolean not null default false,
  primary key (user_id, id)
);

-- ---------- Naročnine in obvestila ----------
create table if not exists public.subscription_decisions (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  payee_key text not null,
  decision text not null check (decision in ('potrjena', 'zavrnjena')),
  primary key (user_id, payee_key)
);

create table if not exists public.notifications (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  key text not null,
  type text not null check (type in ('prekoracitev', 'velika', 'narocnina')),
  time timestamptz not null,
  title text not null,
  body text not null,
  channel text not null check (channel in ('webpush', 'ntfy', 'aplikacija')),
  read boolean not null default false,
  primary key (user_id, id)
);

-- ---------- Varnost: vsak uporabnik vidi in spreminja le svoje vrstice ----------
do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'accounts', 'category_groups', 'categories', 'transactions', 'transaction_splits',
    'budget_assignments', 'rules', 'conversations', 'chat_messages', 'action_log',
    'subscription_decisions', 'notifications'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "lastnik" on public.%I', t);
    execute format(
      'create policy "lastnik" on public.%I for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)',
      t
    );
  end loop;
end $$;

-- ---------- Povezave z bankami (PSD2 prek Enable Banking ali GoCardless) ----------
-- Zaženi tudi samostojno, če je osnovna shema že nameščena.
create table if not exists public.bank_connections (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  provider text not null check (provider in ('enable', 'gocardless')),
  bank_name text not null,
  bank_id text not null, -- ime banke (Enable Banking) ali ID ustanove (GoCardless)
  status text not null default 'caka' check (status in ('caka', 'aktivna', 'potekla', 'napaka')),
  ref text, -- session_id (Enable Banking) ali ID zahtevka (GoCardless); brez ključa aplikacije ni uporaben
  valid_until timestamptz,
  last_sync timestamptz,
  last_error text,
  accounts jsonb not null default '[]', -- [{remoteId, accountId, iban, name}]
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.bank_connections enable row level security;
drop policy if exists "lastnik" on public.bank_connections;
create policy "lastnik" on public.bank_connections for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Transakcije iz banke
alter table public.transactions drop constraint if exists transactions_source_check;
alter table public.transactions add constraint transactions_source_check check (source in ('rocno', 'csv', 'banka'));

notify pgrst, 'reload schema';
