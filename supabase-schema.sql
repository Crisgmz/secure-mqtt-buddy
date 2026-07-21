-- ============================================
-- SOMNOALERT - ESQUEMA DE BASE DE DATOS
-- ============================================
-- Copia exacta del esquema definido por el Raspberry Pi
-- (sistema_de_somnolencia_raspberry/supabase_setup.sql)
-- Ejecutar en Supabase Dashboard > SQL Editor

create extension if not exists pgcrypto;

-- 1. Sesiones de conduccion
CREATE TABLE IF NOT EXISTS public.sessions (
    session_id TEXT PRIMARY KEY,
    vehicle_id TEXT NOT NULL,
    driver_id TEXT NOT NULL,
    start_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    end_time TIMESTAMPTZ,
    max_fatigue INT NOT NULL DEFAULT 0,
    alert_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Resumen de metricas por minuto
CREATE TABLE IF NOT EXISTS public.metrics_summary (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id TEXT REFERENCES public.sessions(session_id) ON DELETE SET NULL,
    ts TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    avg_ear DOUBLE PRECISION,
    avg_mar DOUBLE PRECISION,
    avg_pitch DOUBLE PRECISION,
    perclos DOUBLE PRECISION,
    blink_freq DOUBLE PRECISION,
    fatigue_score INT,
    fatigue_level INT,
    fatigue_label TEXT,
    illumination TEXT,
    time_on_task INT,
    monotony_index INT,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Eventos detectados
CREATE TABLE IF NOT EXISTS public.events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id TEXT REFERENCES public.sessions(session_id) ON DELETE SET NULL,
    ts TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    event_type TEXT NOT NULL,
    severity_level INT,
    param_id TEXT,
    param_value DOUBLE PRECISION,
    duration_ms INT,
    fatigue_score INT,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Alertas medicas / emergencia
CREATE TABLE IF NOT EXISTS public.emergency_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id TEXT REFERENCES public.sessions(session_id) ON DELETE SET NULL,
    ts TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    emergency_type TEXT NOT NULL,
    trigger_params JSONB NOT NULL DEFAULT '{}'::jsonb,
    duration_seconds DOUBLE PRECISION,
    resolved_at TIMESTAMPTZ,
    resolution_type TEXT,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Telemetria cruda
CREATE TABLE IF NOT EXISTS public.telemetry_raw (
    id BIGSERIAL PRIMARY KEY,
    session_id TEXT,
    ts TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    vehicle_id TEXT,
    driver_id TEXT,
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================
-- INDICES
-- ============================================

CREATE INDEX IF NOT EXISTS idx_sessions_vehicle_start ON public.sessions(vehicle_id, start_time DESC);
CREATE INDEX IF NOT EXISTS idx_metrics_session_ts ON public.metrics_summary(session_id, ts DESC);
CREATE INDEX IF NOT EXISTS idx_events_session_ts ON public.events(session_id, ts DESC);
CREATE INDEX IF NOT EXISTS idx_events_type_ts ON public.events(event_type, ts DESC);
CREATE INDEX IF NOT EXISTS idx_emergency_session_ts ON public.emergency_alerts(session_id, ts DESC);
CREATE INDEX IF NOT EXISTS idx_emergency_type_ts ON public.emergency_alerts(emergency_type, ts DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_raw_session_ts ON public.telemetry_raw(session_id, ts DESC);

-- ============================================
-- TRIGGER: updated_at automatico en sessions
-- ============================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sessions_updated_at ON public.sessions;
CREATE TRIGGER trg_sessions_updated_at
BEFORE UPDATE ON public.sessions
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- ============================================
-- RLS (Row Level Security)
-- ============================================

ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.metrics_summary ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telemetry_raw ENABLE ROW LEVEL SECURITY;

-- Lectura para anon/authenticated; escritura via service_role
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='sessions' AND policyname='read_sessions') THEN
    CREATE POLICY read_sessions ON public.sessions FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='metrics_summary' AND policyname='read_metrics') THEN
    CREATE POLICY read_metrics ON public.metrics_summary FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='events' AND policyname='read_events') THEN
    CREATE POLICY read_events ON public.events FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='emergency_alerts' AND policyname='read_emergency') THEN
    CREATE POLICY read_emergency ON public.emergency_alerts FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='telemetry_raw' AND policyname='read_telemetry_raw') THEN
    CREATE POLICY read_telemetry_raw ON public.telemetry_raw FOR SELECT USING (true);
  END IF;
END $$;

-- ============================================
-- VERIFICACION
-- ============================================
SELECT schemaname, tablename
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('sessions', 'metrics_summary', 'events', 'emergency_alerts', 'telemetry_raw')
ORDER BY tablename;
