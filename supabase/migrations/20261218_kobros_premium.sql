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


-- Atomic, idempotent Wompi event processing. A duplicate event cannot add
-- another 30 days, and a failed subscription write rolls back the payment claim.
create or replace function public.apply_kobros_wompi_event(
  p_reference text,
  p_transaction_id text,
  p_status text,
  p_amount_in_cents bigint,
  p_currency text
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.kobros_premium_payments%rowtype;
  v_now timestamptz := now();
  v_start timestamptz;
  v_expiry timestamptz;
begin
  select * into v_payment
  from public.kobros_premium_payments
  where reference = p_reference
  for update;

  if not found then
    raise exception 'Unknown Wompi payment reference';
  end if;

  if v_payment.amount_in_cents <> p_amount_in_cents
     or v_payment.currency <> p_currency
     or p_currency <> 'COP' then
    raise exception 'Wompi amount or currency mismatch';
  end if;

  if p_status not in ('APPROVED','DECLINED','VOIDED','ERROR','PENDING') then
    raise exception 'Unsupported Wompi transaction status';
  end if;

  if v_payment.status = 'APPROVED' then
    return true;
  end if;

  update public.kobros_premium_payments
  set status = p_status, transaction_id = p_transaction_id, updated_at = v_now
  where id = v_payment.id;

  if p_status = 'APPROVED' then
    select expires_at into v_expiry
    from public.kobros_premium_subscriptions
    where user_id = v_payment.user_id
    for update;

    v_start := greatest(coalesce(v_expiry, v_now), v_now);

    insert into public.kobros_premium_subscriptions
      (user_id, status, starts_at, expires_at, updated_at)
    values
      (v_payment.user_id, 'active', v_start, v_start + interval '30 days', v_now)
    on conflict (user_id) do update set
      status = 'active',
      starts_at = excluded.starts_at,
      expires_at = excluded.expires_at,
      updated_at = excluded.updated_at;
  end if;

  return true;
end;
$$;

revoke all on function public.apply_kobros_wompi_event(text,text,text,bigint,text) from public, anon, authenticated;
grant execute on function public.apply_kobros_wompi_event(text,text,text,bigint,text) to service_role;
