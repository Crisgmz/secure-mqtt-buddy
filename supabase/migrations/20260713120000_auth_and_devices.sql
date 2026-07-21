-- ============================================
-- SOMNOALERT — AUTH (registro/login) + DISPOSITIVOS
-- Ejecutar en Supabase Dashboard > SQL Editor
-- ============================================

create extension if not exists pgcrypto;

-- Por si el esquema base aun no definio esta funcion
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ============================================
-- 1. PERFILES DE USUARIO
-- ============================================
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    full_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Si la tabla ya existia (p. ej. creada por Lovable) con otras columnas,
-- agregamos las que falten sin tocar los datos existentes.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS full_name TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles
    FOR SELECT TO authenticated USING (id = auth.uid());

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
    FOR UPDATE TO authenticated USING (id = auth.uid());

-- Crea el perfil automaticamente al registrarse
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (NEW.id, NEW.email, NEW.raw_user_meta_data ->> 'full_name')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================
-- 2. DISPOSITIVOS (Raspberry Pi)
-- ============================================
-- El dispositivo se identifica por un codigo (device_code).
-- El servicio MQTT actualiza last_seen_at con cada mensaje ("heartbeat"),
-- por lo que "en linea" = last_seen_at dentro de los ultimos 2 minutos.
CREATE TABLE IF NOT EXISTS public.devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    device_code TEXT NOT NULL UNIQUE,
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    name TEXT,
    vehicle_id TEXT,
    driver_id TEXT,
    last_seen_at TIMESTAMPTZ,
    claimed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Si la tabla ya existia con otro esquema, agregamos las columnas que falten.
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS device_code TEXT;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS vehicle_id TEXT;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS driver_id TEXT;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Columnas legadas de la tabla devices creada antes (Lovable): code, status,
-- registered_at son NOT NULL y romperian los INSERT de claim_device /
-- device_heartbeat, que no las llenan. Se relajan y se migra code → device_code.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'devices' AND column_name = 'code') THEN
    ALTER TABLE public.devices ALTER COLUMN code DROP NOT NULL;
    UPDATE public.devices
       SET device_code = upper(regexp_replace(code, '[\s-]', '', 'g'))
     WHERE device_code IS NULL AND code IS NOT NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'devices' AND column_name = 'status') THEN
    ALTER TABLE public.devices ALTER COLUMN status SET DEFAULT 'active';
    ALTER TABLE public.devices ALTER COLUMN status DROP NOT NULL;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'devices' AND column_name = 'registered_at') THEN
    ALTER TABLE public.devices ALTER COLUMN registered_at SET DEFAULT NOW();
    ALTER TABLE public.devices ALTER COLUMN registered_at DROP NOT NULL;
  END IF;

  -- Garantiza que id se autogenere aunque la tabla legada no tuviera default
  ALTER TABLE public.devices ALTER COLUMN id SET DEFAULT gen_random_uuid();
END $$;

-- Unico por codigo (requerido por el ON CONFLICT del heartbeat).
CREATE UNIQUE INDEX IF NOT EXISTS devices_device_code_key ON public.devices(device_code);

CREATE INDEX IF NOT EXISTS idx_devices_user ON public.devices(user_id);
CREATE INDEX IF NOT EXISTS idx_devices_last_seen ON public.devices(last_seen_at DESC);

DROP TRIGGER IF EXISTS trg_devices_updated_at ON public.devices;
CREATE TRIGGER trg_devices_updated_at
BEFORE UPDATE ON public.devices
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;

-- Cada usuario solo ve y administra sus dispositivos.
-- La escritura del heartbeat la hace el service_role (bypassa RLS).
DROP POLICY IF EXISTS devices_select_own ON public.devices;
CREATE POLICY devices_select_own ON public.devices
    FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS devices_update_own ON public.devices;
CREATE POLICY devices_update_own ON public.devices
    FOR UPDATE TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS devices_delete_own ON public.devices;
CREATE POLICY devices_delete_own ON public.devices
    FOR DELETE TO authenticated USING (user_id = auth.uid());

-- ============================================
-- 3. RPC: reclamar dispositivo por codigo
-- ============================================
-- Flujo:
--  - El usuario ingresa el codigo del dispositivo.
--  - Si el dispositivo ya reporto por MQTT (existe la fila), se vincula al
--    usuario y se devuelve si esta en linea (last_seen_at < 2 min).
--  - Si aun no existe, se crea "pendiente": cuando el dispositivo se conecte
--    y publique, el heartbeat completa la fila y aparece en linea solo.
--  - Si ya pertenece a otro usuario, se rechaza.
CREATE OR REPLACE FUNCTION public.claim_device(p_device_code TEXT, p_name TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_code TEXT := upper(regexp_replace(coalesce(p_device_code, ''), '[\s-]', '', 'g'));
  v_device public.devices%ROWTYPE;
  v_online BOOLEAN;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_authenticated');
  END IF;

  IF length(v_code) < 4 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_code');
  END IF;

  SELECT * INTO v_device FROM public.devices WHERE device_code = v_code FOR UPDATE;

  IF FOUND THEN
    IF v_device.user_id IS NOT NULL AND v_device.user_id <> auth.uid() THEN
      RETURN jsonb_build_object('ok', false, 'error', 'already_claimed');
    END IF;

    UPDATE public.devices
       SET user_id = auth.uid(),
           claimed_at = coalesce(claimed_at, NOW()),
           name = coalesce(p_name, name)
     WHERE id = v_device.id
     RETURNING * INTO v_device;
  ELSE
    INSERT INTO public.devices (device_code, user_id, name, claimed_at)
    VALUES (v_code, auth.uid(), p_name, NOW())
    RETURNING * INTO v_device;
  END IF;

  v_online := v_device.last_seen_at IS NOT NULL
              AND v_device.last_seen_at > NOW() - INTERVAL '2 minutes';

  RETURN jsonb_build_object(
    'ok', true,
    'device_id', v_device.id,
    'device_code', v_device.device_code,
    'online', v_online,
    'last_seen_at', v_device.last_seen_at,
    'pending', v_device.last_seen_at IS NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_device(TEXT, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.claim_device(TEXT, TEXT) TO authenticated;

-- ============================================
-- 4. HEARTBEAT (lo usa el servicio MQTT con service_role,
--    pero se expone tambien como RPC por si el dispositivo
--    quiere reportar directo con la publishable key)
-- ============================================
CREATE OR REPLACE FUNCTION public.device_heartbeat(
    p_device_code TEXT,
    p_vehicle_id TEXT DEFAULT NULL,
    p_driver_id TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_code TEXT := upper(regexp_replace(coalesce(p_device_code, ''), '[\s-]', '', 'g'));
BEGIN
  IF length(v_code) < 4 THEN RETURN; END IF;

  INSERT INTO public.devices (device_code, vehicle_id, driver_id, last_seen_at)
  VALUES (v_code, p_vehicle_id, p_driver_id, NOW())
  ON CONFLICT (device_code) DO UPDATE
    SET last_seen_at = NOW(),
        vehicle_id = coalesce(EXCLUDED.vehicle_id, public.devices.vehicle_id),
        driver_id = coalesce(EXCLUDED.driver_id, public.devices.driver_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.device_heartbeat(TEXT, TEXT, TEXT) TO anon, authenticated;

-- ============================================
-- 5. RESTRINGIR LECTURA DE DATOS A USUARIOS AUTENTICADOS
--    (antes cualquiera con la publishable key podia leer)
-- ============================================
DROP POLICY IF EXISTS read_sessions ON public.sessions;
CREATE POLICY read_sessions ON public.sessions
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS read_metrics ON public.metrics_summary;
CREATE POLICY read_metrics ON public.metrics_summary
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS read_events ON public.events;
CREATE POLICY read_events ON public.events
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS read_emergency ON public.emergency_alerts;
CREATE POLICY read_emergency ON public.emergency_alerts
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS read_telemetry_raw ON public.telemetry_raw;
CREATE POLICY read_telemetry_raw ON public.telemetry_raw
    FOR SELECT TO authenticated USING (true);

-- Realtime para ver el estado en linea del dispositivo al instante
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'devices'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.devices;
  END IF;
END $$;

-- ============================================
-- VERIFICACION
-- ============================================
SELECT tablename FROM pg_tables
WHERE schemaname = 'public' AND tablename IN ('profiles', 'devices')
ORDER BY tablename;
