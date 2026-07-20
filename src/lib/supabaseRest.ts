export interface SupabaseConfig {
  url: string;
  anonKey: string;
  schema: string;
  enabled: boolean;
}

export interface TelemetryRawRow {
  id?: number | string;
  vehicle_id?: string | null;
  driver_id?: string | null;
  session_id?: string | null;
  topic?: string | null;
  ts?: string | number | null;
  created_at?: string | null;
  payload?: unknown;
}

export interface SessionRow {
  id?: number | string;
  session_id?: string | null;
  vehicle_id?: string | null;
  driver_id?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  updated_at?: string | null;
  max_fatigue?: number | null;
  alert_count?: number | null;
}

export interface EventRow {
  id?: number | string;
  session_id?: string | null;
  event_type?: string | null;
  severity_level?: number | string | null;
  severity?: number | string | null;
  fatigue_score?: number | null;
  param_id?: string | null;
  param_value?: number | string | null;
  parameter_value?: number | string | null;
  duration_ms?: number | null;
  ts?: string | null;
  payload?: unknown;
  created_at?: string | null;
}

export interface EmergencyAlertRow {
  id?: number | string;
  session_id?: string | null;
  emergency_type?: string | null;
  trigger_params?: unknown;
  duration_seconds?: number | null;
  resolved_at?: string | null;
  resolution_type?: string | null;
  fatigue_score?: number | null;
  ts?: string | null;
  payload?: unknown;
  created_at?: string | null;
}

export interface MetricSummaryRow {
  id?: number | string;
  session_id?: string | null;
  ts?: string | null;
  avg_ear?: number | null;
  avg_mar?: number | null;
  avg_pitch?: number | null;
  fatigue_score?: number | null;
  fatigue_level?: number | null;
  fatigue_label?: string | null;
  perclos?: number | null;
  blink_freq?: number | null;
  illumination?: string | null;
  time_on_task?: number | null;
  monotony_index?: number | null;
  payload?: unknown;
  created_at?: string | null;
}

function getEnvValue(value: string | boolean | undefined): string {
  return typeof value === 'string' ? value : '';
}

export function getSupabaseConfigFromEnv(): SupabaseConfig {
  const url = getEnvValue(import.meta.env.VITE_SUPABASE_URL).trim();
  const anonKey = getEnvValue(import.meta.env.VITE_SUPABASE_ANON_KEY).trim();
  const schema = getEnvValue(import.meta.env.VITE_SUPABASE_SCHEMA).trim() || 'public';

  return {
    url,
    anonKey,
    schema,
    enabled: url !== '' && anonKey !== '',
  };
}

function buildUrl(config: SupabaseConfig, table: string, params: Record<string, string>): string {
  const url = new URL(`/rest/v1/${table}`, config.url);
  Object.entries(params).forEach(([key, value]) => {
    url.searchParams.set(key, value);
  });
  return url.toString();
}

async function fetchRows<T>(
  config: SupabaseConfig,
  table: string,
  params: Record<string, string>,
): Promise<T[]> {
  if (!config.enabled) return [];

  const response = await fetch(buildUrl(config, table, params), {
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${config.anonKey}`,
      Accept: 'application/json',
      'Accept-Profile': config.schema,
    },
  });

  if (!response.ok) {
    throw new Error(`Supabase ${table}: ${response.status} ${response.statusText}`);
  }

  const data: unknown = await response.json();
  return Array.isArray(data) ? (data as T[]) : [];
}

async function fetchRowsWithRange<T>(
  config: SupabaseConfig,
  table: string,
  baseParams: Record<string, string>,
  rangeFilters: Array<[string, string]>,
): Promise<T[]> {
  if (!config.enabled) return [];

  const url = new URL(`/rest/v1/${table}`, config.url);
  Object.entries(baseParams).forEach(([key, value]) => {
    url.searchParams.set(key, value);
  });
  rangeFilters.forEach(([key, value]) => {
    url.searchParams.append(key, value);
  });

  const response = await fetch(url.toString(), {
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${config.anonKey}`,
      Accept: 'application/json',
      'Accept-Profile': config.schema,
    },
  });

  if (!response.ok) {
    throw new Error(`Supabase ${table}: ${response.status} ${response.statusText}`);
  }

  const data: unknown = await response.json();
  return Array.isArray(data) ? (data as T[]) : [];
}

export function fetchRecentTelemetry(config: SupabaseConfig, limit = 100): Promise<TelemetryRawRow[]> {
  return fetchRows<TelemetryRawRow>(config, 'telemetry_raw', {
    select: '*',
    order: 'ts.desc',
    limit: String(limit),
  });
}

export function fetchTelemetryRange(
  config: SupabaseConfig,
  fromIso: string,
  toIso: string,
  limit = 5000,
): Promise<TelemetryRawRow[]> {
  return fetchRowsWithRange<TelemetryRawRow>(
    config,
    'telemetry_raw',
    { select: '*', order: 'ts.desc', limit: String(limit) },
    [
      ['ts', `gte.${fromIso}`],
      ['ts', `lte.${toIso}`],
    ],
  );
}

export function fetchActiveSessions(config: SupabaseConfig): Promise<SessionRow[]> {
  return fetchRows<SessionRow>(config, 'sessions', {
    select: '*',
    end_time: 'is.null',
    order: 'updated_at.desc',
    limit: '100',
  });
}

export function fetchSessionsSince(
  config: SupabaseConfig,
  sinceIso: string,
  limit = 200,
): Promise<SessionRow[]> {
  return fetchRows<SessionRow>(config, 'sessions', {
    select: '*',
    start_time: `lte.${new Date().toISOString()}`,
    or: `(end_time.is.null,end_time.gte.${sinceIso})`,
    order: 'start_time.desc',
    limit: String(limit),
  });
}

export function fetchEventsSince(
  config: SupabaseConfig,
  sinceIso: string,
  limit = 500,
): Promise<EventRow[]> {
  return fetchRows<EventRow>(config, 'events', {
    select: '*',
    ts: `gte.${sinceIso}`,
    order: 'ts.desc',
    limit: String(limit),
  });
}

export function fetchEmergenciesSince(
  config: SupabaseConfig,
  sinceIso: string,
  limit = 200,
): Promise<EmergencyAlertRow[]> {
  return fetchRows<EmergencyAlertRow>(config, 'emergency_alerts', {
    select: '*',
    ts: `gte.${sinceIso}`,
    order: 'ts.desc',
    limit: String(limit),
  });
}

export function fetchMetricsSummarySince(
  config: SupabaseConfig,
  sinceIso: string,
  limit = 2000,
): Promise<MetricSummaryRow[]> {
  return fetchRows<MetricSummaryRow>(config, 'metrics_summary', {
    select: '*',
    ts: `gte.${sinceIso}`,
    order: 'ts.desc',
    limit: String(limit),
  });
}

export function fetchSessionsRange(
  config: SupabaseConfig,
  fromIso: string,
  toIso: string,
  limit = 500,
): Promise<SessionRow[]> {
  return fetchRows<SessionRow>(config, 'sessions', {
    select: '*',
    start_time: `lte.${toIso}`,
    or: `(end_time.is.null,end_time.gte.${fromIso})`,
    order: 'start_time.desc',
    limit: String(limit),
  });
}

export function fetchEventsRange(
  config: SupabaseConfig,
  fromIso: string,
  toIso: string,
  limit = 1000,
): Promise<EventRow[]> {
  return fetchRowsWithRange<EventRow>(
    config,
    'events',
    { select: '*', order: 'ts.desc', limit: String(limit) },
    [
      ['ts', `gte.${fromIso}`],
      ['ts', `lte.${toIso}`],
    ],
  );
}

export function fetchEmergenciesRange(
  config: SupabaseConfig,
  fromIso: string,
  toIso: string,
  limit = 500,
): Promise<EmergencyAlertRow[]> {
  return fetchRowsWithRange<EmergencyAlertRow>(
    config,
    'emergency_alerts',
    { select: '*', order: 'ts.desc', limit: String(limit) },
    [
      ['ts', `gte.${fromIso}`],
      ['ts', `lte.${toIso}`],
    ],
  );
}

export function fetchMetricsSummaryRange(
  config: SupabaseConfig,
  fromIso: string,
  toIso: string,
  limit = 5000,
): Promise<MetricSummaryRow[]> {
  return fetchRowsWithRange<MetricSummaryRow>(
    config,
    'metrics_summary',
    { select: '*', order: 'ts.desc', limit: String(limit) },
    [
      ['ts', `gte.${fromIso}`],
      ['ts', `lte.${toIso}`],
    ],
  );
}

export interface FleetRow {
  id: string;
  name: string;
  description?: string | null;
  created_at?: string | null;
}

export interface DeviceRow {
  id: string;
  code: string;
  fleet_id?: string | null;
  vehicle_id?: string | null;
  alias?: string | null;
  status?: string | null;
  registered_at?: string | null;
}

export function fetchFleets(config: SupabaseConfig): Promise<FleetRow[]> {
  return fetchRows<FleetRow>(config, 'fleets', {
    select: '*',
    order: 'name.asc',
    limit: '200',
  });
}

export function fetchDevices(config: SupabaseConfig): Promise<DeviceRow[]> {
  return fetchRows<DeviceRow>(config, 'devices', {
    select: '*',
    order: 'code.asc',
    limit: '500',
  });
}

export function fetchDevicesByFleet(config: SupabaseConfig, fleetId: string): Promise<DeviceRow[]> {
  return fetchRows<DeviceRow>(config, 'devices', {
    select: '*',
    fleet_id: `eq.${fleetId}`,
    order: 'code.asc',
    limit: '500',
  });
}

async function writeRows<T>(
  config: SupabaseConfig,
  method: 'POST' | 'PATCH' | 'DELETE',
  table: string,
  params: Record<string, string>,
  body?: unknown,
): Promise<T[]> {
  if (!config.enabled) {
    throw new Error('Supabase no esta configurado.');
  }

  const response = await fetch(buildUrl(config, table, params), {
    method,
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${config.anonKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'Accept-Profile': config.schema,
      'Content-Profile': config.schema,
      Prefer: 'return=representation',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(
      `Supabase ${table}: ${response.status} ${response.statusText}${detail ? ` - ${detail}` : ''}`,
    );
  }

  const data: unknown = await response.json().catch(() => []);
  return Array.isArray(data) ? (data as T[]) : [];
}

/**
 * Busca un dispositivo por su codigo unico. Devuelve null si no existe.
 * Es la validacion del "registro por codigo": el operador teclea el codigo y
 * se compara contra la tabla `devices`.
 */
export function findDeviceByCode(config: SupabaseConfig, code: string): Promise<DeviceRow | null> {
  const trimmed = code.trim();
  if (trimmed === '') return Promise.resolve(null);

  return fetchRows<DeviceRow>(config, 'devices', {
    select: '*',
    code: `eq.${trimmed}`,
    limit: '1',
  }).then((rows) => rows[0] ?? null);
}

/**
 * Asocia un dispositivo existente a una flota y lo marca como activo.
 */
export async function assignDeviceToFleet(
  config: SupabaseConfig,
  deviceId: string,
  fleetId: string,
): Promise<DeviceRow | null> {
  const rows = await writeRows<DeviceRow>(
    config,
    'PATCH',
    'devices',
    { id: `eq.${deviceId}` },
    { fleet_id: fleetId, status: 'activo' },
  );
  return rows[0] ?? null;
}

/**
 * Crea una nueva flota.
 */
export async function createFleet(
  config: SupabaseConfig,
  input: { name: string; description?: string | null },
): Promise<FleetRow | null> {
  const rows = await writeRows<FleetRow>(
    config,
    'POST',
    'fleets',
    { select: '*' },
    { name: input.name.trim(), description: input.description?.trim() || null },
  );
  return rows[0] ?? null;
}

/**
 * Elimina una flota. Los dispositivos quedan sin flota (fleet_id = null).
 */
export async function deleteFleet(config: SupabaseConfig, fleetId: string): Promise<void> {
  await writeRows(config, 'DELETE', 'fleets', { id: `eq.${fleetId}` });
}
