-- Household finance schema. All data is readable only by emails listed in allowed_users.
-- Writes from the Financy sync use the service role (bypasses RLS).

create table public.allowed_users (
  email text primary key,
  person text not null check (person in ('ishai','noa'))
);

create or replace function public.is_household() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.allowed_users where email = lower(auth.jwt() ->> 'email'));
$$;

create table public.transactions (
  id text primary key,
  source text not null check (source in ('base44','financy','manual')),
  owner text not null check (owner in ('ishai','noa','shared')),
  kind text not null check (kind in ('expense','income')),
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  date date,
  category text not null,
  type text check (type in ('fixed_essential','fixed_luxury','variable_luxury','savings')),
  amount numeric(14,2) not null,
  description text,
  is_transfer boolean not null default false,
  flags text[] not null default '{}',
  review_status text check (review_status in ('open','keep','remove')),
  account_key text,
  external_ref text,           -- Financy referenceId, used for de-duplication
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.transactions (month);
create index on public.transactions (owner, month);
create unique index transactions_external_ref_uq on public.transactions (source, external_ref) where external_ref is not null;

create table public.business_entries (
  id text primary key,
  month text not null,
  kind text not null check (kind in ('income','expense','tax')),
  category text not null,
  amount numeric(14,2) not null
);
create index on public.business_entries (month);

create table public.business_stats (
  month text primary key,
  treatments int not null,
  new_patients int not null
);

create table public.holdings (       -- manually updated balances (pension, gemel, crypto, accounts not in Financy)
  id text primary key,
  owner text not null check (owner in ('ishai','noa','shared')),
  account text not null,
  institution text,
  type text not null,
  as_of text not null,
  amount numeric(14,2) not null,
  monthly_deposit numeric(14,2) not null default 0,
  note text
);

create table public.assets (
  id text primary key,
  kind text not null check (kind in ('real_estate','vehicle')),
  owner text not null,
  name text not null,
  purchase_date date,
  purchase_price numeric(14,2),
  value numeric(14,2) not null,
  debt numeric(14,2) not null default 0,
  monthly_income numeric(14,2) not null default 0,
  as_of text
);

create table public.goals (
  category text primary key,
  amount numeric(14,2) not null,
  period text not null check (period in ('monthly','bimonthly','quarterly','yearly')),
  monthly_equivalent numeric(14,2) not null
);

create table public.live_accounts (  -- refreshed by the Financy sync; no account numbers or national IDs stored
  key text primary key,
  owner text not null,
  provider text not null,
  bank text not null,
  kind text not null check (kind in ('checking','deposit','securities','card','loan')),
  name text not null,
  last4 text,
  currency text not null,
  balance numeric(16,2) not null,
  credit_limit numeric(14,2),
  matures date,
  updated_at timestamptz not null default now()
);

create table public.sync_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text,
  inserted int,
  detail jsonb
);

-- Row level security: household members can read everything, and update review decisions/manual data.
do $$
declare t text;
begin
  foreach t in array array['allowed_users','transactions','business_entries','business_stats','holdings','assets','goals','live_accounts','sync_runs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy household_read on public.%I for select to authenticated using (public.is_household())', t);
  end loop;
  foreach t in array array['transactions','holdings','assets','goals','business_entries','business_stats'] loop
    execute format('create policy household_write on public.%I for all to authenticated using (public.is_household()) with check (public.is_household())', t);
  end loop;
end $$;

revoke execute on function public.is_household() from anon;
