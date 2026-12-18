-- KOBROS Premium: suscripciones y pagos Wompi.
create extension if not exists pgcrypto;

create table if not exists public.kobros_premium_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reference text not null unique,
  transaction_id text unique,
  amount_in_cents integer not null default 500000,
  currency text not null default 'COP',
  status text not null default 'PENDING' check (status in ('PENDING','APPROVED','DECLINED','VOIDED','ERROR')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.kobros_premium_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'inactive' check (status in ('active','inactive')),
  starts_at timestamptz,
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.kobros_premium_payments enable row level security;
alter table public.kobros_premium_subscriptions enable row level security;
drop policy if exists "kobros premium payments own read" on public.kobros_premium_payments;
create policy "kobros premium payments own read" on public.kobros_premium_payments for select to authenticated using (auth.uid() = user_id);
drop policy if exists "kobros premium subscription own read" on public.kobros_premium_subscriptions;
create policy "kobros premium subscription own read" on public.kobros_premium_subscriptions for select to authenticated using (auth.uid() = user_id);
-- Writes are intentionally server-only via Supabase Edge Functions (service role).
