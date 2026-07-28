-- ============================================
-- SOMNOALERT — ROLLUP DIARIO DE FATIGA (analítica)
-- Vista que agrega metrics_summary (por minuto) por conductor y día, para
-- calcular promedios 7d/30d, tendencias y decisiones sin traer datos crudos.
-- metrics_summary no tiene driver_id → se une con sessions por session_id.
-- Ejecutar en Supabase Dashboard > SQL Editor. Seguro (solo lectura).
-- ============================================

create or replace view public.driver_daily_metrics as
select
  s.driver_id,
  (date_trunc('day', m.ts))::date                          as day,
  count(*)                                                  as minutes,       -- cada fila = 1 min
  round(avg(m.fatigue_score))::int                          as avg_fatigue,
  max(m.fatigue_score)                                      as max_fatigue,
  count(*) filter (where m.fatigue_level = 2)               as min_level_2,   -- somnolencia
  count(*) filter (where m.fatigue_level = 3)               as min_level_3,   -- crítico
  count(*) filter (where m.fatigue_level >= 4)              as min_level_4    -- emergencia
from public.metrics_summary m
join public.sessions s on s.session_id = m.session_id
where m.fatigue_score is not null
group by s.driver_id, (date_trunc('day', m.ts))::date;

grant select on public.driver_daily_metrics to anon, authenticated;
