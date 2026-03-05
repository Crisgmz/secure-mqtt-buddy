export interface FatigueData {
  fatigueLevel: number;
  ear: number;
  mar: number;
  perclos: number;
  blinksPerMin: number;
  pitch: number;
  yaw: number;
  roll: number;
  totalBlinks: number;
  yawns: number;
  microsleeps: number;
  headbobs: number;
}

export type DashboardEventType = 'blink' | 'yawn' | 'microsleep' | 'headbob';

export interface DashboardTimelineEvent {
  time: Date;
  type: DashboardEventType;
}

export type DashboardLogType = 'info' | 'warning' | 'danger';

export interface DashboardLogEntry {
  id: string;
  time: Date;
  message: string;
  type: DashboardLogType;
}

export interface DashboardState {
  data: FatigueData;
  timelineEvents: DashboardTimelineEvent[];
  logEntries: DashboardLogEntry[];
  lastUpdate: Date | null;
}

const STORAGE_KEY = 'secure-mqtt-buddy-dashboard-state-v1';
const MAX_TIMELINE_EVENTS = 50;
const MAX_LOG_ENTRIES = 100;

const DEFAULT_DATA: FatigueData = {
  fatigueLevel: 0,
  ear: 0,
  mar: 0,
  perclos: 0,
  blinksPerMin: 0,
  pitch: 0,
  yaw: 0,
  roll: 0,
  totalBlinks: 0,
  yawns: 0,
  microsleeps: 0,
  headbobs: 0,
};

const EVENT_TYPES: DashboardEventType[] = ['blink', 'yawn', 'microsleep', 'headbob'];
const LOG_TYPES: DashboardLogType[] = ['info', 'warning', 'danger'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function toDate(value: unknown): Date | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function toTimelineEvent(value: unknown): DashboardTimelineEvent | null {
  if (!isRecord(value)) return null;
  const time = toDate(value.time);
  const type = value.type;
  if (!time || typeof type !== 'string' || !EVENT_TYPES.includes(type as DashboardEventType)) {
    return null;
  }
  return { time, type: type as DashboardEventType };
}

function toLogEntry(value: unknown): DashboardLogEntry | null {
  if (!isRecord(value)) return null;
  const time = toDate(value.time);
  const id = value.id;
  const message = value.message;
  const type = value.type;

  if (
    !time ||
    typeof id !== 'string' ||
    typeof message !== 'string' ||
    typeof type !== 'string' ||
    !LOG_TYPES.includes(type as DashboardLogType)
  ) {
    return null;
  }

  return {
    id,
    time,
    message,
    type: type as DashboardLogType,
  };
}

function getDefaultState(): DashboardState {
  return {
    data: { ...DEFAULT_DATA },
    timelineEvents: [],
    logEntries: [],
    lastUpdate: null,
  };
}

export function loadDashboardState(): DashboardState {
  if (typeof window === 'undefined') {
    return getDefaultState();
  }

  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return getDefaultState();
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return getDefaultState();
    }

    const dataRecord = isRecord(parsed.data) ? parsed.data : {};
    const data: FatigueData = {
      fatigueLevel: toFiniteNumber(dataRecord.fatigueLevel) ?? DEFAULT_DATA.fatigueLevel,
      ear: toFiniteNumber(dataRecord.ear) ?? DEFAULT_DATA.ear,
      mar: toFiniteNumber(dataRecord.mar) ?? DEFAULT_DATA.mar,
      perclos: toFiniteNumber(dataRecord.perclos) ?? DEFAULT_DATA.perclos,
      blinksPerMin: toFiniteNumber(dataRecord.blinksPerMin) ?? DEFAULT_DATA.blinksPerMin,
      pitch: toFiniteNumber(dataRecord.pitch) ?? DEFAULT_DATA.pitch,
      yaw: toFiniteNumber(dataRecord.yaw) ?? DEFAULT_DATA.yaw,
      roll: toFiniteNumber(dataRecord.roll) ?? DEFAULT_DATA.roll,
      totalBlinks: toFiniteNumber(dataRecord.totalBlinks) ?? DEFAULT_DATA.totalBlinks,
      yawns: toFiniteNumber(dataRecord.yawns) ?? DEFAULT_DATA.yawns,
      microsleeps: toFiniteNumber(dataRecord.microsleeps) ?? DEFAULT_DATA.microsleeps,
      headbobs: toFiniteNumber(dataRecord.headbobs) ?? DEFAULT_DATA.headbobs,
    };

    const timelineEventsSource = Array.isArray(parsed.timelineEvents) ? parsed.timelineEvents : [];
    const logEntriesSource = Array.isArray(parsed.logEntries) ? parsed.logEntries : [];

    const timelineEvents = timelineEventsSource
      .map(toTimelineEvent)
      .filter((event): event is DashboardTimelineEvent => event !== null)
      .slice(-MAX_TIMELINE_EVENTS);

    const logEntries = logEntriesSource
      .map(toLogEntry)
      .filter((entry): entry is DashboardLogEntry => entry !== null)
      .slice(0, MAX_LOG_ENTRIES);

    const lastUpdate = toDate(parsed.lastUpdate);

    return {
      data,
      timelineEvents,
      logEntries,
      lastUpdate,
    };
  } catch {
    return getDefaultState();
  }
}

export function saveDashboardState(state: DashboardState): void {
  if (typeof window === 'undefined') return;

  const serializableState = {
    data: state.data,
    timelineEvents: state.timelineEvents.slice(-MAX_TIMELINE_EVENTS).map((event) => ({
      ...event,
      time: event.time.toISOString(),
    })),
    logEntries: state.logEntries.slice(0, MAX_LOG_ENTRIES).map((entry) => ({
      ...entry,
      time: entry.time.toISOString(),
    })),
    lastUpdate: state.lastUpdate ? state.lastUpdate.toISOString() : null,
  };

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(serializableState));
  } catch {
    // Ignore storage quota and serialization failures to avoid breaking dashboard rendering.
  }
}

export const dashboardStorageConfig = {
  maxTimelineEvents: MAX_TIMELINE_EVENTS,
  maxLogEntries: MAX_LOG_ENTRIES,
  defaultData: DEFAULT_DATA,
};
