# PRD — Contrato de Datos del Sistema de Somnolencia (para el Dashboard)

**Versión:** 1.0 · **Fecha:** 2026-07-22
**Fuente de verdad:** código Raspberry (`main.py`, `output/mqttpublisher.py`, `output/alertdispatcher.py`, `storage/supabasesync.py`).

Este documento es la referencia autoritativa de **qué datos envía el equipo**, por qué canal y cómo consumirlos. El dashboard debe calcular sobre **Supabase** (histórico), no sobre MQTT (muestreado + histéresis).

---

## Reglas de oro (leer antes de codear cualquier cálculo)

1. **Nivel a mostrar** = `drowsiness.committed_level` (ya corroborado), NO `score.level` ni `raw_level`.
2. **Ordenar SIEMPRE por la columna `ts`** del registro, nunca por `created_at`/orden de inserción.
3. **Todos los `ts` son UTC** — convertir a local solo al presentar.
4. **MQTT nunca para agregaciones** — está muestreado, deduplicado (mismo `(nivel,razones)` no se re-publica <2 s) e histéresis. Sirve para "estado ahora".
5. La somnolencia **es un proceso** (no un evento instantáneo): analizar la progresión de `committed_level`/`fatigue_score` en el tiempo, no un valor puntual.
6. Datos pueden llegar **tarde y en ráfaga** (cola offline SQLite que drena cada 15 s): las vistas "en vivo" sobre Supabase deben re-consultar ventanas pasadas, no solo la última fila.

---

## Canal MQTT (tiempo real)

- EMQX Cloud, TLS 8883 (o `wss`), MQTT v3.1.1, QoS 1. Topic principal `MQTT_TOPIC` (default `test/connection`).
- Topic supervisor `<topic>/supervisor`: solo nivel ≥ 3 o emergencia, cooldown 30 s → feed de notificaciones críticas.
- Cadencia telemetría por nivel: 0→10 s, 1→5 s, 2→5 s, 3→2 s, 4→1 s. **Nivel ≥ 2 o emergencia se publican inmediato.**

### Payload de telemetría (resumen de campos clave)
- `v` / `d`: vehicle_id / driver_id. `ts`: epoch UTC segundos. `session_id`: `ses_<12hex>`.
- `score`: `{ fatigue_score 0-100, level 0-4, label, reasons[], max_fatigue, alert_count }`.
- `alerts`: `{ active, level, reasons[] }`.
- **`drowsiness`** (lo más importante):
  - `committed_level` (usar este), `raw_level` (auditoría), `corroborated` (bool ≥2 familias),
  - `active_families[]`, `active_events[]`, `face_quality_ok`, `landmark_stability`,
  - `pose`: `{ yaw_delta, pitch_delta, roll_delta, ocular_reliable, mouth_reliable, face_illumination, light_ok }`,
  - `raw`: `{ ear, mar, blink_tc_ms, eye_closed_ms, perclos }`,
  - `distraction`: `{ off_road, sustained, duration_s }`.
- `emergency`: `{ active, type, emergencyflag, emergencytype, reasons[], fixedbuzzer }`.
- `alert_memory`: `{ active_level, active_reasons[], active_duration_s, last_transition_s_ago, transition_count, escalation_count, ... }` → memoria de transiciones/escaladas (clave para histéresis).
- `sys`: `{ fps, status, calibrated, mqtt{...}, supabase{...} }`.

---

## Supabase (histórico — fuente de cálculos)

### `sessions` (1 fila/sesión, upsert 15 s, cierre al apagar)
`session_id` (PK text `ses_<12hex>`), `vehicle_id`, `driver_id`, `start_time`, `end_time` (**null = activa**), `max_fatigue`, `alert_count`.

### `telemetry_raw` (cada 2 s, inmediato si emergencia/nivel≥3) — la tabla más rica
`session_id`, `ts`, `vehicle_id`, `driver_id`, `payload` (jsonb = telemetry MQTT completo).
Extraer del jsonb: `payload->'drowsiness'->>'committed_level'`, `->'drowsiness'->'raw'->>'perclos'`, `->'raw'->>'ear'`, etc.

### `events` (1 fila por transición de parámetro inactivo→activo)
`session_id`, `ts` (inicio), `event_type` (= param_id), `severity_level`, `param_id`, `param_value`, `duration_ms` (**siempre 0**), `fatigue_score`, `payload`.

### `emergency_alerts` (inmediato, 1 fila/transición de tipo)
`session_id`, `ts`, `emergency_type`, `trigger_params` (jsonb `{reasons, fatigue_score, level, alert_memory}`), `duration_seconds` (**siempre 0**), `resolved_at`/`resolution_type` (**los llena el PANEL, no el equipo**), `payload`.

### `metrics_summary` (1 fila/minuto, agregado en dispositivo)
`session_id`, `ts` (fin del minuto), `avg_ear`, `avg_mar`, `avg_pitch`, `perclos`, `blink_freq`,
`fatigue_score` (**promedio** del minuto, no máximo), `fatigue_level`, `fatigue_label`,
`illumination` (**text → castear a float**), `time_on_task`, `monotony_index`, `payload{samples,...}`.

---

## Qué canal usar para cada cálculo

| Necesidad | Fuente | Por qué |
|---|---|---|
| Semáforo / nivel "ahora" | MQTT `drowsiness.committed_level` | Tiempo real |
| Notificaciones críticas | MQTT `/supervisor` | Filtrado + cooldown |
| Serie temporal score/EAR/PERCLOS | `telemetry_raw` (jsonb) | Cadencia 2 s, sin dedupe |
| Tendencias por minuto / gráficas largas | `metrics_summary` | Ya agregado |
| Conteo/tipos de eventos, ranking de causas | `events` | 1 fila por transición real |
| Historial de emergencias | `emergency_alerts` | Inmediato y completo |
| KPIs por sesión (máx, nº alertas, duración) | `sessions` | Upsert autoritativo |

### Recetas de cálculo (precisas)
- **% tiempo por nivel** (sesión): sobre `telemetry_raw`, `committed_level` ponderado por el gap `lead(ts)-ts` (tope ~5 s para no inflar huecos).
- **Alertas/hora**: `count(*)` en `events` con `severity_level >= 2` / horas de sesión.
- **Duración de un episodio**: `duration_*` vienen 0 → calcular como diferencia entre `ts` del evento y el primer `telemetry_raw` posterior donde el parámetro sale de `drowsiness.active_events`.
- **PERCLOS confiable**: filtrar frames con `face_quality_ok=false` y `pose.ocular_reliable=false` antes de promediar.
- **Sesión activa**: `end_time is null` **y** último `telemetry_raw` < 60 s.
- **Excluir calibración**: primeros ~5 min tienen `sys.calibrated=false`; excluir de KPIs de fatiga.

---

## Diccionario de parámetros (26 param IDs)
Familias: Ojos (EAR, EYE_CLOSED_MS, PERCLOS, BLINK_TC, BLINK_FB, IBI, BLINK_AMPLITUDE, REOPEN_SPEED, FIXATION),
Boca (MAR, YAWN_FREQ, YAWN_DUR), Cabeza (PITCH, ROLL, YAW, HEAD_DROP_VELOCITY, HEAD_RECOVERY, HEAD_MICRO_OSC),
Facial (LANDMARK_STABILITY, MUSCLE_TONE, FACIAL_ASYMMETRY→STROKE), Manos (EYE_RUB, FACE_TOUCH_FREQ, FACE_TOUCH_DUR),
Contexto (TIME_ON_TASK, CIRCADIAN, MONOTONY, ILLUMINATION).
El Δscore se aplica **una vez por transición a activo**; sin eventos frescos el score **decae linealmente**.
Niveles: 0 (<20), 1 (20–39), 2 (40–59), 3 (60–79), 4 (≥80). El RuleEngine (5/30/60 min) puede forzar nivel mínimo.

---

## Limitaciones conocidas
1. `events.duration_ms` y `emergency_alerts.duration_seconds` **siempre 0**.
2. `emergency_alerts.resolved_at`/`resolution_type` los llena el **panel**.
3. `metrics_summary.illumination` es **texto**.
4. `metrics_summary.fatigue_score` es **promedio** (para picos usar `telemetry_raw`/`sessions.max_fatigue`).
5. Datos tardíos y en ráfaga (cola offline).
6. Timestamps UTC.
7. Con IDs por defecto (`vehicle_unknown`/`driver_unknown`) no se puede agrupar — configurar `.env` por equipo.
