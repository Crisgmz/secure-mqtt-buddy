# CLAUDE.md — secure-mqtt-buddy

## What is this repo?

Operator-facing dashboard for the **SomnoAlert** driver drowsiness detection system.
Displays real-time fatigue telemetry, session history, events, emergency alerts, and metrics
sourced from a Raspberry Pi vision system via MQTT and Supabase.

## Architecture

```
Raspberry Pi (source of truth)
  ├─ Publishes MQTT → test/connection
  └─ Persists to Supabase (sessions, metrics_summary, events, emergency_alerts, telemetry_raw)

secure-mqtt-buddy (this repo)
  ├─ Frontend (React/Vite/TS) — reads Supabase + live MQTT via WebSocket bridge
  ├─ scripts/mqtt-bridge.mjs — WebSocket proxy so browser can reach TLS MQTT broker
  └─ scripts/mqtt-supabase-service.mjs — OPTIONAL supplementary MQTT→Supabase writer
```

**The Raspberry repo** (`/Users/cristiangomez/dev/sistema_de_somnolencia_raspberry`)
is the authoritative producer. Its `supabase_setup.sql` defines the real database schema.

## MQTT payload contract (from Raspberry)

Topic: `test/connection`

```jsonc
{
  "v": "vehicle_id",        // string
  "d": "driver_id",         // string
  "ts": 1673123456,         // unix epoch seconds
  "session_id": "ses_xxx",  // string
  "score": {
    "fatigue_score": 45,    // 0-100
    "level": 2,             // 0-4 int
    "label": "SOMNOLENCIA", // NORMAL | FATIGA | SOMNOLENCIA | CRITICO | EMERGENCIA
    "reasons": ["PERCLOS", "BLINK_FB"],
    "max_fatigue": 50,
    "alert_count": 8
  },
  "alerts": { "active": true, "level": 2, "reasons": ["PERCLOS"] },
  "emergency": { "emergencyflag": false, "emergencytype": null, "reasons": [], "fixedbuzzer": false },
  "alert_memory": { "active_level": 2, "active_duration_s": 45.3, "peaks": { "5m": 2, "15m": 3 }, ... },
  "sys": { "fps": 12.4, "status": "online", "mqtt": { "connected": true, ... }, "supabase": { ... }, "calibrated": true }
}
```

## Supabase tables (Raspberry-defined, source of truth)

| Table | Key columns |
|-------|------------|
| sessions | session_id (PK text), vehicle_id, driver_id, start_time, end_time, max_fatigue, alert_count |
| metrics_summary | id (uuid), session_id, ts, avg_ear, avg_mar, avg_pitch, perclos, blink_freq, fatigue_score, fatigue_level, fatigue_label, illumination, time_on_task, monotony_index, payload |
| events | id (uuid), session_id, ts, event_type, severity_level (int), param_id, param_value, duration_ms, fatigue_score, payload |
| emergency_alerts | id (uuid), session_id, ts, emergency_type, trigger_params, duration_seconds, resolved_at, resolution_type, payload |
| telemetry_raw | id (bigserial), session_id, ts, vehicle_id, driver_id, payload (jsonb) |

## Supabase tables (dashboard-defined — `supabase/migrations/`)

Migrations (run in order in Supabase SQL Editor):
`20260713120000_auth_and_devices.sql`, then `20260719090000_roles_fleet_devices.sql`,
then `20260728000000_user_view_permissions.sql`.

| Table | Purpose |
|-------|---------|
| profiles | One per auth.users row, auto-created by trigger on signup. `role`: `admin` (technical/MQTT config) or `empresa` (fleet operation only; default for new signups). `company_name` optional. `allowed_views` (text[]): view keys the user may open (see `src/lib/views.ts`); NULL = all views; admins ignore it. Admins can list/update all profiles (RLS via `is_admin()` SECURITY DEFINER). |
| devices | Device linking: `device_code` (unique; defaults to MQTT `v`/vehicle_id), `user_id`, `last_seen_at`, `fleet_number` (company fleet numbering shown in Sessions/Devices), `disabled_at` (soft-disable; DELETE policy removed — devices are never deleted). Online = last_seen_at < 2 min |

- Auth: email/password via Supabase Auth. All routes except `/auth` require session
  (`src/contexts/AuthContext.tsx` — also loads profile/role and exposes `isAdmin`; guard in `App.tsx`).
- Device claim: user enters a code on `/devices` (or scans the device's QR — camera tab in the
  add dialog, `src/components/QrCodeScanner.tsx`; the QR encodes the plain `device_code`,
  `src/lib/deviceQr.ts` also accepts JSON/URL forms) → RPC `claim_device` links it, or creates a
  pending row that auto-links when the device first publishes. `mqtt-supabase-service.mjs`
  calls RPC `device_heartbeat` on every MQTT message to refresh `last_seen_at`.
- Data-table read policies are `TO authenticated` (anon can no longer read).
- Per-view permissions: Settings > Usuarios (admin only) creates `empresa` accounts with a
  checklist of allowed views (signup via a secondary non-persistent Supabase client so the
  admin session survives; metadata → trigger fills `allowed_views`). Sidebar filters and
  routes guard via `canView()` in AuthContext + `RequireView` in `App.tsx`. Role is NEVER
  taken from signup metadata (privilege escalation guard).
- Driver–vehicle pairing is per session (not fixed): each `sessions` row records both IDs,
  so a driver can rotate between fleet units.

## Fatigue levels

| Level | Label | Score range |
|-------|-------|-------------|
| 0 | NORMAL | 0-19 |
| 1 | FATIGA | 20-39 |
| 2 | SOMNOLENCIA | 40-59 |
| 3 | CRITICO | 60-79 |
| 4 | EMERGENCIA | 80-100 |

## Dev commands

```bash
npm run dev            # Vite frontend on :5173
npm run build          # production build
npm run bridge:mqtt    # WebSocket bridge on :8787
npm run mqtt:service   # optional MQTT→Supabase writer
npm run mqtt:validate  # connectivity checks
npm run qr:device -- RASPI-01   # printable QR label(s) for a device (qr-labels/, gitignored)
```

## Key decisions

- The Raspberry already persists all structured data to Supabase. `mqtt-supabase-service.mjs`
  is a supplementary/backup writer — running both will cause duplicates unless de-duplicated.
- The frontend default MQTT topic is `fleet/+/telemetry` (wildcard).
- The FatigueMonitor connects to MQTT via WebSocket bridge for live display;
  all other pages read from Supabase tables.
- All user-facing labels/formatting live in `src/lib/labels.ts` (Spanish param/emergency/level
  labels mirrored from the Raspberry's codes, date/duration formatters, fleet-unit lookup).
  Add new codes there, not inline in pages.
- Per professor feedback (2026-07): the raw-telemetry page was removed (admins don't need it);
  Metrics shows combined compliance of the variables (not per-variable); emergency alerts are
  validated against the trigger conditions defined in the Raspberry's
  `engine/emergencydetector.py` (via `trigger_params.reasons`); Settings differentiates
  `admin` vs `empresa` roles; devices are disabled (`disabled_at`), never deleted.
