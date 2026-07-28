-- ============================================
-- SOMNOALERT — ÍNDICES DE RENDIMIENTO
-- telemetry_raw creció y las consultas que ORDENAN por ts/created_at dan timeout.
-- Estos índices arreglan: "última telemetría" del Dashboard, el Monitor en vivo
-- y habilitan la vista de progresión por sesión (order by ts).
-- Ejecutar en Supabase Dashboard > SQL Editor. Es seguro (solo agrega índices).
-- ============================================

-- telemetry_raw: la tabla más consultada
create index if not exists telemetry_raw_created_at_idx on public.telemetry_raw (created_at desc);
create index if not exists telemetry_raw_ts_idx        on public.telemetry_raw (ts desc);
create index if not exists telemetry_raw_session_ts_idx on public.telemetry_raw (session_id, ts);
create index if not exists telemetry_raw_vehicle_ts_idx on public.telemetry_raw (vehicle_id, ts desc);

-- metrics_summary: base de la vista de progresión (por sesión, ordenado por ts)
create index if not exists metrics_summary_session_ts_idx on public.metrics_summary (session_id, ts);
create index if not exists metrics_summary_ts_idx         on public.metrics_summary (ts desc);

-- events / emergency_alerts: conteos y feeds por sesión y por fecha
create index if not exists events_session_idx      on public.events (session_id);
create index if not exists events_ts_idx           on public.events (ts desc);
create index if not exists emergency_session_idx   on public.emergency_alerts (session_id);
create index if not exists emergency_ts_idx        on public.emergency_alerts (ts desc);

-- sessions: listados recientes y sesiones activas
create index if not exists sessions_start_time_idx on public.sessions (start_time desc);
create index if not exists sessions_end_time_idx   on public.sessions (end_time);

-- Nota: si alguna tabla es muy grande, el índice puede tardar en construirse;
-- es una operación de una sola vez.
