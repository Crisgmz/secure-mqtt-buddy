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
  vehicle_id?: string | null;
  driver_id?: string | null;
  event_type?: string | null;
  severity?: number | string | null;
  fatigue_score?: number | null;
  parameter_value?: number | string | null;
  duration_ms?: number | null;
  ts?: string | null;
}

export interface EmergencyAlertRow {
  id?: number | string;
  session_id?: string | null;
  vehicle_id?: string | null;
  driver_id?: string | null;
  emergency_type?: string | null;
  fatigue_score?: number | null;
  ts?: string | null;
}

export interface MetricSummaryRow {
  id?: number | string;
  session_id?: string | null;
  vehicle_id?: string | null;
  driver_id?: string | null;
  ts?: string | null;
  fatigue_score?: number | null;
  perclos?: number | null;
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
    start_time: `gte.${sinceIso}`,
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
  return fetchRowsWithRange<SessionRow>(
    config,
    'sessions',
    { select: '*', order: 'start_time.desc', limit: String(limit) },
    [
      ['start_time', `gte.${fromIso}`],
      ['start_time', `lte.${toIso}`],
    ],
  );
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
