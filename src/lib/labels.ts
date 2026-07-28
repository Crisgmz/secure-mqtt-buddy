// Etiquetas en español y formateo amigable de los datos técnicos del sistema.
// Los códigos (param_id, event_type, emergency_type, niveles) vienen del repo
// Raspberry (parametros/*.py, engine/*.py) — este módulo es la única fuente de
// traducción para todo el dashboard.

// ── Parámetros / razones de fatiga ──────────────────────────────────

export const PARAM_LABELS: Record<string, string> = {
  EAR: 'Apertura de ojos baja',
  EYE_CLOSED_MS: 'Ojos cerrados prolongados',
  PERCLOS: 'Ojos cerrados con frecuencia (PERCLOS)',
  BLINK_TC: 'Parpadeo lento',
  BLINK_FB: 'Frecuencia de parpadeo anormal',
  IBI: 'Pausas largas entre parpadeos',
  BLINK_AMPLITUDE: 'Parpadeo incompleto',
  REOPEN_SPEED: 'Reapertura lenta de ojos',
  FIXATION: 'Mirada fija prolongada',
  MAR: 'Apertura de boca (bostezo)',
  YAWN_FREQ: 'Bostezos frecuentes',
  YAWN_DUR: 'Bostezo prolongado',
  PITCH: 'Cabeceo (inclinación adelante)',
  ROLL: 'Inclinación lateral de cabeza',
  YAW: 'Giro de cabeza',
  HEAD_DROP_VELOCITY: 'Caída brusca de cabeza',
  HEAD_RECOVERY: 'Recuperación lenta de postura',
  HEAD_MICRO_OSC: 'Micro-oscilaciones de cabeza',
  LANDMARK_STABILITY: 'Inestabilidad facial',
  MUSCLE_TONE: 'Tono muscular bajo',
  FACIAL_ASYMMETRY: 'Asimetría facial',
  EYE_RUB: 'Frotado de ojos',
  FACE_TOUCH_FREQ: 'Toques frecuentes en la cara',
  TIME_ON_TASK: 'Tiempo de conducción prolongado',
  CIRCADIAN: 'Horario de riesgo (ritmo circadiano)',
  MONOTONY: 'Conducción monótona',
  ILLUMINATION: 'Iluminación deficiente',
};

export const paramLabel = (id: string | null | undefined): string => {
  if (!id) return '—';
  return PARAM_LABELS[id] ?? id.replace(/_/g, ' ').toLowerCase().replace(/^./, c => c.toUpperCase());
};

// Unidad y formato del valor medido de cada parámetro
export const formatParamValue = (id: string | null | undefined, value: number | null | undefined): string => {
  if (value === null || value === undefined) return '—';
  switch (id) {
    case 'EYE_CLOSED_MS':
    case 'BLINK_TC':
      return value >= 1000 ? `${(value / 1000).toFixed(1)} s` : `${Math.round(value)} ms`;
    case 'PERCLOS':
      return `${(value * 100).toFixed(0)}% del tiempo`;
    case 'BLINK_FB':
    case 'YAWN_FREQ':
    case 'FACE_TOUCH_FREQ':
      return `${value.toFixed(1)} por min`;
    case 'IBI':
    case 'FIXATION':
    case 'YAWN_DUR':
    case 'HEAD_RECOVERY':
      return `${value.toFixed(1)} s`;
    case 'PITCH':
    case 'ROLL':
    case 'YAW':
      return `${value.toFixed(0)}°`;
    case 'HEAD_DROP_VELOCITY':
      return `${value.toFixed(0)}°/s`;
    case 'TIME_ON_TASK':
      return formatMinutes(value);
    case 'EAR':
    case 'MAR':
    case 'BLINK_AMPLITUDE':
      return value.toFixed(2);
    default:
      return Number.isInteger(value) ? String(value) : value.toFixed(2);
  }
};

// ── Niveles de fatiga ───────────────────────────────────────────────

export const LEVEL_LABELS: Record<number, string> = {
  0: 'Normal',
  1: 'Fatiga',
  2: 'Somnolencia',
  3: 'Crítico',
  4: 'Emergencia',
};

// Acepta el número de nivel o la etiqueta cruda del payload (p. ej. "SOMNOLENCIA")
export const levelLabel = (level?: number | null, rawLabel?: string | null): string => {
  const fromRaw: Record<string, string> = {
    NORMAL: 'Normal',
    FATIGA: 'Fatiga',
    SOMNOLENCIA: 'Somnolencia',
    CRITICO: 'Crítico',
    EMERGENCIA: 'Emergencia',
  };
  if (rawLabel && fromRaw[rawLabel]) return fromRaw[rawLabel];
  if (level !== null && level !== undefined && LEVEL_LABELS[level]) return LEVEL_LABELS[level];
  return rawLabel ?? '—';
};

// ── Emergencias ─────────────────────────────────────────────────────

export const EMERGENCY_LABELS: Record<string, string> = {
  LOSS_OF_CONSCIOUSNESS: 'Pérdida de Conciencia',
  PROLONGED_HEAD_DOWN: 'Cabeza Abajo Prolongada',
  CONVULSIVE_PATTERN: 'Patrón Convulsivo',
  STROKE_PATTERN: 'Patrón de ACV',
  LATERAL_COLLAPSE: 'Colapso Lateral',
  DISSOCIATION: 'Disociación',
  FACE_OUT_OF_FRAME: 'Rostro Fuera de Cámara',
};

export const emergencyLabel = (type: string | null | undefined): string => {
  if (!type) return '—';
  return EMERGENCY_LABELS[type] ?? type.replace(/_/g, ' ').toLowerCase().replace(/^./, c => c.toUpperCase());
};

// Condición que debe cumplirse para que el detector de la Raspberry dispare
// cada tipo de emergencia (engine/emergencydetector.py del repo Raspberry).
export const EMERGENCY_CONDITIONS: Record<string, string> = {
  LOSS_OF_CONSCIOUSNESS: 'Ojos cerrados de forma continua ≥ 2 s',
  PROLONGED_HEAD_DOWN: 'Cabeza abajo (pitch ≤ −24°) sostenida ≥ 6 s',
  CONVULSIVE_PATTERN: 'Micro-oscilaciones de cabeza elevadas con landmarks faciales inestables',
  STROKE_PATTERN: 'Asimetría facial ≥ 0.09 con cabeza abajo',
  LATERAL_COLLAPSE: 'Inclinación lateral ≥ 45° con giro de cabeza ≥ 30°',
  DISSOCIATION: 'Mirada fija ≥ 15 s con parpadeo ≤ 4/min',
  FACE_OUT_OF_FRAME: 'Rostro fuera de cámara sin giro justificado',
};

export const RESOLUTION_LABELS: Record<string, string> = {
  auto: 'Automática',
  auto_recovered: 'Recuperación automática',
  manual: 'Manual',
  driver_recovered: 'El conductor se recuperó',
  operator: 'Atendida por operador',
};

export const resolutionLabel = (type: string | null | undefined): string => {
  if (!type) return 'Sin resolución';
  return RESOLUTION_LABELS[type] ?? type.replace(/_/g, ' ');
};

// ── Fechas, duraciones e identificadores ────────────────────────────

// "19 jul 2026, 14:30"
export const formatDateTime = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es-ES', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
};

export const formatTime = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
};

// segundos → "45 s" / "2 min 5 s" / "1 h 12 min"
export const formatSeconds = (seconds: number | null | undefined): string => {
  if (seconds === null || seconds === undefined) return '—';
  if (seconds < 60) return `${Math.round(seconds * 10) / 10} s`;
  const totalMin = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  if (totalMin < 60) return rest > 0 ? `${totalMin} min ${rest} s` : `${totalMin} min`;
  const hours = Math.floor(totalMin / 60);
  const min = totalMin % 60;
  return min > 0 ? `${hours} h ${min} min` : `${hours} h`;
};

// minutos → "45 min" / "1 h 12 min"
export const formatMinutes = (minutes: number | null | undefined): string => {
  if (minutes === null || minutes === undefined) return '—';
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return rest > 0 ? `${hours} h ${rest} min` : `${hours} h`;
};

// "ses_a1b2c3d4e5..." → "A1B2C3D4" (código corto legible para el operador)
export const shortSession = (id: string | null | undefined): string => {
  if (!id) return '—';
  return id.replace(/^ses_/i, '').slice(0, 8).toUpperCase();
};

// ── Unidad de flota ─────────────────────────────────────────────────
// Resuelve el vehicle_id crudo del MQTT a la numeración de flota registrada
// en Dispositivos (misma normalización que device_code en la base de datos).

interface FleetDevice {
  device_code: string | null;
  vehicle_id: string | null;
  name: string | null;
  fleet_number: string | null;
}

const normalizeCode = (value: string) => value.toUpperCase().replace(/[\s-]/g, '');

export const makeFleetLookup = (devices: FleetDevice[]) => {
  const map = new Map<string, FleetDevice>();
  for (const d of devices) {
    if (d.device_code) map.set(normalizeCode(d.device_code), d);
    if (d.vehicle_id) map.set(normalizeCode(d.vehicle_id), d);
  }
  return (vehicleId: string | null | undefined): { fleet: string; detail: string | null } => {
    if (!vehicleId) return { fleet: '—', detail: null };
    const device = map.get(normalizeCode(vehicleId));
    if (!device) return { fleet: vehicleId, detail: 'sin registrar en flota' };
    return {
      fleet: device.fleet_number || device.name || device.device_code || vehicleId,
      detail: vehicleId,
    };
  };
};

// ── Conductor ───────────────────────────────────────────────────────
// Resuelve el driver_id crudo (que viene en sessions/telemetria, p. ej.
// "driver_007") al nombre registrado en la tabla `drivers`.

interface DriverEntry {
  driver_code: string;
  name: string | null;
}

const normalizeDriverCode = (value: string) => value.trim().toLowerCase();

export const makeDriverLookup = (drivers: DriverEntry[]) => {
  const map = new Map<string, string>();
  for (const d of drivers) {
    if (d.driver_code) map.set(normalizeDriverCode(d.driver_code), d.name || d.driver_code);
  }
  return (driverId: string | null | undefined): { name: string; detail: string | null } => {
    if (!driverId) return { name: '—', detail: null };
    const name = map.get(normalizeDriverCode(driverId));
    if (!name) return { name: driverId, detail: null };
    return { name, detail: driverId };
  };
};
