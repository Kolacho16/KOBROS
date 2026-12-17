-- Ejecuta este archivo una sola vez en Supabase > SQL Editor.
create table if not exists public.kobros_backups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) <= 90),
  content text not null,
  created_at timestamptz not null default now()
);

alter table public.kobros_backups enable row level security;

drop policy if exists "Users can read their own backups" on public.kobros_backups;
create policy "Users can read their own backups"
on public.kobros_backups for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can create their own backups" on public.kobros_backups;
create policy "Users can create their own backups"
on public.kobros_backups for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own backups" on public.kobros_backups;
create policy "Users can delete their own backups"
on public.kobros_backups for delete
to authenticated
using (auth.uid() = user_id);

-- No se concede acceso público ni se usa la clave service_role en la aplicación.