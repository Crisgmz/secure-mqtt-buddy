-- =============================================================================
-- SomnoAlert — Gestión de flotas y dispositivos
-- =============================================================================
-- Crea las tablas `fleets` (flotas) y `devices` (dispositivos), sus políticas
-- de seguridad (RLS) y datos semilla para la demo.
--
-- Modelo:
--   - `fleets`  : agrupación de dispositivos (una flota tiene muchos dispositivos).
--   - `devices` : cada dispositivo tiene un `code` ÚNICO (el código de registro que
--                 el operador teclea) y opcionalmente un `vehicle_id` que lo vincula
--                 con la telemetría existente (`telemetry_raw.vehicle_id`).
--
-- Seguridad:
--   - Lectura (select) permitida al rol `anon` (igual que el histórico actual).
--   - Escritura (insert/update/delete) SOLO para el rol `authenticated`.
--   - Nunca uses la SERVICE_ROLE_KEY desde el frontend.
--
-- Ejecuta este script en el SQL Editor del proyecto correcto de Supabase.
-- =============================================================================

-- gen_random_uuid() está disponible en Postgres 13+ / Supabase.
-- Si tu proyecto lo requiere, descomenta la siguiente línea:
-- create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------

create table if not exists public.fleets (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  description text,
  created_at  timestamptz not null default now()
);

create table if not exists public.devices (
  id            uuid primary key default gen_random_uuid(),
  code          text not null unique,
  fleet_id      uuid references public.fleets(id) on delete set null,
  vehicle_id    text,
  alias         text,
  status        text not null default 'activo',
  registered_at timestamptz not null default now()
);

-- Índices para las búsquedas más frecuentes (por código y por flota).
create unique index if not exists devices_code_key on public.devices (code);
create index if not exists devices_fleet_id_idx on public.devices (fleet_id);

-- Un vehículo de la telemetría (`sessions.vehicle_id` / `telemetry_raw.vehicle_id`)
-- se registra como máximo en UN dispositivo. No usamos FK porque `vehicle_id`
-- no es único en esas tablas (hay muchas filas por vehículo); en su lugar
-- garantizamos unicidad aquí, ignorando los dispositivos aún sin vincular.
create unique index if not exists devices_vehicle_id_key
  on public.devices (vehicle_id)
  where vehicle_id is not null;

-- -----------------------------------------------------------------------------
-- 2. Permisos base
-- -----------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;

-- Lectura para anon y authenticated.
grant select on table public.fleets to anon, authenticated;
grant select on table public.devices to anon, authenticated;

-- Escritura SOLO para authenticated.
grant insert, update, delete on table public.fleets to authenticated;
grant insert, update, delete on table public.devices to authenticated;

-- -----------------------------------------------------------------------------
-- 3. Row Level Security
-- -----------------------------------------------------------------------------

alter table public.fleets enable row level security;
alter table public.devices enable row level security;

-- ---- fleets ----------------------------------------------------------------
drop policy if exists "anon can read fleets" on public.fleets;
create policy "anon can read fleets"
on public.fleets
for select
to anon, authenticated
using (true);

drop policy if exists "authenticated can write fleets" on public.fleets;
create policy "authenticated can write fleets"
on public.fleets
for all
to authenticated
using (true)
with check (true);

-- ---- devices ---------------------------------------------------------------
drop policy if exists "anon can read devices" on public.devices;
create policy "anon can read devices"
on public.devices
for select
to anon, authenticated
using (true);

drop policy if exists "authenticated can write devices" on public.devices;
create policy "authenticated can write devices"
on public.devices
for all
to authenticated
using (true)
with check (true);

-- ---- DEMO (Fase 3): activar/asociar dispositivos por código SIN login ------
-- Permite que el rol `anon` haga UPDATE sobre `devices` (para el flujo de
-- "registro por código" antes de tener autenticación). En la Fase 4 esto se
-- ELIMINA y la escritura queda solo para usuarios autenticados.
grant update on table public.devices to anon;

drop policy if exists "demo anon can update devices" on public.devices;
create policy "demo anon can update devices"
on public.devices
for update
to anon
using (true)
with check (true);

-- Crear/eliminar flotas desde el modo administrador (candado del lado del
-- cliente) tambien pasa por `anon`. En la Fase de auth real esto se elimina.
grant insert, delete on table public.fleets to anon;

drop policy if exists "demo anon can insert fleets" on public.fleets;
create policy "demo anon can insert fleets"
on public.fleets
for insert
to anon
with check (true);

drop policy if exists "demo anon can delete fleets" on public.fleets;
create policy "demo anon can delete fleets"
on public.fleets
for delete
to anon
using (true);

-- -----------------------------------------------------------------------------
-- 4. Datos semilla (demo)
-- -----------------------------------------------------------------------------
-- 3 flotas + 8 dispositivos. Los `code` son los que el operador ingresará para
-- registrar/validar cada dispositivo. Ajusta `vehicle_id` para que coincida con
-- los IDs reales que llegan por MQTT/telemetría si quieres ver datos en vivo.

insert into public.fleets (id, name, description)
values
  ('11111111-1111-1111-1111-111111111111', 'Flota Norte',    'Rutas de larga distancia zona norte'),
  ('22222222-2222-2222-2222-222222222222', 'Flota Sur',      'Distribución urbana zona sur'),
  ('33333333-3333-3333-3333-333333333333', 'Flota Central',  'Carga pesada e interurbano')
on conflict (id) do nothing;

insert into public.devices (code, fleet_id, vehicle_id, alias, status)
values
  ('SA-4821', '11111111-1111-1111-1111-111111111111', 'truck_042', 'Camión 01', 'activo'),  -- vehículo real con telemetría
  ('SA-9033', '11111111-1111-1111-1111-111111111111', 'VEH-002', 'Camión 02', 'activo'),
  ('SA-1176', '11111111-1111-1111-1111-111111111111', 'VEH-003', 'Van 07',    'activo'),
  ('SA-6540', '22222222-2222-2222-2222-222222222222', 'VEH-010', 'Van 11',    'activo'),
  ('SA-3388', '22222222-2222-2222-2222-222222222222', 'VEH-011', 'Van 12',    'inactivo'),
  ('SA-7702', '33333333-3333-3333-3333-333333333333', 'VEH-020', 'Tractocamión 03', 'activo'),
  ('SA-2159', '33333333-3333-3333-3333-333333333333', 'VEH-021', 'Tractocamión 04', 'activo'),
  ('SA-8814', '33333333-3333-3333-3333-333333333333', null,      'Camión 15 (sin telemetría)', 'inactivo')
on conflict (code) do nothing;

-- -----------------------------------------------------------------------------
-- 5. (Opcional) Auto-registro desde la telemetría existente
-- -----------------------------------------------------------------------------
-- Primero, descubre qué `vehicle_id` reales ya tienes en tu base:
--
--   select distinct vehicle_id from public.sessions where vehicle_id is not null
--   union
--   select distinct vehicle_id from public.telemetry_raw where vehicle_id is not null;
--
-- Luego, si quieres registrar automáticamente un dispositivo por cada vehículo
-- real (en una flota "Sin asignar") sin teclearlos a mano, descomenta el bloque:
--
-- insert into public.fleets (id, name, description)
-- values ('00000000-0000-0000-0000-000000000000', 'Sin asignar', 'Dispositivos detectados automáticamente')
-- on conflict (id) do nothing;
--
-- insert into public.devices (code, fleet_id, vehicle_id, alias, status)
-- select
--   'AUTO-' || v.vehicle_id,
--   '00000000-0000-0000-0000-000000000000',
--   v.vehicle_id,
--   v.vehicle_id,
--   'activo'
-- from (
--   select distinct vehicle_id from public.sessions where vehicle_id is not null
--   union
--   select distinct vehicle_id from public.telemetry_raw where vehicle_id is not null
-- ) as v
-- on conflict (vehicle_id) do nothing;

-- =============================================================================
-- Fin del script.
-- Verificación rápida:
--   select f.name, count(d.*) as dispositivos
--   from public.fleets f
--   left join public.devices d on d.fleet_id = f.id
--   group by f.name order by f.name;
-- =============================================================================
