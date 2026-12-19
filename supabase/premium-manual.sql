-- KOBROS Premium manual: ejecutar una sola vez en Supabase SQL Editor.
create table if not exists public.kobros_premium_subscriptions (
 user_id uuid primary key references auth.users(id) on delete cascade,
 status text not null default 'inactive' check (status in ('active','inactive','expired')),
 starts_at timestamptz,
 expires_at timestamptz,
 updated_at timestamptz not null default now()
);
alter table public.kobros_premium_subscriptions enable row level security;
drop policy if exists kobros_premium_subscriptions_select_own on public.kobros_premium_subscriptions;
create policy kobros_premium_subscriptions_select_own on public.kobros_premium_subscriptions for select to authenticated using (auth.uid()=user_id);

create table if not exists public.kobros_premium_requests (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 amount integer not null default 5000 check (amount=5000),
 status text not null default 'pending' check (status in ('pending','approved','rejected')),
 created_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id)
);
create index if not exists kobros_premium_requests_status_created_idx on public.kobros_premium_requests(status,created_at desc);
alter table public.kobros_premium_requests enable row level security;
drop policy if exists kobros_premium_requests_select_own on public.kobros_premium_requests;
create policy kobros_premium_requests_select_own on public.kobros_premium_requests for select to authenticated using (auth.uid()=user_id);
drop policy if exists kobros_premium_requests_insert_own on public.kobros_premium_requests;
create policy kobros_premium_requests_insert_own on public.kobros_premium_requests for insert to authenticated with check (auth.uid()=user_id and status='pending');

create table if not exists public.kobros_admins (
 user_id uuid primary key references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
alter table public.kobros_admins enable row level security;

create or replace function public.kobros_is_admin()
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.kobros_admins where user_id=auth.uid()); $$;

create or replace function public.kobros_request_premium()
returns uuid language plpgsql security definer set search_path=public
as $$
declare v_id uuid;
begin
 if auth.uid() is null then raise exception 'Debes iniciar sesión.'; end if;
 select id into v_id from public.kobros_premium_requests
 where user_id=auth.uid() and status='pending'
 order by created_at desc limit 1;
 if v_id is null then
  insert into public.kobros_premium_requests(user_id) values(auth.uid()) returning id into v_id;
 end if;
 return v_id;
end; $$;

create or replace function public.kobros_admin_list_requests()
returns table(request_id uuid,user_id uuid,email text,status text,created_at timestamptz,subscription_status text,expires_at timestamptz)
language plpgsql security definer set search_path=public
as $$
begin
 if not public.kobros_is_admin() then raise exception 'No autorizado.'; end if;
 return query
 select r.id,r.user_id,u.email,r.status,r.created_at,s.status,s.expires_at
 from public.kobros_premium_requests r
 join auth.users u on u.id=r.user_id
 left join public.kobros_premium_subscriptions s on s.user_id=r.user_id
 order by case when r.status='pending' then 0 else 1 end,r.created_at desc;
end; $$;

create or replace function public.kobros_admin_activate_premium(p_user_id uuid,p_days integer default 30,p_request_id uuid default null)
returns timestamptz language plpgsql security definer set search_path=public
as $$
declare v_start timestamptz; v_expiry timestamptz;
begin
 if not public.kobros_is_admin() then raise exception 'No autorizado.'; end if;
 if p_days<1 or p_days>365 then raise exception 'Duración no válida.'; end if;
 v_start:=now();
 insert into public.kobros_premium_subscriptions(user_id,status,starts_at,expires_at)
 values(p_user_id,'active',v_start,v_start+make_interval(days=>p_days))
 on conflict(user_id) do update set status='active',starts_at=excluded.starts_at,expires_at=excluded.expires_at,updated_at=now();
 v_expiry:=v_start+make_interval(days=>p_days);
 if p_request_id is not null then
  update public.kobros_premium_requests set status='approved',reviewed_at=now(),reviewed_by=auth.uid()
  where id=p_request_id and user_id=p_user_id;
 end if;
 return v_expiry;
end; $$;

create or replace function public.kobros_admin_reject_request(p_request_id uuid)
returns void language plpgsql security definer set search_path=public
as $$
begin
 if not public.kobros_is_admin() then raise exception 'No autorizado.'; end if;
 update public.kobros_premium_requests set status='rejected',reviewed_at=now(),reviewed_by=auth.uid()
 where id=p_request_id and status='pending';
end; $$;

grant execute on function public.kobros_is_admin() to authenticated;
grant execute on function public.kobros_request_premium() to authenticated;
grant execute on function public.kobros_admin_list_requests() to authenticated;
grant execute on function public.kobros_admin_activate_premium(uuid,integer,uuid) to authenticated;
grant execute on function public.kobros_admin_reject_request(uuid) to authenticated;

-- Administrador principal de KOBROS. Debe existir previamente en Auth de Supabase.
insert into public.kobros_admins(user_id)
select id from auth.users where lower(email)=lower('akiriguya@gmail.com')
on conflict(user_id) do nothing;

-- El vencimiento es efectivo aunque no se ejecute un proceso programado:
-- KOBROS considera activo Premium solo cuando status='active' Y expires_at > now().

 
-- Premium permanente para el administrador principal.
insert into public.kobros_admins(user_id)
select id from auth.users
where lower(email)=lower('akiriguya@gmail.com')
on conflict(user_id) do nothing;

create or replace function public.kobros_has_premium()
returns boolean language sql stable security definer set search_path=public
as $$
 select
   exists(select 1 from public.kobros_admins where user_id=auth.uid())
   or exists(
     select 1 from public.kobros_premium_subscriptions
     where user_id=auth.uid()
       and status='active'
       and expires_at>now()
   );
$$;

revoke all on function public.kobros_has_premium() from public, anon;
grant execute on function public.kobros_has_premium() to authenticated;
