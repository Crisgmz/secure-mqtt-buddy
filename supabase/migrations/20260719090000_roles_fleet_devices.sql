-- ============================================
-- SOMNOALERT — ROLES (admin/empresa), NUMERACION DE FLOTA
-- E INHABILITACION DE DISPOSITIVOS (no eliminar)
-- Ejecutar en Supabase Dashboard > SQL Editor
-- (despues de 20260713120000_auth_and_devices.sql)
-- ============================================

-- ============================================
-- 1. PERFILES: diferenciar usuario administrativo de empresa
-- ============================================
-- role:
--   'admin'   -> usuario administrativo del sistema (ve configuracion tecnica MQTT)
--   'empresa' -> usuario de empresa (solo operacion de su flota)
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'empresa';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS company_name TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_role_check' AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_role_check CHECK (role IN ('admin', 'empresa'));
  END IF;
END $$;

-- Las cuentas existentes al momento de la migracion quedan como administradores
-- (la cuenta actual del operador). Los registros nuevos entran como 'empresa'
-- y un admin los puede promover desde SQL.
UPDATE public.profiles SET role = 'admin';

-- ============================================
-- 2. DISPOSITIVOS: numeracion de flota + inhabilitar
-- ============================================
-- fleet_number: codigo interno de flota de la empresa (p. ej. "FL-023").
--   Permite distinguir varios vehiculos del mismo modelo; se muestra en
--   Sesiones y Dispositivos en lugar del vehicle_id crudo del MQTT.
-- disabled_at: NULL = activo. Con fecha = inhabilitado (se conserva el
--   historial; el dispositivo no se elimina).
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS fleet_number TEXT;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS disabled_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_devices_fleet_number ON public.devices(fleet_number);

-- ============================================
-- 3. NO ELIMINAR DISPOSITIVOS
-- ============================================
-- Se retira la politica de DELETE: con RLS activo y sin politica, ningun
-- usuario autenticado puede borrar filas. El flujo correcto es inhabilitar
-- (disabled_at) o modificar (nombre / numero de flota) via UPDATE.
DROP POLICY IF EXISTS devices_delete_own ON public.devices;

-- ============================================
-- VERIFICACION
-- ============================================
SELECT column_name FROM information_schema.columns
WHERE table_schema = 'public'
  AND ((table_name = 'profiles' AND column_name IN ('role', 'company_name'))
    OR (table_name = 'devices' AND column_name IN ('fleet_number', 'disabled_at')))
ORDER BY column_name;
