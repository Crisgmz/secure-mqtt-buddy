-- ============================================
-- SOMNOALERT — CONDUCTORES (registro editable)
-- Registro de conductores para poder darlos de alta y editarlos desde el panel.
-- `driver_code` coincide con el driver_id que llega en sessions/telemetria.
-- Ejecutar en Supabase Dashboard > SQL Editor.
-- ============================================

create table if not exists public.drivers (
  id             uuid primary key default gen_random_uuid(),
  driver_code    text not null unique,
  name           text,
  license_number text,
  phone          text,
  status         text not null default 'activo',
  created_at     timestamptz not null default now()
);

create unique index if not exists drivers_driver_code_key on public.drivers (driver_code);

-- Permisos: lectura para todos los autenticados/anon; escritura solo autenticado.
grant usage on schema public to anon, authenticated;
grant select on table public.drivers to anon, authenticated;
grant insert, update, delete on table public.drivers to authenticated;

alter table public.drivers enable row level security;

drop policy if exists "anon can read drivers" on public.drivers;
create policy "anon can read drivers"
on public.drivers
for select
to anon, authenticated
using (true);

drop policy if exists "authenticated can write drivers" on public.drivers;
create policy "authenticated can write drivers"
on public.drivers
for all
to authenticated
using (true)
with check (true);

-- (Opcional) Sembrar el registro con los conductores ya vistos en sesiones:
-- insert into public.drivers (driver_code, name)
-- select distinct driver_id, driver_id from public.sessions where driver_id is not null
-- on conflict (driver_code) do nothing;
