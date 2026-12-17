-- KOBROS: ejecuta este SQL en Supabase > SQL Editor.
create table if not exists public.kobros_records (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check (kind in ('cliente','prestamo','pago')),
 data jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists kobros_records_user_kind_idx on public.kobros_records(user_id,kind);
alter table public.kobros_records enable row level security;
drop policy if exists "kobros_records_select_own" on public.kobros_records;
create policy "kobros_records_select_own" on public.kobros_records for select to authenticated using (auth.uid()=user_id);
drop policy if exists "kobros_records_insert_own" on public.kobros_records;
create policy "kobros_records_insert_own" on public.kobros_records for insert to authenticated with check (auth.uid()=user_id);
drop policy if exists "kobros_records_update_own" on public.kobros_records;
create policy "kobros_records_update_own" on public.kobros_records for update to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
drop policy if exists "kobros_records_delete_own" on public.kobros_records;
create policy "kobros_records_delete_own" on public.kobros_records for delete to authenticated using (auth.uid()=user_id);
