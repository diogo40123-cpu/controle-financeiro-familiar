-- Simula o mínimo do ambiente Supabase para testar as migrations localmente.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

-- auth: usuários e auth.uid() lido do "JWT" (set request.jwt.claim.sub = '...')
create schema auth;
create table auth.users (id uuid primary key, email text, last_sign_in_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

-- storage: buckets e objetos (comprovantes)
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated, anon;
grant all on storage.objects to authenticated;

-- pg_net mínimo: http_get só registra o pedido; o teste preenche a resposta
create schema net;
create sequence net.seq;
create table net._http_response (id bigint primary key, status_code int, content text);
create function net.http_get(url text, timeout_milliseconds int default 5000) returns bigint language sql as $$
  insert into net._http_response (id, status_code, content) values (nextval('net.seq'), null, url) returning id $$;
