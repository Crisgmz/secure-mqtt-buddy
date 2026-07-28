-- ============================================
-- SOMNOALERT — LIMPIEZA DE devices
-- La migración vieja fleets_devices.sql contaminó la tabla `devices` con columnas
-- que esta versión del panel NO usa (code NOT NULL, fleet_id, alias, status,
-- registered_at). La columna `code NOT NULL` rompe el alta de dispositivos
-- (claim_device inserta `device_code`, no `code`).
--
-- Esta app usa: device_code, user_id, name, vehicle_id, driver_id, fleet_number,
-- disabled_at, last_seen_at, claimed_at, created_at, updated_at.
--
-- Ejecutar en Supabase Dashboard > SQL Editor. Seguro (columnas no usadas).
-- ============================================

alter table public.devices drop column if exists code;
alter table public.devices drop column if exists fleet_id;
alter table public.devices drop column if exists alias;
alter table public.devices drop column if exists status;
alter table public.devices drop column if exists registered_at;

-- La tabla `fleets` era de la versión anterior del panel; esta usa `fleet_number`
-- en `devices`. Se elimina si ya no la necesitas (coméntalo si prefieres conservarla).
drop table if exists public.fleets cascade;
