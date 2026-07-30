-- ============================================
-- SOMNOALERT — PERMISOS POR VISTA Y GESTION DE USUARIOS POR EL ADMIN
-- Ejecutar en Supabase Dashboard > SQL Editor
-- (despues de 20260719090000_roles_fleet_devices.sql)
-- ============================================

-- ============================================
-- 1. PERFILES: vistas permitidas
-- ============================================
-- allowed_views: lista de claves de vista que el usuario puede abrir en el
-- dashboard (monitor, sessions, conductores, metrics, analitica, events,
-- alerts, reports, devices, settings). NULL = todas las vistas de su rol
-- (compatibilidad con cuentas existentes). Los admin ignoran esta columna.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS allowed_views TEXT[];

-- ============================================
-- 2. FUNCION is_admin (SECURITY DEFINER)
-- ============================================
-- Necesaria para que las politicas RLS de profiles puedan preguntar por el rol
-- sin recursion (una politica de profiles no puede leer profiles directamente).
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- ============================================
-- 3. POLITICAS: el admin ve y edita todos los perfiles
-- ============================================
DROP POLICY IF EXISTS profiles_select_admin ON public.profiles;
CREATE POLICY profiles_select_admin ON public.profiles
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS profiles_update_admin ON public.profiles;
CREATE POLICY profiles_update_admin ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ============================================
-- 4. TRIGGER DE ALTA: copiar metadatos del registro
-- ============================================
-- El alta desde Configuracion > Usuarios usa auth.signUp con metadatos
-- (full_name, company_name, allowed_views). El rol NUNCA se toma de los
-- metadatos: todo registro entra como 'empresa' y solo un admin puede
-- promoverlo (evita que un registro publico se auto-asigne admin).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  views_json JSONB;
  views TEXT[];
BEGIN
  views_json := NEW.raw_user_meta_data -> 'allowed_views';
  IF views_json IS NOT NULL AND jsonb_typeof(views_json) = 'array' THEN
    SELECT array_agg(value #>> '{}') INTO views FROM jsonb_array_elements(views_json);
  END IF;

  INSERT INTO public.profiles (id, email, full_name, company_name, allowed_views)
  VALUES (
    NEW.id,
    NEW.email,
    NEW.raw_user_meta_data ->> 'full_name',
    NEW.raw_user_meta_data ->> 'company_name',
    views
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- ============================================
-- VERIFICACION
-- ============================================
SELECT column_name FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'allowed_views';
