-- Simulador mínimo de Supabase para pruebas locales sobre PostgreSQL 16.
-- NO se usa en producción: en Supabase estos objetos ya existen.
-- Reproduce: roles de la API, esquema auth con auth.uid(), esquema storage,
-- un rol "postgres" sin superusuario (como en Supabase) y los privilegios
-- por defecto que Supabase concede a anon, authenticated y service_role.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin noinherit; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin noinherit bypassrls; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then create role authenticator login noinherit; end if;
  -- Rol que imita al "postgres" de Supabase: no es superusuario, puede crear roles y omite RLS.
  if not exists (select 1 from pg_roles where rolname = 'supa_admin') then create role supa_admin login createrole bypassrls; end if;
end $$;
grant anon, authenticated, service_role to authenticator;
grant anon, authenticated, service_role to supa_admin;

create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  created_at timestamptz not null default now()
);
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
create function auth.role() returns text language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  )::text
$$;
grant usage on schema auth to anon, authenticated, service_role, supa_admin;
grant execute on all functions in schema auth to anon, authenticated, service_role, supa_admin;
grant references, select on auth.users to supa_admin;

create schema storage;
create table storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text not null,
  owner uuid,
  created_at timestamptz default now(),
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;
grant usage on schema storage to anon, authenticated, service_role, supa_admin;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
grant all on storage.objects, storage.buckets to supa_admin with grant option;
alter table storage.objects owner to supa_admin;

-- Esquema public como en Supabase: dueño "postgres" y privilegios amplios por defecto.
alter schema public owner to supa_admin;
grant usage on schema public to anon, authenticated, service_role;
grant create on schema public to public; -- como el PostgreSQL por defecto; la migración lo revoca
alter default privileges for role supa_admin in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role supa_admin in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges for role supa_admin in schema public grant all on sequences to anon, authenticated, service_role;
