-- Avisos de tiempo: se ejecuta después de supabase.sql y de publicar la función "avisos".
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists public.pushes(
  endpoint text primary key check (char_length(endpoint) < 1000 and endpoint ~ '^https://([a-z0-9-]+\.)*(googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'),
  uid uuid not null references public.devices on delete cascade,
  p256dh text not null check (char_length(p256dh) < 200), auth text not null check (char_length(auth) < 100));
create table if not exists public.reminders(day date, mins int, primary key(day, mins));
create table if not exists public.push_config(one boolean primary key default true check (one),
  cron_secret text not null default gen_random_uuid()::text || gen_random_uuid()::text, vapid_public text, vapid_private text);
insert into public.push_config default values on conflict do nothing;
alter table public.pushes enable row level security;
alter table public.reminders enable row level security;
alter table public.push_config enable row level security;
revoke all on public.pushes, public.reminders, public.push_config from anon, authenticated;
grant select, insert, update, delete on public.pushes, public.push_config to service_role;

create or replace function public.push_key() returns text language sql stable security definer set search_path = '' as
$$ select vapid_public from public.push_config where public.my_member() is not null $$;

create or replace function public.save_push(p_endpoint text, p_p256dh text, p_auth text) returns void
language sql security definer set search_path = '' as
$$ insert into public.pushes select p_endpoint, d.uid, p_p256dh, p_auth from public.devices d where d.uid = auth.uid()
   on conflict (endpoint) do update set uid = excluded.uid, p256dh = excluded.p256dh, auth = excluded.auth $$;

create or replace function public.drop_push(p_endpoint text) returns void language sql security definer set search_path = '' as
$$ delete from public.pushes where endpoint = p_endpoint and uid = auth.uid() $$;

-- Móviles de quienes aún no han mandado el vídeo de hoy.
create or replace function public.due_pushes() returns table(endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = '' as
$$ select p.endpoint, p.p256dh, p.auth from public.pushes p join public.devices d on d.uid = p.uid
   where not exists (select 1 from public.videos v where v.member = d.member and v.day = public.reto_day()) $$;

-- Minutos que quedan hasta las 3:00 de Madrid, también en los cambios de hora.
create or replace function public.mins_left(t timestamptz) returns numeric language sql stable set search_path = '' as
$$ select extract(epoch from ((((t at time zone 'Europe/Madrid') - interval '3 hours')::date + 1 + time '03:00') at time zone 'Europe/Madrid') - t) / 60 $$;

create or replace function public.reto_remind() returns void language plpgsql security definer set search_path = '' as $$
declare m int;
begin
  select x into m from unnest(array[300, 180, 60, 10]) x where abs(public.mins_left(now()) - x) < 4;
  if m is null then return; end if;
  insert into public.reminders values (public.reto_day(), m) on conflict do nothing;
  if not found then return; end if;
  perform net.http_post(url := 'https://ifecsoodzywocbtzpbaw.supabase.co/functions/v1/avisos',
    body := jsonb_build_object('mins', m),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-reto', (select cron_secret from public.push_config)),
    timeout_milliseconds := 60000);
end $$;

revoke execute on function public.push_key(), public.save_push(text,text,text), public.drop_push(text), public.mins_left(timestamptz) from public, anon;
grant execute on function public.push_key(), public.save_push(text,text,text), public.drop_push(text) to authenticated;
revoke execute on function public.due_pushes(), public.reto_remind(), public.mins_left(timestamptz) from public, anon, authenticated;
grant execute on function public.due_pushes() to service_role;

select cron.schedule('reto-avisos', '*/10 * * * *', 'select public.reto_remind()');

-- Aviso a los demás cuando alguien sube su vídeo: uno por persona y día, aunque lo borre y lo repita.
grant select on public.members to service_role;
create table if not exists public.video_notes(member uuid references public.members on delete cascade, day date, primary key(member, day));
alter table public.video_notes enable row level security;
revoke all on public.video_notes from anon, authenticated;
insert into public.video_notes select member, day from public.videos on conflict do nothing;

create or replace function public.other_pushes(p_member uuid) returns table(endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = '' as
$$ select p.endpoint, p.p256dh, p.auth from public.pushes p join public.devices d on d.uid = p.uid where d.member <> p_member $$;

create or replace function public.video_notify() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.video_notes values (new.member, new.day) on conflict do nothing;
  if found then
    perform net.http_post(url := 'https://ifecsoodzywocbtzpbaw.supabase.co/functions/v1/avisos',
      body := jsonb_build_object('member', new.member),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-reto', (select cron_secret from public.push_config)),
      timeout_milliseconds := 60000);
  end if;
  return new;
exception when others then return new; -- un fallo del aviso nunca impide subir el vídeo
end $$;
drop trigger if exists video_notify on public.videos;
create trigger video_notify after insert on public.videos for each row execute function public.video_notify();
revoke execute on function public.other_pushes(uuid), public.video_notify() from public, anon, authenticated;
grant execute on function public.other_pushes(uuid) to service_role;

-- La primera llamada crea las claves de los avisos.
select net.http_post(url := 'https://ifecsoodzywocbtzpbaw.supabase.co/functions/v1/avisos', body := '{"mins":0}'::jsonb,
  headers := jsonb_build_object('Content-Type', 'application/json', 'x-reto', (select cron_secret from public.push_config)));
