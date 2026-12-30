-- Reto 15 flexiones: pega todo esto en Supabase > SQL Editor y pulsa Run.
-- ANTES: cambia CAMBIA-ESTE-CODIGO (al final) por el código secreto de tu grupo.
-- Se puede ejecutar otra vez sin perder datos; también sirve para cambiar el código.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.members(
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 24),
  joined date not null);
create unique index if not exists members_name on public.members(lower(name));
create table if not exists public.videos(
  member uuid not null references public.members on delete cascade,
  day date not null, path text, sent_at timestamptz not null default now(),
  primary key(member, day));
create table if not exists public.devices(
  uid uuid primary key references auth.users on delete cascade,
  member uuid not null references public.members on delete cascade);
create table if not exists public.attempts(hour timestamptz primary key, n int not null default 0);
create table if not exists public.secret(one boolean primary key default true check (one), code_hash text not null);

-- El día del reto empieza a las 3:00, hora de Madrid.
create or replace function public.reto_day() returns date language sql stable set search_path = '' as
$$ select ((now() at time zone 'Europe/Madrid') - interval '3 hours')::date $$;

create or replace function public.my_member() returns uuid language sql stable security definer set search_path = '' as
$$ select member from public.devices where uid = auth.uid() $$;

-- Solo la llama la función "entrar". Sin p_uid comprueba; con p_uid, además, apunta ese móvil.
create or replace function public.join_reto(p_uid uuid, p_code text, p_name text, p_claim boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare nm text := btrim(regexp_replace(p_name, '\s+', ' ', 'g')); m uuid; h timestamptz := date_trunc('hour', now());
begin
  if nm is null or char_length(nm) not between 1 and 24 then return 'name'; end if;
  if (select n from public.attempts where hour = h) >= 100 then return 'many'; end if;
  if not exists (select 1 from public.secret where code_hash = extensions.crypt(btrim(p_code), code_hash)) then
    delete from public.attempts where hour < h;
    insert into public.attempts as a values (h, 1) on conflict (hour) do update set n = a.n + 1;
    return 'code';
  end if;
  select id into m from public.members where lower(name) = lower(nm);
  if m is not null and not coalesce(p_claim, false) then return 'taken'; end if;
  if p_uid is null then return 'ok'; end if;
  if m is null then insert into public.members(name, joined) values (nm, public.reto_day()) returning id into m; end if;
  insert into public.devices values (p_uid, m) on conflict (uid) do update set member = excluded.member;
  return 'ok';
end $$;

create or replace function public.rename_me(p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare nm text := btrim(regexp_replace(p_name, '\s+', ' ', 'g'));
begin
  if nm is null or char_length(nm) not between 1 and 24 then return 'name'; end if;
  update public.members set name = nm where id = public.my_member();
  return 'ok';
exception when unique_violation then return 'taken';
end $$;

-- El servidor decide si el día es válido. Hay 10 minutos de margen para lo que empezó a subirse antes de las 3:00.
create or replace function public.send_video(p_path text, p_day date) returns text
language plpgsql security definer set search_path = '' as $$
declare m uuid := public.my_member(); today date := public.reto_day();
begin
  if m is null then return 'auth'; end if;
  if not (p_day = today or (p_day = today - 1
     and (now() at time zone 'Europe/Madrid') - (today + time '03:00') < interval '10 minutes')) or p_day is null then return 'late'; end if;
  if split_part(p_path, '/', 1) <> m::text or not exists
     (select 1 from storage.objects where bucket_id = 'videos' and name = p_path) then return 'path'; end if;
  insert into public.videos(member, day, path) values (m, p_day, p_path) on conflict do nothing;
  if not found then return 'done'; end if;
  return 'ok';
end $$;

create or replace function public.delete_video(p_day date) returns void language sql security definer set search_path = '' as
$$ delete from public.videos where member = public.my_member() and day = p_day $$;

-- Tras borrar los archivos de más de 30 días, deja constancia del día para las rachas.
create or replace function public.clean_old() returns void language sql security definer set search_path = '' as
$$ update public.videos v set path = null where public.my_member() is not null and v.path is not null and v.day < public.reto_day() - 30
   and not exists (select 1 from storage.objects o where o.bucket_id = 'videos' and o.name = v.path) $$;

alter table public.members enable row level security;
alter table public.videos enable row level security;
alter table public.devices enable row level security;
alter table public.attempts enable row level security;
alter table public.secret enable row level security;
revoke all on public.members, public.videos, public.devices, public.attempts, public.secret from anon, authenticated;
grant select on public.members, public.videos to authenticated;
drop policy if exists "solo el grupo" on public.members;
create policy "solo el grupo" on public.members for select to authenticated using ((select public.my_member()) is not null);
drop policy if exists "solo el grupo" on public.videos;
create policy "solo el grupo" on public.videos for select to authenticated using ((select public.my_member()) is not null);

revoke execute on function public.reto_day(), public.my_member(), public.rename_me(text),
  public.send_video(text,date), public.delete_video(date), public.clean_old() from public, anon;
grant execute on function public.reto_day(), public.my_member(), public.rename_me(text),
  public.send_video(text,date), public.delete_video(date), public.clean_old() to authenticated;

revoke execute on function public.join_reto(uuid,text,text,boolean) from public, anon, authenticated;
grant execute on function public.join_reto(uuid,text,text,boolean) to service_role;

-- Vídeos en privado: solo los ve el grupo y cada uno sube a su carpeta.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
  values ('videos', 'videos', false, 33554432, array['video/mp4','video/webm']) on conflict (id) do nothing;
drop policy if exists "reto ver" on storage.objects;
create policy "reto ver" on storage.objects for select to authenticated
  using (bucket_id = 'videos' and (select public.my_member()) is not null);
drop policy if exists "reto subir" on storage.objects;
create policy "reto subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'videos' and split_part(name, '/', 1) = (select public.my_member())::text);
drop policy if exists "reto borrar" on storage.objects;
create policy "reto borrar" on storage.objects for delete to authenticated
  using (bucket_id = 'videos' and (split_part(name, '/', 1) = (select public.my_member())::text
    or ((select public.my_member()) is not null and created_at < now() - interval '31 days')));

-- Código del grupo: se guarda cifrado. Usa 8 caracteres o más.
do $$ declare c text := 'CAMBIA-ESTE-CODIGO'; begin
  if c = 'CAMBIA-ESTE-' || 'CODIGO' or char_length(btrim(c)) < 8 then raise exception 'Pon tu propio código, de 8 caracteres o más'; end if;
  insert into public.secret values (true, extensions.crypt(btrim(c), extensions.gen_salt('bf')))
    on conflict (one) do update set code_hash = excluded.code_hash;
end $$;
