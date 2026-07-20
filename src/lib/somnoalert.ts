export interface SomnoAlertScore {
  fatigueScore: number | null;
  level: number | null;
  label: string | null;
  reasons: string[];
  maxFatigue: number | null;
  alertCount: number | null;
}

export interface SomnoAlertAlerts {
  active: boolean;
  level: number | null;
  reasons: string[];
  activeDurationS: number | null;
  peaks5m: number | null;
  peaks15m: number | null;
  peaks60m: number | null;
  emergencyCount5m: number | null;
  emergencyCount15m: number | null;
  emergencyCount60m: number | null;
}

export interface SomnoAlertEmergency {
  active: boolean;
  type: string | null;
  reasons: string[];
  fixedBuzzer: boolean | null;
}

export interface SomnoAlertSystemHealth {
  status: string | null;
  fps: number | null;
  calibrated: boolean | null;
  mqttConnected: boolean | null;
  mqttTransport: string | null;
  mqttPublishedCount: number | null;
  mqttDeliveredCount: number | null;
  mqttDroppedCount: number | null;
  supabaseEnabled: boolean | null;
  supabasePending: number | null;
  supabaseFlushed: number | null;
  supabaseFailed: number | null;
}

export interface SomnoAlertMetrics {
  ear: number | null;
  mar: number | null;
  perclos: number | null;
  blinksPerMin: number | null;
  pitch: number | null;
  yaw: number | null;
  roll: number | null;
}

export interface SomnoAlertTelemetry {
  vehicleId: string;
  driverId: string;
  sessionId: string | null;
  timestamp: Date;
  receivedAt: Date;
  topic: string;
  rawPayload: string;
  raw: Record<string, unknown>;
  score: SomnoAlertScore;
  alerts: SomnoAlertAlerts;
  emergency: SomnoAlertEmergency;
  system: SomnoAlertSystemHealth;
  metrics: SomnoAlertMetrics;
  riskLabel: string;
}

export interface SupabaseTelemetrySeed {
  topic?: string | null;
  payload: unknown;
  ts?: string | number | null;
  vehicleId?: string | null;
  driverId?: string | null;
  sessionId?: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function toBoolean(value: unknown): boolean | null {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    if (value === 'true') return true;
    if (value === 'false') return false;
  }
  return null;
}

function toStringValue(value: unknown): string | null {
  if (typeof value === 'string' && value.trim() !== '') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => toStringValue(entry))
    .filter((entry): entry is string => entry !== null);
}

const TELEMETRY_LABEL_TRANSLATIONS: Record<string, string> = {
  normal: 'NORMAL',
  low: 'BAJO',
  medium: 'MEDIO',
  high: 'ALTO',
  critical: 'CRITICO',
  connected: 'Conectado',
  disconnected: 'Desconectado',
  active: 'Activo',
  inactive: 'Inactivo',
  enabled: 'Activo',
  disabled: 'Desactivado',
  online: 'En linea',
  offline: 'Fuera de linea',
  resolved: 'Resuelta',
  unresolved: 'Sin resolver',
  automatic: 'Automatica',
  manual: 'Manual',
  drowsy: 'Somnolencia',
  drowsiness: 'Somnolencia',
  microsleep: 'Microsueno',
  fatigue: 'Fatiga',
  fatigue_high: 'Fatiga alta',
  fatigue_medium: 'Fatiga media',
  fatigue_low: 'Fatiga baja',
  yawning: 'Bostezo',
  yawn: 'Bostezo',
  blink: 'Parpadeo',
  blink_rate_high: 'Frecuencia alta de parpadeo',
  eyes_closed: 'Ojos cerrados',
  eye_closure: 'Cierre de ojos',
  head_drop: 'Cabeceo',
  distracted: 'Distraccion',
  distraction: 'Distraccion',
  camera_blocked: 'Camara bloqueada',
  poor_lighting: 'Iluminacion deficiente',
  no_face_detected: 'Sin rostro detectado',
  emergency: 'Emergencia',
  warning: 'Alerta',
  alert: 'Alerta',
  calibrating: 'Calibrando',
  ready: 'Listo',
  running: 'En ejecucion',
  idle: 'En espera',
};

function normalizeTranslationKey(value: string): string {
  return value.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function prettifyTelemetryLabel(value: string): string {
  const normalized = value.trim().replace(/[_-]+/g, ' ');
  if (normalized === '') return value;
  return normalized
    .split(/\s+/)
    .map((word) => {
      if (word.length <= 2) return word.toLowerCase();
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

export function translateTelemetryLabel(value: string | null | undefined): string | null {
  if (!value || value.trim() === '') return null;

  const trimmed = value.trim();
  const direct = TELEMETRY_LABEL_TRANSLATIONS[normalizeTranslationKey(trimmed)];
  if (direct) return direct;

  if (/^[A-Z0-9_ -]+$/.test(trimmed)) {
    const translated = TELEMETRY_LABEL_TRANSLATIONS[normalizeTranslationKey(trimmed)];
    if (translated) return translated;
  }

  return prettifyTelemetryLabel(trimmed);
}

function translateTelemetryReasons(reasons: string[]): string[] {
  return reasons.map((reason) => translateTelemetryLabel(reason) ?? reason);
}

function parseTelemetryTimestamp(value: unknown, fallback: Date): Date {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value > 1_000_000_000_000 ? value : value * 1000);
  }

  if (typeof value === 'string' && value.trim() !== '') {
    const numeric = Number(value);
    if (Number.isFinite(numeric)) {
      return new Date(numeric > 1_000_000_000_000 ? numeric : numeric * 1000);
    }

    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }

  return fallback;
}

function parsePayload(value: unknown): Record<string, unknown> | null {
  if (isRecord(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    try {
      const parsed: unknown = JSON.parse(value);
      return isRecord(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

function getNestedRecord(source: Record<string, unknown>, key: string): Record<string, unknown> {
  return isRecord(source[key]) ? (source[key] as Record<string, unknown>) : {};
}

export function getRiskLabel(level: number | null, emergencyActive: boolean): string {
  if (emergencyActive || level === 4) return 'CRITICO';
  if (level === 3) return 'ALTO';
  if (level === 2) return 'MEDIO';
  if (level === 1) return 'BAJO';
  return 'NORMAL';
}

export function isVehicleOnline(lastSeen: Date, referenceTime: Date = new Date()): boolean {
  return referenceTime.getTime() - lastSeen.getTime() < 20_000;
}

export function normalizeSomnoAlertTelemetry(
  rawPayload: string,
  topic: string,
  receivedAt: Date,
): SomnoAlertTelemetry | null {
  const payload = parsePayload(rawPayload);
  if (!payload) return null;

  const score = getNestedRecord(payload, 'score');
  const alerts = getNestedRecord(payload, 'alerts');
  const emergency = getNestedRecord(payload, 'emergency');
  const alertMemory = getNestedRecord(payload, 'alert_memory');
  const peaks = getNestedRecord(alertMemory, 'peaks');
  const emergencyCounts = getNestedRecord(alertMemory, 'emergency_counts');
  const sys = getNestedRecord(payload, 'sys');
  const mqttState = getNestedRecord(sys, 'mqtt');
  const supabaseState = getNestedRecord(sys, 'supabase');
  const metrics = getNestedRecord(payload, 'metrics');

  const timestamp = parseTelemetryTimestamp(payload.ts, receivedAt);
  const vehicleId =
    toStringValue(payload.v) ??
    toStringValue(payload.vehicle_id) ??
    toStringValue(payload.vehicleId) ??
    'sin-vehiculo';
  const driverId =
    toStringValue(payload.d) ??
    toStringValue(payload.driver_id) ??
    toStringValue(payload.driverId) ??
    'sin-conductor';
  const emergencyActive =
    toBoolean(emergency.active) ??
    toBoolean(emergency.emergencyflag) ??
    false;
  const scoreLevel = toNumber(score.level) ?? toNumber(alerts.level);

  return {
    vehicleId,
    driverId,
    sessionId:
      toStringValue(payload.session_id) ??
      toStringValue(payload.sessionId) ??
      null,
    timestamp,
    receivedAt,
    topic,
    rawPayload,
    raw: payload,
    score: {
      fatigueScore:
        toNumber(score.fatigue_score) ??
        toNumber(payload.fatigue_score) ??
        toNumber(payload.fatigueLevel),
      level: scoreLevel,
      label: translateTelemetryLabel(toStringValue(score.label)),
      reasons: translateTelemetryReasons(toStringArray(score.reasons)),
      maxFatigue: toNumber(score.max_fatigue),
      alertCount: toNumber(score.alert_count),
    },
    alerts: {
      active: toBoolean(alerts.active) ?? false,
      level: toNumber(alerts.level),
      reasons: translateTelemetryReasons(toStringArray(alerts.reasons)),
      activeDurationS: toNumber(alertMemory.active_duration_s),
      peaks5m: toNumber(peaks['5m']),
      peaks15m: toNumber(peaks['15m']),
      peaks60m: toNumber(peaks['60m']),
      emergencyCount5m: toNumber(emergencyCounts['5m']),
      emergencyCount15m: toNumber(emergencyCounts['15m']),
      emergencyCount60m: toNumber(emergencyCounts['60m']),
    },
    emergency: {
      active: emergencyActive,
      type:
        translateTelemetryLabel(toStringValue(emergency.type)) ??
        translateTelemetryLabel(toStringValue(emergency.emergencytype)),
      reasons: translateTelemetryReasons(toStringArray(emergency.reasons)),
      fixedBuzzer: toBoolean(emergency.fixedbuzzer),
    },
    system: {
      status: translateTelemetryLabel(toStringValue(sys.status)),
      fps: toNumber(sys.fps),
      calibrated: toBoolean(sys.calibrated),
      mqttConnected: toBoolean(mqttState.connected),
      mqttTransport: translateTelemetryLabel(toStringValue(mqttState.transport)) ?? toStringValue(mqttState.transport),
      mqttPublishedCount: toNumber(mqttState.published_count),
      mqttDeliveredCount: toNumber(mqttState.delivered_count),
      mqttDroppedCount: toNumber(mqttState.dropped_count),
      supabaseEnabled: toBoolean(supabaseState.enabled),
      supabasePending: toNumber(supabaseState.pending),
      supabaseFlushed: toNumber(supabaseState.flushed),
      supabaseFailed: toNumber(supabaseState.failed),
    },
    metrics: {
      ear: toNumber(metrics.ear) ?? toNumber(payload.ear),
      mar: toNumber(metrics.mar) ?? toNumber(payload.mar),
      perclos: toNumber(metrics.perclos) ?? toNumber(payload.perclos),
      blinksPerMin:
        toNumber(metrics.blinks_per_min) ??
        toNumber(metrics.blinksPerMin) ??
        toNumber(payload.blinks_per_min),
      pitch: toNumber(metrics.pitch) ?? toNumber(payload.pitch),
      yaw: toNumber(metrics.yaw) ?? toNumber(payload.yaw),
      roll: toNumber(metrics.roll) ?? toNumber(payload.roll),
    },
    riskLabel: getRiskLabel(scoreLevel, emergencyActive),
  };
}

export function normalizeSupabaseTelemetry(seed: SupabaseTelemetrySeed): SomnoAlertTelemetry | null {
  const payload = parsePayload(seed.payload);
  if (!payload) return null;

  if (seed.vehicleId && payload.v === undefined && payload.vehicle_id === undefined && payload.vehicleId === undefined) {
    payload.v = seed.vehicleId;
  }
  if (seed.driverId && payload.d === undefined && payload.driver_id === undefined && payload.driverId === undefined) {
    payload.d = seed.driverId;
  }
  if (seed.sessionId && payload.session_id === undefined && payload.sessionId === undefined) {
    payload.session_id = seed.sessionId;
  }
  if (seed.ts !== undefined && payload.ts === undefined) {
    payload.ts = seed.ts;
  }

  return normalizeSomnoAlertTelemetry(
    JSON.stringify(payload),
    seed.topic ?? 'supabase/telemetry_raw',
    parseTelemetryTimestamp(seed.ts, new Date()),
  );
}

export function formatRelativeSeconds(date: Date, referenceTime: Date = new Date()): string {
  const seconds = Math.max(0, Math.round((referenceTime.getTime() - date.getTime()) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h`;
}

export function formatNullableNumber(value: number | null, digits = 0): string {
  if (value === null || Number.isNaN(value)) return 'N/D';
  return value.toFixed(digits);
}

export function formatReasonList(reasons: string[]): string {
  return reasons.length > 0 ? reasons.join(', ') : 'Sin motivos activos';
}
