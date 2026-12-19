-- KOBROS: acceso Premium permanente para el administrador principal.
-- Ejecutar una sola vez en Supabase SQL Editor del proyecto conectado a KOBROS.

-- Registrar al administrador principal si su cuenta ya existe en Supabase Auth.
insert into public.kobros_admins(user_id)
select id
from auth.users
where lower(email)=lower('akiriguya@gmail.com')
on conflict(user_id) do nothing;

-- Función de servidor: el administrador siempre tiene Premium;
-- los demás usuarios solo mientras su suscripción esté activa y no vencida.
create or replace function public.kobros_has_premium()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    exists (
      select 1
      from public.kobros_admins a
      where a.user_id = auth.uid()
    )
    or exists (
      select 1
      from public.kobros_premium_subscriptions s
      where s.user_id = auth.uid()
        and s.status = 'active'
        and s.expires_at > now()
    );
$$;

revoke all on function public.kobros_has_premium() from public, anon;
grant execute on function public.kobros_has_premium() to authenticated;

-- Confirmar que la cuenta administradora está registrada.
-- Debe devolver true al iniciar sesión con akiriguya@gmail.com.
