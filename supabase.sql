-- Pega todo esto en Supabase > SQL Editor y pulsa Run
create table if not exists public.perfiles (
  clave text primary key,
  nick text not null,
  sal text not null,
  hash text not null,
  bio text not null default '',
  ciudad text not null default '',
  foto text,
  suspendido boolean not null default false,
  version integer not null default 1,
  creado timestamptz not null default now()
);
-- Nadie puede leer la tabla desde internet: solo tu servidor con la clave secreta
alter table public.perfiles enable row level security;
grant select, insert, update, delete on public.perfiles to service_role;
