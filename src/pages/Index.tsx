import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Clock3,
  Database,
  FileDown,
  History,
  Radio,
  Settings2,
  ShieldAlert,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ConnectionForm } from '@/components/ConnectionForm';
import { TopicManager } from '@/components/TopicManager';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
} from 'recharts';
import { useMqtt, type MqttConfig } from '@/hooks/useMqtt';
import {
  clearLegacyDemoState,
  loadAdminPreferences,
  saveAdminPreferences,
} from '@/lib/adminStorage';
import {
  fetchActiveSessions,
  fetchEmergenciesRange,
  fetchEmergenciesSince,
  fetchEventsRange,
  fetchEventsSince,
  fetchMetricsSummaryRange,
  fetchMetricsSummarySince,
  fetchRecentTelemetry,
  fetchSessionsRange,
  fetchSessionsSince,
  getSupabaseConfigFromEnv,
  type EmergencyAlertRow,
  type EventRow,
  type MetricSummaryRow,
  type SessionRow,
} from '@/lib/supabaseRest';
import { exportReportToExcel, exportReportToPdf } from '@/lib/reportExport';
import {
  formatNullableNumber,
  formatReasonList,
  formatRelativeSeconds,
  getRiskLabel,
  isVehicleOnline,
  normalizeSomnoAlertTelemetry,
  normalizeSupabaseTelemetry,
  type SomnoAlertTelemetry,
} from '@/lib/somnoalert';

interface AlertFeedItem {
  id: string;
  timestamp: Date;
  vehicleId: string;
  driverId: string;
  source: 'mqtt' | 'events' | 'emergency_alerts';
  severity: string;
  kind: string;
  score: string;
  duration: string;
  detail: string;
}

interface SessionViewModel {
  sessionId: string;
  vehicleId: string;
  driverId: string;
  startTime: Date | null;
  endTime: Date | null;
  durationMinutes: number | null;
  maxFatigue: number | null;
  alertCount: number;
  avgPerclos: number | null;
  avgFatigue: number | null;
  emergencyCount: number;
}

interface DriverRiskProfile {
  driverId: string;
  sessions: number;
  maxFatigue: number;
  totalAlerts: number;
  emergencyCount: number;
  avgFatigue: number | null;
  avgPerclos: number | null;
  topEvents: string[];
  vehicles: string[];
  currentRisk: string;
}

interface HourlyBucket {
  hour: string;
  total: number;
}

type SectionKey = 'monitor' | 'alertas' | 'sesiones' | 'conductores' | 'historico' | 'configuracion';

const DEMO_MQTT_USERNAME = 'Cristian';
const DEMO_MQTT_PASSWORD = 'Noviembre0824@';
const MQTT_ALERT_HISTORY_KEY = 'somnoalert-mqtt-alert-history-v1';
const MQTT_ALERT_HISTORY_LIMIT = 200;

function parseBooleanEnv(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  return fallback;
}

function parseNumberEnv(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function createDefaultMqttConfig(): MqttConfig {
  return {
    host: import.meta.env.VITE_EMQX_HOST?.trim() ?? '',
    port: parseNumberEnv(import.meta.env.VITE_EMQX_PORT, 8084),
    username: import.meta.env.VITE_EMQX_USERNAME?.trim() || DEMO_MQTT_USERNAME,
    password: import.meta.env.VITE_EMQX_PASSWORD?.trim() || DEMO_MQTT_PASSWORD,
    clientId:
      import.meta.env.VITE_MQTT_CLIENT_ID?.trim() || 'somnoalert-admin-web-01',
    topic:
      import.meta.env.VITE_MQTT_SUBSCRIBE_TOPIC?.trim() || 'fleet/+/telemetry',
    transport: 'websockets',
    tls: parseBooleanEnv(import.meta.env.VITE_EMQX_TLS, true),
    wsPath: import.meta.env.VITE_MQTT_WS_PATH?.trim() || '/mqtt',
    qos: parseNumberEnv(import.meta.env.VITE_MQTT_QOS, 1),
  };
}

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

function isoMinutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60 * 1000).toISOString();
}

function parseDate(value: string | number | null | undefined): Date | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value > 1_000_000_000_000 ? value : value * 1000);
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const numeric = Number(value);
    if (Number.isFinite(numeric)) {
      return new Date(numeric > 1_000_000_000_000 ? numeric : numeric * 1000);
    }
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

function formatDateTime(value: Date | null): string {
  return value ? value.toLocaleString('es-DO') : 'N/D';
}

function formatMinutes(minutes: number | null): string {
  if (minutes === null || Number.isNaN(minutes)) return 'N/D';
  if (minutes <= 0) return '0 min';
  const hours = Math.floor(minutes / 60);
  const remainder = Math.round(minutes % 60);
  return hours > 0 ? `${hours} h ${remainder} min` : `${remainder} min`;
}

function formatDurationMs(durationMs: number | null | undefined): string {
  if (!durationMs || durationMs <= 0) return 'N/D';
  return `${(durationMs / 1000).toFixed(1)} s`;
}

function formatMessageAge(date: Date, referenceTime: Date = new Date()): string {
  const diffMs = Math.max(0, referenceTime.getTime() - date.getTime());
  if (diffMs < 1000) return `${diffMs} ms`;
  const diffSeconds = diffMs / 1000;
  return `${diffSeconds.toFixed(diffSeconds < 10 ? 1 : 0)} s`;
}

function getTelemetrySessionKey(telemetry: SomnoAlertTelemetry): string {
  return telemetry.sessionId ?? `${telemetry.vehicleId}:${telemetry.driverId}`;
}

function loadStoredAlertHistory(): AlertFeedItem[] {
  if (typeof window === 'undefined') return [];

  try {
    const raw = window.localStorage.getItem(MQTT_ALERT_HISTORY_KEY);
    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .map((item) => {
        if (typeof item !== 'object' || item === null) return null;
        const record = item as Record<string, unknown>;
        const timestamp = parseDate(record.timestamp as string | number | null | undefined);
        if (!timestamp) return null;

        return {
          id: String(record.id ?? ''),
          timestamp,
          vehicleId: String(record.vehicleId ?? 'sin-vehiculo'),
          driverId: String(record.driverId ?? 'sin-conductor'),
          source: (record.source as AlertFeedItem['source']) ?? 'mqtt',
          severity: String(record.severity ?? 'N/D'),
          kind: String(record.kind ?? 'Alerta'),
          score: String(record.score ?? 'N/D'),
          duration: String(record.duration ?? 'N/D'),
          detail: String(record.detail ?? ''),
        } satisfies AlertFeedItem;
      })
      .filter((item): item is AlertFeedItem => item !== null)
      .slice(0, MQTT_ALERT_HISTORY_LIMIT);
  } catch {
    return [];
  }
}

function buildTelemetrySessionViewModels(
  telemetryRows: SomnoAlertTelemetry[],
  referenceTime: Date,
): SessionViewModel[] {
  const grouped = new Map<string, SomnoAlertTelemetry[]>();

  telemetryRows.forEach((row) => {
    const key = getTelemetrySessionKey(row);
    const bucket = grouped.get(key);
    if (bucket) {
      bucket.push(row);
    } else {
      grouped.set(key, [row]);
    }
  });

  return Array.from(grouped.entries())
    .map(([key, rows]) => {
      const ordered = [...rows].sort((left, right) => left.timestamp.getTime() - right.timestamp.getTime());
      const first = ordered[0];
      const last = ordered[ordered.length - 1];
      const latestAlertCount = last.score.alertCount ?? null;
      const activeAlertSamples = ordered.filter((row) => row.alerts.active).length;
      const emergencySamples = ordered.filter((row) => row.emergency.active).length;

      return {
        sessionId: key,
        vehicleId: last.vehicleId,
        driverId: last.driverId,
        startTime: first.timestamp,
        endTime: isVehicleOnline(last.timestamp, referenceTime) ? null : last.timestamp,
        durationMinutes: Math.max(0, (last.timestamp.getTime() - first.timestamp.getTime()) / 60_000),
        maxFatigue: ordered.reduce(
          (max, row) => Math.max(max, row.score.maxFatigue ?? row.score.fatigueScore ?? 0),
          0,
        ),
        alertCount: latestAlertCount ?? activeAlertSamples,
        avgPerclos: average(ordered.map((row) => row.metrics.perclos)),
        avgFatigue: average(ordered.map((row) => row.score.fatigueScore)),
        emergencyCount: emergencySamples,
      };
    })
    .sort((left, right) => {
      const leftTime = left.endTime ?? left.startTime ?? new Date(0);
      const rightTime = right.endTime ?? right.startTime ?? new Date(0);
      return rightTime.getTime() - leftTime.getTime();
    });
}

function buildTelemetryFatigueSummary(
  telemetryRows: SomnoAlertTelemetry[],
  sinceTime: Date,
): Array<{ sessionId: string; avgScore: number | null; maxScore: number; avgPerclos: number | null }> {
  const recent = telemetryRows.filter((row) => row.timestamp >= sinceTime);
  const grouped = new Map<string, SomnoAlertTelemetry[]>();

  recent.forEach((row) => {
    const key = getTelemetrySessionKey(row);
    const bucket = grouped.get(key);
    if (bucket) {
      bucket.push(row);
    } else {
      grouped.set(key, [row]);
    }
  });

  return Array.from(grouped.entries())
    .map(([sessionId, rows]) => ({
      sessionId,
      avgScore: average(rows.map((row) => row.score.fatigueScore)),
      maxScore: rows.reduce((max, row) => Math.max(max, row.score.fatigueScore ?? 0), 0),
      avgPerclos: average(rows.map((row) => row.metrics.perclos)),
    }))
    .sort((left, right) => right.maxScore - left.maxScore)
    .slice(0, 5);
}

function average(values: Array<number | null | undefined>): number | null {
  const filtered = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  if (filtered.length === 0) return null;
  return filtered.reduce((sum, value) => sum + value, 0) / filtered.length;
}

function getErrorMessage(error: unknown): string | null {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string' && error.trim() !== '') return error;
  return null;
}

function formatAlertSource(source: AlertFeedItem['source']): string {
  if (source === 'mqtt') return 'MQTT';
  if (source === 'events') return 'Eventos';
  return 'Emergencias';
}

function getBadgeVariantForRisk(risk: string): 'success' | 'warning' | 'destructive' | 'secondary' {
  if (risk === 'CRITICO' || risk === 'ALTO') return 'destructive';
  if (risk === 'MEDIO' || risk === 'BAJO') return 'warning';
  return 'success';
}

function getBadgeVariantForConnection(connected: boolean): 'success' | 'secondary' {
  return connected ? 'success' : 'secondary';
}

function severityToBadgeVariant(severity: string): 'destructive' | 'warning' | 'secondary' {
  const normalized = severity.toUpperCase();
  if (normalized.includes('EMERGENCIA') || normalized.includes('CRITICO') || normalized === '4' || normalized === '3') {
    return 'destructive';
  }
  if (normalized.includes('MEDIO') || normalized.includes('BAJO') || normalized === '2' || normalized === '1') {
    return 'warning';
  }
  return 'secondary';
}

function getSessionMetricsBySession(metrics: MetricSummaryRow[]): Map<string, MetricSummaryRow[]> {
  const map = new Map<string, MetricSummaryRow[]>();
  metrics.forEach((metric) => {
    const sessionId = metric.session_id ?? 'sin-session';
    const bucket = map.get(sessionId);
    if (bucket) {
      bucket.push(metric);
    } else {
      map.set(sessionId, [metric]);
    }
  });
  return map;
}

function countEmergenciesBySession(rows: EmergencyAlertRow[]): Map<string, number> {
  const counts = new Map<string, number>();
  rows.forEach((row) => {
    const key = row.session_id ?? 'sin-session';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return counts;
}

function countEventsByHour(events: EventRow[], emergencies: EmergencyAlertRow[]): HourlyBucket[] {
  const counts = new Map<string, number>();

  [...events, ...emergencies].forEach((row) => {
    const timestamp = parseDate(row.ts);
    if (!timestamp) return;
    const hour = `${timestamp.getHours().toString().padStart(2, '0')}:00`;
    counts.set(hour, (counts.get(hour) ?? 0) + 1);
  });

  return Array.from(counts.entries())
    .map(([hour, total]) => ({ hour, total }))
    .sort((left, right) => right.total - left.total)
    .slice(0, 6);
}

function buildSessionViewModels(
  sessions: SessionRow[],
  metrics: MetricSummaryRow[],
  emergencies: EmergencyAlertRow[],
): SessionViewModel[] {
  const metricsBySession = getSessionMetricsBySession(metrics);
  const emergencyCountBySession = countEmergenciesBySession(emergencies);

  return sessions.map((session) => {
    const sessionId = session.session_id ?? 'sin-session';
    const startTime = parseDate(session.start_time);
    const endTime = parseDate(session.end_time);
    const lastUpdate = parseDate(session.updated_at);
    const metricsRows = metricsBySession.get(sessionId) ?? [];
    const endReference = endTime ?? lastUpdate ?? new Date();
    const durationMinutes =
      startTime !== null ? Math.max(0, (endReference.getTime() - startTime.getTime()) / 60_000) : null;

    return {
      sessionId,
      vehicleId: session.vehicle_id ?? 'sin-vehiculo',
      driverId: session.driver_id ?? 'sin-conductor',
      startTime,
      endTime,
      durationMinutes,
      maxFatigue:
        typeof session.max_fatigue === 'number'
          ? session.max_fatigue
          : metricsRows.reduce((max, row) => Math.max(max, row.fatigue_score ?? 0), 0) || null,
      alertCount: typeof session.alert_count === 'number' ? session.alert_count : 0,
      avgPerclos: average(metricsRows.map((row) => row.perclos)),
      avgFatigue: average(metricsRows.map((row) => row.fatigue_score)),
      emergencyCount: emergencyCountBySession.get(sessionId) ?? 0,
    };
  });
}

function buildDriverProfiles(
  sessions: SessionViewModel[],
  events: EventRow[],
  emergencies: EmergencyAlertRow[],
): DriverRiskProfile[] {
  const profiles = new Map<string, DriverRiskProfile>();

  sessions.forEach((session) => {
    const key = session.driverId;
    const current = profiles.get(key) ?? {
      driverId: key,
      sessions: 0,
      maxFatigue: 0,
      totalAlerts: 0,
      emergencyCount: 0,
      avgFatigue: null,
      avgPerclos: null,
      topEvents: [],
      vehicles: [],
      currentRisk: 'NORMAL',
    };

    current.sessions += 1;
    current.maxFatigue = Math.max(current.maxFatigue, session.maxFatigue ?? 0);
    current.totalAlerts += session.alertCount;
    current.vehicles = Array.from(new Set([...current.vehicles, session.vehicleId]));
    current.avgFatigue = average([current.avgFatigue, session.avgFatigue]);
    current.avgPerclos = average([current.avgPerclos, session.avgPerclos]);

    profiles.set(key, current);
  });

  events.forEach((event) => {
    const key = event.driver_id ?? 'sin-conductor';
    const current = profiles.get(key) ?? {
      driverId: key,
      sessions: 0,
      maxFatigue: 0,
      totalAlerts: 0,
      emergencyCount: 0,
      avgFatigue: null,
      avgPerclos: null,
      topEvents: [],
      vehicles: [],
      currentRisk: 'NORMAL',
    };

    current.totalAlerts += 1;
    current.topEvents.push(event.event_type ?? 'evento');
    if (event.vehicle_id) {
      current.vehicles = Array.from(new Set([...current.vehicles, event.vehicle_id]));
    }

    profiles.set(key, current);
  });

  emergencies.forEach((emergency) => {
    const key = emergency.driver_id ?? 'sin-conductor';
    const current = profiles.get(key) ?? {
      driverId: key,
      sessions: 0,
      maxFatigue: 0,
      totalAlerts: 0,
      emergencyCount: 0,
      avgFatigue: null,
      avgPerclos: null,
      topEvents: [],
      vehicles: [],
      currentRisk: 'NORMAL',
    };

    current.emergencyCount += 1;
    if (emergency.vehicle_id) {
      current.vehicles = Array.from(new Set([...current.vehicles, emergency.vehicle_id]));
    }

    profiles.set(key, current);
  });

  return Array.from(profiles.values())
    .map((profile) => {
      const topEvents = Array.from(
        new Map(
          profile.topEvents.map((event) => [event, profile.topEvents.filter((entry) => entry === event).length]),
        ).entries(),
      )
        .sort((left, right) => right[1] - left[1])
        .slice(0, 3)
        .map(([event]) => event);

      const currentRisk = getRiskLabel(
        profile.maxFatigue >= 80 ? 4 : profile.maxFatigue >= 60 ? 3 : profile.maxFatigue >= 40 ? 2 : profile.maxFatigue >= 20 ? 1 : 0,
        profile.emergencyCount > 0,
      );

      return {
        ...profile,
        topEvents,
        currentRisk,
      };
    })
    .sort((left, right) => {
      if (right.emergencyCount !== left.emergencyCount) return right.emergencyCount - left.emergencyCount;
      if (right.maxFatigue !== left.maxFatigue) return right.maxFatigue - left.maxFatigue;
      return right.totalAlerts - left.totalAlerts;
    });
}

const Index = () => {
  const supabaseConfig = useMemo(() => getSupabaseConfigFromEnv(), []);
  const defaultMqttConfig = useMemo(() => createDefaultMqttConfig(), []);
  const [savedConfig, setSavedConfig] = useState<MqttConfig>(() => ({
    ...defaultMqttConfig,
    ...loadAdminPreferences(defaultMqttConfig).mqtt,
    password: loadAdminPreferences(defaultMqttConfig).mqtt.password ?? defaultMqttConfig.password,
  }));
  const [activeSection, setActiveSection] = useState<SectionKey>('monitor');
  const [clockMs, setClockMs] = useState(() => Date.now());
  const [mqttAlertHistory, setMqttAlertHistory] = useState<AlertFeedItem[]>(() => loadStoredAlertHistory());

  const [histDateFrom, setHistDateFrom] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d.toISOString().slice(0, 10);
  });
  const [histDateTo, setHistDateTo] = useState<string>(() => new Date().toISOString().slice(0, 10));

  const histFromIso = `${histDateFrom}T00:00:00.000Z`;
  const histToIso = `${histDateTo}T23:59:59.999Z`;

  const {
    status,
    messages,
    error,
    connect,
    disconnect,
    subscribe,
    unsubscribe,
    clearMessages,
    subscribedTopics,
  } = useMqtt();

  useEffect(() => {
    clearLegacyDemoState();
  }, []);

  useEffect(() => {
    const timerId = window.setInterval(() => {
      setClockMs(Date.now());
    }, 5_000);

    return () => window.clearInterval(timerId);
  }, []);

  const telemetryQuery = useQuery({
    queryKey: ['supabase', 'telemetry-raw'],
    enabled: supabaseConfig.enabled,
    queryFn: () => fetchRecentTelemetry(supabaseConfig, 100),
    refetchInterval: 15_000,
  });

  const activeSessionsQuery = useQuery({
    queryKey: ['supabase', 'sessions-active'],
    enabled: supabaseConfig.enabled,
    queryFn: () => fetchActiveSessions(supabaseConfig),
    refetchInterval: 30_000,
  });

  const sessionsQuery = useQuery({
    queryKey: ['supabase', 'sessions-7d'],
    enabled: supabaseConfig.enabled,
    queryFn: () => fetchSessionsSince(supabaseConfig, isoDaysAgo(7), 250),
    refetchInterval: 60_000,
  });

  const eventsQuery = useQuery({
    queryKey: ['supabase', 'events-7d'],
    enabled: supabaseConfig.enabled,
    queryFn: () => fetchEventsSince(supabaseConfig, isoDaysAgo(7), 600),
    refetchInterval: 30_000,
  });

  const emergenciesQuery = useQuery({
    queryKey: ['supabase', 'emergencies-7d'],
    enabled: supabaseConfig.enabled,
    queryFn: () => fetchEmergenciesSince(supabaseConfig, isoDaysAgo(7), 250),
    refetchInterval: 30_000,
  });

  const metricsQuery = useQuery({
    queryKey: ['supabase', 'metrics-7d'],
    enabled: supabaseConfig.enabled,
    queryFn: () => fetchMetricsSummarySince(supabaseConfig, isoDaysAgo(7), 2000),
    refetchInterval: 60_000,
  });

  const histSessionsQuery = useQuery({
    queryKey: ['supabase', 'hist-sessions', histDateFrom, histDateTo],
    enabled: supabaseConfig.enabled && activeSection === 'historico',
    queryFn: () => fetchSessionsRange(supabaseConfig, histFromIso, histToIso, 500),
  });

  const histEventsQuery = useQuery({
    queryKey: ['supabase', 'hist-events', histDateFrom, histDateTo],
    enabled: supabaseConfig.enabled && activeSection === 'historico',
    queryFn: () => fetchEventsRange(supabaseConfig, histFromIso, histToIso, 1000),
  });

  const histEmergenciesQuery = useQuery({
    queryKey: ['supabase', 'hist-emergencies', histDateFrom, histDateTo],
    enabled: supabaseConfig.enabled && activeSection === 'historico',
    queryFn: () => fetchEmergenciesRange(supabaseConfig, histFromIso, histToIso, 500),
  });

  const histMetricsQuery = useQuery({
    queryKey: ['supabase', 'hist-metrics', histDateFrom, histDateTo],
    enabled: supabaseConfig.enabled && activeSection === 'historico',
    queryFn: () => fetchMetricsSummaryRange(supabaseConfig, histFromIso, histToIso, 5000),
  });

  const mqttTelemetry = useMemo(
    () =>
      messages
        .map((message) => normalizeSomnoAlertTelemetry(message.payload, message.topic, message.timestamp))
        .filter((item): item is SomnoAlertTelemetry => item !== null),
    [messages],
  );

  useEffect(() => {
    const latestMessage = messages[0];
    if (!latestMessage) return;

    const telemetry = normalizeSomnoAlertTelemetry(
      latestMessage.payload,
      latestMessage.topic,
      latestMessage.timestamp,
    );
    if (!telemetry) return;

    const entries: AlertFeedItem[] = [];

    if (telemetry.alerts.active) {
      entries.push({
        id: `mqtt-alert-${telemetry.vehicleId}-${telemetry.timestamp.getTime()}`,
        timestamp: telemetry.timestamp,
        vehicleId: telemetry.vehicleId,
        driverId: telemetry.driverId,
        source: 'mqtt',
        severity: telemetry.riskLabel,
        kind: 'Alerta activa',
        score:
          telemetry.score.fatigueScore !== null
            ? `${telemetry.score.fatigueScore.toFixed(0)} pts`
            : 'N/D',
        duration:
          telemetry.alerts.activeDurationS !== null
            ? `${telemetry.alerts.activeDurationS.toFixed(1)} s`
            : 'N/D',
        detail: formatReasonList(telemetry.alerts.reasons),
      });
    }

    if (telemetry.emergency.active) {
      entries.push({
        id: `mqtt-emergency-${telemetry.vehicleId}-${telemetry.timestamp.getTime()}`,
        timestamp: telemetry.timestamp,
        vehicleId: telemetry.vehicleId,
        driverId: telemetry.driverId,
        source: 'mqtt',
        severity: 'EMERGENCIA',
        kind: telemetry.emergency.type ?? 'Emergencia activa',
        score:
          telemetry.score.fatigueScore !== null
            ? `${telemetry.score.fatigueScore.toFixed(0)} pts`
            : 'N/D',
        duration:
          telemetry.alerts.activeDurationS !== null
            ? `${telemetry.alerts.activeDurationS.toFixed(1)} s`
            : 'N/D',
        detail: formatReasonList(telemetry.emergency.reasons),
      });
    }

    if (entries.length === 0) return;

    setMqttAlertHistory((previous) => {
      const merged = [...entries, ...previous].filter(
        (entry, index, list) => list.findIndex((candidate) => candidate.id === entry.id) === index,
      );
      return merged.slice(0, MQTT_ALERT_HISTORY_LIMIT);
    });
  }, [messages]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const serializable = mqttAlertHistory.map((item) => ({
      ...item,
      timestamp: item.timestamp.toISOString(),
    }));
    window.localStorage.setItem(MQTT_ALERT_HISTORY_KEY, JSON.stringify(serializable));
  }, [mqttAlertHistory]);

  const historicalTelemetry = useMemo(
    () =>
      (telemetryQuery.data ?? [])
        .map((row) =>
          normalizeSupabaseTelemetry({
            payload: row.payload,
            topic: row.topic,
            ts: row.ts ?? row.created_at ?? null,
            vehicleId: row.vehicle_id,
            driverId: row.driver_id,
            sessionId: row.session_id,
          }),
        )
        .filter((item): item is SomnoAlertTelemetry => item !== null),
    [telemetryQuery.data],
  );

  const combinedTelemetryHistory = useMemo(
    () =>
      [...historicalTelemetry, ...mqttTelemetry].sort(
        (left, right) => right.timestamp.getTime() - left.timestamp.getTime(),
      ),
    [historicalTelemetry, mqttTelemetry],
  );

  const fleetTelemetry = useMemo(() => {
    const latestByVehicle = new Map<string, SomnoAlertTelemetry>();

    [...historicalTelemetry, ...mqttTelemetry].forEach((telemetry) => {
      const current = latestByVehicle.get(telemetry.vehicleId);
      if (!current || telemetry.timestamp.getTime() >= current.timestamp.getTime()) {
        latestByVehicle.set(telemetry.vehicleId, telemetry);
      }
    });

    return Array.from(latestByVehicle.values()).sort(
      (left, right) => right.timestamp.getTime() - left.timestamp.getTime(),
    );
  }, [historicalTelemetry, mqttTelemetry]);

  const now = useMemo(() => new Date(clockMs), [clockMs]);
  const onlineVehicles = fleetTelemetry.filter((vehicle) => isVehicleOnline(vehicle.timestamp, now));

  const fleetScoreChartData = useMemo(
    () =>
      fleetTelemetry.slice(0, 8).map((vehicle) => ({
        vehicleId: vehicle.vehicleId,
        score: vehicle.score.fatigueScore ?? 0,
        perclos: vehicle.metrics.perclos ?? 0,
      })),
    [fleetTelemetry],
  );

  const fleetEventsChartData = useMemo(
    () =>
      fleetTelemetry.slice(0, 8).map((vehicle) => ({
        vehicleId: vehicle.vehicleId,
        alertas5m: vehicle.alerts.peaks5m ?? 0,
        emergencias5m: vehicle.alerts.emergencyCount5m ?? 0,
      })),
    [fleetTelemetry],
  );

  const alertFeed = useMemo<AlertFeedItem[]>(() => {
    const eventItems = (eventsQuery.data ?? []).map((event) => ({
      id: `event-${event.id ?? event.ts ?? 'sin-id'}-${event.vehicle_id ?? 'sin-vehiculo'}-${event.event_type ?? 'evento'}`,
      timestamp: parseDate(event.ts) ?? new Date(),
      vehicleId: event.vehicle_id ?? 'sin-vehiculo',
      driverId: event.driver_id ?? 'sin-conductor',
      source: 'events' as const,
      severity: String(event.severity ?? 'N/D'),
      kind: event.event_type ?? 'Evento',
      score:
        typeof event.fatigue_score === 'number' ? `${event.fatigue_score.toFixed(0)} pts` : 'N/D',
      duration: formatDurationMs(event.duration_ms),
      detail:
        event.parameter_value !== undefined && event.parameter_value !== null
          ? `Valor parametro: ${event.parameter_value}`
          : 'Evento historico persistido en Supabase.',
    }));

    const emergencyItems = (emergenciesQuery.data ?? []).map((event) => ({
      id: `emergency-${event.id ?? event.ts ?? 'sin-id'}-${event.vehicle_id ?? 'sin-vehiculo'}-${event.emergency_type ?? 'emergencia'}`,
      timestamp: parseDate(event.ts) ?? new Date(),
      vehicleId: event.vehicle_id ?? 'sin-vehiculo',
      driverId: event.driver_id ?? 'sin-conductor',
      source: 'emergency_alerts' as const,
      severity: 'EMERGENCIA',
      kind: event.emergency_type ?? 'Emergencia',
      score:
        typeof event.fatigue_score === 'number' ? `${event.fatigue_score.toFixed(0)} pts` : 'N/D',
      duration: 'N/D',
      detail: 'Registro critico historico almacenado en emergency_alerts.',
    }));

    return [...mqttAlertHistory, ...eventItems, ...emergencyItems]
      .sort((left, right) => right.timestamp.getTime() - left.timestamp.getTime())
      .slice(0, 60);
  }, [emergenciesQuery.data, eventsQuery.data, mqttAlertHistory]);

  const fallbackSessionModels = useMemo(
    () => buildTelemetrySessionViewModels(combinedTelemetryHistory, now),
    [combinedTelemetryHistory, now],
  );

  const sessionModels = useMemo(() => {
    const supabaseSessions = buildSessionViewModels(
      sessionsQuery.data ?? [],
      metricsQuery.data ?? [],
      emergenciesQuery.data ?? [],
    );
    return supabaseSessions.length > 0 ? supabaseSessions : fallbackSessionModels;
  }, [emergenciesQuery.data, fallbackSessionModels, metricsQuery.data, sessionsQuery.data]);

  const activeSessionModels = useMemo(() => {
    const supabaseActiveSessions = buildSessionViewModels(
      activeSessionsQuery.data ?? [],
      metricsQuery.data ?? [],
      emergenciesQuery.data ?? [],
    );
    if (supabaseActiveSessions.length > 0) return supabaseActiveSessions;

    return fallbackSessionModels.filter((session) => session.endTime === null);
  }, [activeSessionsQuery.data, emergenciesQuery.data, fallbackSessionModels, metricsQuery.data]);

  const driverProfiles = useMemo(
    () => buildDriverProfiles(sessionModels, eventsQuery.data ?? [], emergenciesQuery.data ?? []),
    [emergenciesQuery.data, eventsQuery.data, sessionModels],
  );

  const usingSessionFallback =
    (sessionsQuery.data?.length ?? 0) === 0 && fallbackSessionModels.length > 0;
  const usingActiveSessionFallback =
    (activeSessionsQuery.data?.length ?? 0) === 0 && activeSessionModels.length > 0;
  const usingDriverFallback =
    (eventsQuery.data?.length ?? 0) === 0 &&
    (emergenciesQuery.data?.length ?? 0) === 0 &&
    (sessionsQuery.data?.length ?? 0) === 0 &&
    driverProfiles.length > 0;

  const supabaseErrorMessage = useMemo(() => {
    const errors = [
      telemetryQuery.error,
      activeSessionsQuery.error,
      sessionsQuery.error,
      eventsQuery.error,
      emergenciesQuery.error,
      metricsQuery.error,
    ]
      .map((item) => getErrorMessage(item))
      .filter((item): item is string => item !== null);

    return errors[0] ?? null;
  }, [
    activeSessionsQuery.error,
    emergenciesQuery.error,
    eventsQuery.error,
    metricsQuery.error,
    sessionsQuery.error,
    telemetryQuery.error,
  ]);

  const supabaseTableCounts = useMemo(
    () => ({
      telemetryRaw: telemetryQuery.data?.length ?? 0,
      sessions: sessionsQuery.data?.length ?? 0,
      events: eventsQuery.data?.length ?? 0,
      emergencyAlerts: emergenciesQuery.data?.length ?? 0,
      metricsSummary: metricsQuery.data?.length ?? 0,
    }),
    [
      emergenciesQuery.data,
      eventsQuery.data,
      metricsQuery.data,
      sessionsQuery.data,
      telemetryQuery.data,
    ],
  );

  const supabaseRowsLoaded = Object.values(supabaseTableCounts).reduce(
    (total, count) => total + count,
    0,
  );
  const supabaseHistoricalEmpty =
    supabaseConfig.enabled && supabaseErrorMessage === null && supabaseRowsLoaded === 0;

  const supabaseStatusMeta = useMemo(() => {
    if (!supabaseConfig.enabled) {
      return {
        badgeVariant: 'secondary' as const,
        badgeLabel: 'Pendiente',
        panelLabel: 'Supabase sin configurar',
        detail: 'Faltan VITE_SUPABASE_URL y/o VITE_SUPABASE_ANON_KEY.',
      };
    }

    if (supabaseErrorMessage) {
      return {
        badgeVariant: 'destructive' as const,
        badgeLabel: 'Con error',
        panelLabel: 'Supabase con error',
        detail: supabaseErrorMessage,
      };
    }

    if (supabaseRowsLoaded === 0) {
      return {
        badgeVariant: 'warning' as const,
        badgeLabel: 'Sin historico',
        panelLabel: 'Supabase conectado sin historico',
        detail:
          'La conexion responde, pero `telemetry_raw`, `sessions`, `events`, `emergency_alerts` y `metrics_summary` no devolvieron filas.',
      };
    }

    return {
      badgeVariant: 'success' as const,
      badgeLabel: 'Listo',
      panelLabel: 'Supabase listo',
      detail: `Filas leidas: telemetry_raw ${supabaseTableCounts.telemetryRaw}, sessions ${supabaseTableCounts.sessions}, events ${supabaseTableCounts.events}, emergency_alerts ${supabaseTableCounts.emergencyAlerts}, metrics_summary ${supabaseTableCounts.metricsSummary}.`,
    };
  }, [supabaseConfig.enabled, supabaseErrorMessage, supabaseRowsLoaded, supabaseTableCounts]);

  const topVehicleAlerts = useMemo(() => {
    const counts = new Map<string, number>();

    const sourceItems =
      (eventsQuery.data ?? []).length > 0
        ? (eventsQuery.data ?? []).map((event) => ({
            vehicleId: event.vehicle_id ?? 'sin-vehiculo',
          }))
        : mqttAlertHistory;

    sourceItems.forEach((event) => {
      const vehicleId = event.vehicleId ?? 'sin-vehiculo';
      counts.set(vehicleId, (counts.get(vehicleId) ?? 0) + 1);
    });

    return Array.from(counts.entries())
      .map(([vehicleId, total]) => ({ vehicleId, total }))
      .sort((left, right) => right.total - left.total)
      .slice(0, 5);
  }, [eventsQuery.data, mqttAlertHistory]);

  const criticalHours = useMemo(() => {
    if ((eventsQuery.data ?? []).length > 0 || (emergenciesQuery.data ?? []).length > 0) {
      return countEventsByHour(eventsQuery.data ?? [], emergenciesQuery.data ?? []);
    }

    const counts = new Map<string, number>();
    mqttAlertHistory.forEach((item) => {
      const hour = `${item.timestamp.getHours().toString().padStart(2, '0')}:00`;
      counts.set(hour, (counts.get(hour) ?? 0) + 1);
    });

    return Array.from(counts.entries())
      .map(([hour, total]) => ({ hour, total }))
      .sort((left, right) => right.total - left.total)
      .slice(0, 6);
  }, [emergenciesQuery.data, eventsQuery.data, mqttAlertHistory]);

  const sustainedFatigueSummary = useMemo(() => {
    const last30mMetrics = (metricsQuery.data ?? []).filter((metric) => {
      const timestamp = parseDate(metric.ts);
      return timestamp !== null && timestamp >= new Date(isoMinutesAgo(30));
    });

    if (last30mMetrics.length === 0) {
      return buildTelemetryFatigueSummary(combinedTelemetryHistory, new Date(isoMinutesAgo(30)));
    }

    const grouped = getSessionMetricsBySession(last30mMetrics);

    return Array.from(grouped.entries())
      .map(([sessionId, rows]) => ({
        sessionId,
        avgScore: average(rows.map((row) => row.fatigue_score)),
        maxScore: rows.reduce((max, row) => Math.max(max, row.fatigue_score ?? 0), 0),
        avgPerclos: average(rows.map((row) => row.perclos)),
      }))
      .sort((left, right) => right.maxScore - left.maxScore)
      .slice(0, 5);
  }, [combinedTelemetryHistory, metricsQuery.data]);

  const histSessionModels = useMemo(
    () =>
      buildSessionViewModels(
        histSessionsQuery.data ?? [],
        histMetricsQuery.data ?? [],
        histEmergenciesQuery.data ?? [],
      ),
    [histSessionsQuery.data, histMetricsQuery.data, histEmergenciesQuery.data],
  );

  const histAlertFeed = useMemo<AlertFeedItem[]>(() => {
    const eventItems = (histEventsQuery.data ?? []).map((event) => ({
      id: `hist-event-${String(event.id ?? event.ts ?? 'sin-id')}-${event.event_type ?? 'evento'}`,
      timestamp: parseDate(event.ts) ?? new Date(),
      vehicleId: event.session_id ?? 'sin-session',
      driverId: event.driver_id ?? 'sin-conductor',
      source: 'events' as const,
      severity: String(event.severity ?? 'N/D'),
      kind: event.event_type ?? 'Evento',
      score: typeof event.fatigue_score === 'number' ? `${event.fatigue_score.toFixed(0)} pts` : 'N/D',
      duration: formatDurationMs(event.duration_ms),
      detail:
        event.parameter_value !== undefined && event.parameter_value !== null
          ? `Valor: ${event.parameter_value}`
          : '',
    }));

    const emergencyItems = (histEmergenciesQuery.data ?? []).map((event) => ({
      id: `hist-emergency-${String(event.id ?? event.ts ?? 'sin-id')}-${event.emergency_type ?? 'emergencia'}`,
      timestamp: parseDate(event.ts) ?? new Date(),
      vehicleId: event.session_id ?? 'sin-session',
      driverId: event.driver_id ?? 'sin-conductor',
      source: 'emergency_alerts' as const,
      severity: 'EMERGENCIA',
      kind: event.emergency_type ?? 'Emergencia',
      score: typeof event.fatigue_score === 'number' ? `${event.fatigue_score.toFixed(0)} pts` : 'N/D',
      duration: 'N/D',
      detail: '',
    }));

    return [...eventItems, ...emergencyItems].sort(
      (left, right) => right.timestamp.getTime() - left.timestamp.getTime(),
    );
  }, [histEventsQuery.data, histEmergenciesQuery.data]);

  const histAvgFatigue = useMemo(
    () => average((histMetricsQuery.data ?? []).map((m) => m.fatigue_score)),
    [histMetricsQuery.data],
  );

  const handleExportExcel = useCallback(() => {
    exportReportToExcel({
      title: `Reporte de Fatiga - ${histDateFrom} al ${histDateTo}`,
      generatedAt: new Date().toLocaleString('es-DO'),
      summaryItems: [
        { label: 'Sesiones en el periodo', value: String(histSessionModels.length), detail: `Del ${histDateFrom} al ${histDateTo}` },
        { label: 'Eventos registrados', value: String(histEventsQuery.data?.length ?? 0), detail: 'Alertas en tabla events' },
        { label: 'Emergencias registradas', value: String(histEmergenciesQuery.data?.length ?? 0), detail: 'Alertas en emergency_alerts' },
        { label: 'Fatiga promedio', value: formatNullableNumber(histAvgFatigue, 1) ?? 'N/D', detail: 'Calculado desde metrics_summary' },
      ],
      highlights: [
        `${histSessionModels.filter((s) => (s.maxFatigue ?? 0) >= 60).length} sesiones con fatiga alta (>= 60 pts)`,
        `${histSessionModels.filter((s) => s.emergencyCount > 0).length} sesiones con al menos una emergencia`,
        `${histEmergenciesQuery.data?.length ?? 0} emergencias en total en el periodo`,
      ],
      rows: histSessionModels.slice(0, 500).map((session) => ({
        vehicleId: session.vehicleId,
        driverName: session.driverId,
        drivingTime: formatMinutes(session.durationMinutes),
        fatigueScore: formatNullableNumber(session.maxFatigue) ?? 'N/D',
        status: session.endTime ? 'Finalizada' : 'Activa',
        alerts: String(session.alertCount),
        lastUpdate: formatDateTime(session.endTime ?? session.startTime),
      })),
    });
  }, [histDateFrom, histDateTo, histSessionModels, histEventsQuery.data, histEmergenciesQuery.data, histAvgFatigue]);

  const handleExportPdf = useCallback(() => {
    exportReportToPdf({
      title: `Reporte de Fatiga - ${histDateFrom} al ${histDateTo}`,
      generatedAt: new Date().toLocaleString('es-DO'),
      summaryItems: [
        { label: 'Sesiones en el periodo', value: String(histSessionModels.length), detail: `Del ${histDateFrom} al ${histDateTo}` },
        { label: 'Eventos registrados', value: String(histEventsQuery.data?.length ?? 0), detail: 'Alertas en tabla events' },
        { label: 'Emergencias registradas', value: String(histEmergenciesQuery.data?.length ?? 0), detail: 'Alertas en emergency_alerts' },
        { label: 'Fatiga promedio', value: formatNullableNumber(histAvgFatigue, 1) ?? 'N/D', detail: 'Calculado desde metrics_summary' },
      ],
      highlights: [
        `${histSessionModels.filter((s) => (s.maxFatigue ?? 0) >= 60).length} sesiones con fatiga alta (>= 60 pts)`,
        `${histSessionModels.filter((s) => s.emergencyCount > 0).length} sesiones con al menos una emergencia`,
        `${histEmergenciesQuery.data?.length ?? 0} emergencias en total en el periodo`,
      ],
      rows: histSessionModels.slice(0, 200).map((session) => ({
        vehicleId: session.vehicleId,
        driverName: session.driverId,
        drivingTime: formatMinutes(session.durationMinutes),
        fatigueScore: formatNullableNumber(session.maxFatigue) ?? 'N/D',
        status: session.endTime ? 'Finalizada' : 'Activa',
        alerts: String(session.alertCount),
        lastUpdate: formatDateTime(session.endTime ?? session.startTime),
      })),
    });
  }, [histDateFrom, histDateTo, histSessionModels, histEventsQuery.data, histEmergenciesQuery.data, histAvgFatigue]);

  const navigationItems: Array<{
    key: SectionKey;
    label: string;
    description: string;
    icon: typeof Activity;
  }> = [
    {
      key: 'monitor',
      label: 'Monitor',
      description: 'Flota en vivo y detalle actual',
      icon: Activity,
    },
    {
      key: 'alertas',
      label: 'Alertas',
      description: 'Feed unificado de eventos',
      icon: AlertTriangle,
    },
    {
      key: 'sesiones',
      label: 'Sesiones',
      description: 'Historia operativa y fatiga',
      icon: Clock3,
    },
    {
      key: 'conductores',
      label: 'Conductores',
      description: 'Riesgo y rankings',
      icon: Users,
    },
    {
      key: 'historico',
      label: 'Historico',
      description: 'Sesiones y reportes por periodo',
      icon: History,
    },
    {
      key: 'configuracion',
      label: 'Configuracion',
      description: 'MQTT, Supabase y topics',
      icon: Settings2,
    },
  ];

  const activeSectionMeta =
    navigationItems.find((item) => item.key === activeSection) ?? navigationItems[0];

  const handleConnect = useCallback(
    (config: MqttConfig) => {
      saveAdminPreferences(config);
      setSavedConfig(config);
      connect(config);
    },
    [connect],
  );

  const handleDisconnect = useCallback(() => {
    disconnect();
  }, [disconnect]);

  const lastMessage = messages[0] ?? null;

  return (
    <SidebarProvider defaultOpen>
      <Sidebar variant="inset" collapsible="icon">
        <SidebarHeader className="gap-3 p-3">
          <div className="rounded-2xl border border-sidebar-border bg-background/70 p-3">
            <p className="text-xs uppercase tracking-[0.22em] text-sidebar-foreground/70">
              SomnoAlert
            </p>
            <p className="mt-2 text-sm font-semibold">Panel administrativo</p>
            <p className="mt-1 text-xs text-sidebar-foreground/70">
              MQTT en vivo + Supabase historico
            </p>
          </div>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Navegacion</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {navigationItems.map((item) => (
                  <SidebarMenuItem key={item.key}>
                    <SidebarMenuButton
                      isActive={activeSection === item.key}
                      tooltip={item.description}
                      onClick={() => setActiveSection(item.key)}
                    >
                      <item.icon />
                      <span>{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          <SidebarSeparator />

          <SidebarGroup>
            <SidebarGroupLabel>Estado actual</SidebarGroupLabel>
            <SidebarGroupContent className="space-y-3 px-2 pb-2">
              <div className="rounded-2xl border border-sidebar-border bg-background/80 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium uppercase tracking-[0.18em] text-sidebar-foreground/70">
                    MQTT
                  </span>
                  <Badge variant={getBadgeVariantForConnection(status === 'connected')}>
                    {status === 'connected' ? 'Conectado' : status === 'connecting' ? 'Conectando' : 'Desconectado'}
                  </Badge>
                </div>
                <p className="mt-2 text-xs text-sidebar-foreground/70">
                  {savedConfig.host || 'Sin host'}:{savedConfig.port}
                </p>
                <p className="mt-1 text-xs text-sidebar-foreground/70">
                  Tema: {savedConfig.topic || 'Sin tema'}
                </p>
              </div>

              <div className="rounded-2xl border border-sidebar-border bg-background/80 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium uppercase tracking-[0.18em] text-sidebar-foreground/70">
                    Supabase
                  </span>
                  <Badge variant={supabaseStatusMeta.badgeVariant}>
                    {supabaseStatusMeta.badgeLabel}
                  </Badge>
                </div>
                <p className="mt-2 break-all text-xs text-sidebar-foreground/70">
                  {supabaseConfig.enabled ? supabaseConfig.url : 'Faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY'}
                </p>
                <p className="mt-1 text-xs text-sidebar-foreground/70">
                  {supabaseStatusMeta.detail}
                </p>
              </div>

              <div className="rounded-2xl border border-sidebar-border bg-background/80 p-3">
                <p className="text-xs font-medium uppercase tracking-[0.18em] text-sidebar-foreground/70">
                  Ultimo mensaje
                </p>
                <p className="mt-2 text-xs text-sidebar-foreground/70">
                  {lastMessage ? `${formatDateTime(lastMessage.timestamp)} en ${lastMessage.topic}` : 'Todavia sin mensajes entrantes'}
                </p>
              </div>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="p-3">
          <div className="space-y-3 rounded-2xl border border-sidebar-border bg-background/80 p-3">
            <div className="flex flex-wrap gap-2">
              <Badge variant={error === null ? 'success' : 'destructive'}>
                {error === null ? 'Sin errores' : 'Error MQTT'}
              </Badge>
              <Badge variant={onlineVehicles.length > 0 ? 'success' : 'secondary'}>
                {onlineVehicles.length} en linea
              </Badge>
            </div>
            {status === 'connected' ? (
              <Button variant="destructive" className="w-full" onClick={handleDisconnect}>
                <WifiOff className="mr-2 h-4 w-4" />
                Desconectar
              </Button>
            ) : (
              <Button
                className="w-full"
                onClick={() =>
                  handleConnect(savedConfig)
                }
                disabled={!savedConfig.host || !savedConfig.topic}
              >
                  <Wifi className="mr-2 h-4 w-4" />
                  Conectar con configuracion guardada
                </Button>
            )}
          </div>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset>
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
          <section className="rounded-3xl border border-border bg-card/80 p-6 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <SidebarTrigger className="h-9 w-9 rounded-xl border border-border" />
                  <Badge variant="outline" className="w-fit px-3 py-1 text-xs uppercase tracking-[0.22em]">
                    Panel administrativo de SomnoAlert
                  </Badge>
                </div>
                <div>
                  <h1 className="text-3xl font-semibold tracking-tight">{activeSectionMeta.label}</h1>
                  <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
                    {activeSectionMeta.description}. MQTT maneja el tiempo real, Supabase conserva la historia y este panel une ambos flujos operativos.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Badge variant={getBadgeVariantForConnection(status === 'connected')}>
                  {status === 'connected' ? 'MQTT conectado' : status === 'connecting' ? 'MQTT conectando' : 'MQTT desconectado'}
                </Badge>
                <Badge variant={supabaseStatusMeta.badgeVariant}>
                  {supabaseStatusMeta.panelLabel}
                </Badge>
                <Button variant="outline" onClick={clearMessages}>
                  Limpiar buffer MQTT
                </Button>
                <Button variant="outline" onClick={() => setActiveSection('configuracion')}>
                  Ver configuracion
                </Button>
              </div>
            </div>
          </section>

          {activeSection === 'monitor' && (
            <div className="space-y-6">
              <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                <Card className="gradient-card border-border/60 xl:col-span-1">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <CardDescription>Vehiculos online</CardDescription>
                      <Wifi className="h-5 w-5 text-primary" />
                    </div>
                    <CardTitle>{onlineVehicles.length}</CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0 text-sm text-muted-foreground">
                    {fleetTelemetry.length} visibles entre MQTT y Supabase.
                  </CardContent>
                </Card>
              </section>

              <Card>
                <CardHeader>
                  <CardTitle>Flota en vivo</CardTitle>
                  <CardDescription>
                    Vista consolidada por vehiculo usando el ultimo `ts` recibido por MQTT o almacenado en `telemetry_raw`.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Vehiculo</TableHead>
                        <TableHead>Conductor</TableHead>
                        <TableHead>Estado</TableHead>
                        <TableHead>Puntaje</TableHead>
                        <TableHead>Nivel</TableHead>
                        <TableHead>Motivos</TableHead>
                        <TableHead>FPS</TableHead>
                        <TableHead>MQTT</TableHead>
                        <TableHead>Supabase</TableHead>
                        <TableHead>Ultimo mensaje</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {fleetTelemetry.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={10} className="text-center text-muted-foreground">
                            No hay telemetria real todavia. Conecta MQTT o configura Supabase para poblar esta vista.
                          </TableCell>
                        </TableRow>
                      ) : (
                        fleetTelemetry.map((vehicle) => {
                          const online = isVehicleOnline(vehicle.timestamp, now);
                          return (
                            <TableRow key={vehicle.vehicleId}>
                              <TableCell className="font-medium">{vehicle.vehicleId}</TableCell>
                              <TableCell>{vehicle.driverId}</TableCell>
                              <TableCell>
                                <Badge variant={online ? 'success' : 'secondary'}>
                                  {online ? 'en linea' : 'fuera de linea'}
                                </Badge>
                              </TableCell>
                              <TableCell>
                                {vehicle.score.fatigueScore !== null
                                  ? `${vehicle.score.fatigueScore.toFixed(0)}`
                                  : 'N/D'}
                              </TableCell>
                              <TableCell>
                                <Badge variant={getBadgeVariantForRisk(vehicle.riskLabel)}>
                                  {vehicle.score.label ?? vehicle.riskLabel}
                                </Badge>
                              </TableCell>
                              <TableCell className="max-w-[220px] truncate">
                                {formatReasonList(vehicle.alerts.reasons)}
                              </TableCell>
                              <TableCell>{formatNullableNumber(vehicle.system.fps, 1)}</TableCell>
                              <TableCell>
                                {vehicle.system.mqttConnected === null ? 'N/D' : vehicle.system.mqttConnected ? 'Activo' : 'Fallo'}
                              </TableCell>
                              <TableCell>
                                {vehicle.system.supabaseEnabled === null ? 'N/D' : vehicle.system.supabaseEnabled ? 'Activo' : 'Desactivado'}
                              </TableCell>
                              <TableCell>
                                <div className="flex flex-col gap-0.5">
                                  <span>{formatRelativeSeconds(vehicle.timestamp, now)}</span>
                                  <span className="text-xs text-muted-foreground">
                                    {formatMessageAge(vehicle.timestamp, now)}
                                  </span>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Puntaje actual por vehiculo</CardTitle>
                    <CardDescription>
                      Lectura rapida de fatiga actual por unidad visible.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {fleetScoreChartData.length === 0 ? (
                      <div className="flex h-[260px] items-center justify-center text-sm text-muted-foreground">
                        Sin telemetria para graficar.
                      </div>
                    ) : (
                      <ChartContainer
                        className="h-[260px] w-full"
                        config={{
                          score: { label: 'Puntaje', color: 'hsl(var(--primary))' },
                          perclos: { label: 'PERCLOS', color: 'hsl(var(--warning))' },
                        }}
                      >
                        <BarChart data={fleetScoreChartData}>
                          <CartesianGrid vertical={false} />
                          <XAxis dataKey="vehicleId" tickLine={false} axisLine={false} />
                          <YAxis tickLine={false} axisLine={false} />
                          <ChartTooltip content={<ChartTooltipContent />} />
                          <Bar dataKey="score" fill="var(--color-score)" radius={[8, 8, 0, 0]} />
                        </BarChart>
                      </ChartContainer>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Alertas y emergencias en 5 minutos</CardTitle>
                    <CardDescription>
                      Comparativo de actividad reciente sin entrar al detalle crudo.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {fleetEventsChartData.length === 0 ? (
                      <div className="flex h-[260px] items-center justify-center text-sm text-muted-foreground">
                        Sin telemetria para graficar.
                      </div>
                    ) : (
                      <ChartContainer
                        className="h-[260px] w-full"
                        config={{
                          alertas5m: { label: 'Alertas 5m', color: 'hsl(var(--warning))' },
                          emergencias5m: { label: 'Emergencias 5m', color: 'hsl(var(--destructive))' },
                        }}
                      >
                        <BarChart data={fleetEventsChartData}>
                          <CartesianGrid vertical={false} />
                          <XAxis dataKey="vehicleId" tickLine={false} axisLine={false} />
                          <YAxis tickLine={false} axisLine={false} />
                          <ChartTooltip content={<ChartTooltipContent />} />
                          <Bar dataKey="alertas5m" fill="var(--color-alertas5m)" radius={[8, 8, 0, 0]} />
                          <Bar dataKey="emergencias5m" fill="var(--color-emergencias5m)" radius={[8, 8, 0, 0]} />
                        </BarChart>
                      </ChartContainer>
                    )}
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {activeSection === 'alertas' && (
            <Card>
              <CardHeader>
                <CardTitle>Feed unificado de alertas y emergencias</CardTitle>
                <CardDescription>
                  Combina alertas activas por MQTT con el historial persistido en `events` y `emergency_alerts`.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Hora</TableHead>
                      <TableHead>Fuente</TableHead>
                      <TableHead>Vehiculo</TableHead>
                      <TableHead>Conductor</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Severidad</TableHead>
                      <TableHead>Puntaje</TableHead>
                      <TableHead>Duracion</TableHead>
                      <TableHead>Detalle</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {alertFeed.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9} className="text-center text-muted-foreground">
                          {supabaseHistoricalEmpty
                            ? 'Supabase responde, pero `events` y `emergency_alerts` todavia no tienen filas historicas.'
                            : 'No hay alertas activas en MQTT ni registros historicos en Supabase para mostrar.'}
                        </TableCell>
                      </TableRow>
                    ) : (
                      alertFeed.map((alert) => (
                        <TableRow key={alert.id}>
                          <TableCell>{formatDateTime(alert.timestamp)}</TableCell>
                          <TableCell>{formatAlertSource(alert.source)}</TableCell>
                          <TableCell>{alert.vehicleId}</TableCell>
                          <TableCell>{alert.driverId}</TableCell>
                          <TableCell>{alert.kind}</TableCell>
                          <TableCell>
                            <Badge variant={severityToBadgeVariant(alert.severity)}>{alert.severity}</Badge>
                          </TableCell>
                          <TableCell>{alert.score}</TableCell>
                          <TableCell>{alert.duration}</TableCell>
                          <TableCell className="max-w-[320px] truncate">{alert.detail}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}

          {activeSection === 'sesiones' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                <Card>
                <CardHeader>
                  <CardTitle>Sesiones activas</CardTitle>
                  <CardDescription>
                    Lectura directa de `sessions` con `end_time is null`.
                  </CardDescription>
                  {usingActiveSessionFallback && (
                    <Badge variant="warning" className="w-fit">
                      Mostrando sesiones construidas desde telemetria en vivo
                    </Badge>
                  )}
                </CardHeader>
                  <CardContent>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Sesion</TableHead>
                          <TableHead>Vehiculo</TableHead>
                          <TableHead>Conductor</TableHead>
                          <TableHead>Inicio</TableHead>
                          <TableHead>Duracion</TableHead>
                          <TableHead>Puntaje maximo</TableHead>
                          <TableHead>Alertas</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {activeSessionModels.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={7} className="text-center text-muted-foreground">
                              {supabaseHistoricalEmpty
                                ? 'Supabase responde, pero `sessions` todavia no tiene filas activas. Tampoco hay suficiente telemetria en vivo para construirlas.'
                                : 'No hay filas activas en `sessions` ni suficiente telemetria en vivo para construir sesiones activas.'}
                            </TableCell>
                          </TableRow>
                        ) : (
                          activeSessionModels.map((session) => (
                            <TableRow key={session.sessionId}>
                              <TableCell className="font-mono text-xs">{session.sessionId}</TableCell>
                              <TableCell>{session.vehicleId}</TableCell>
                              <TableCell>{session.driverId}</TableCell>
                              <TableCell>{formatDateTime(session.startTime)}</TableCell>
                              <TableCell>{formatMinutes(session.durationMinutes)}</TableCell>
                              <TableCell>{formatNullableNumber(session.maxFatigue)}</TableCell>
                              <TableCell>{session.alertCount}</TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Fatiga sostenida ultimos 30 minutos</CardTitle>
                    <CardDescription>
                      Calculado con `metrics_summary` para ubicar sesiones con comportamiento sostenido.
                    </CardDescription>
                    {(metricsQuery.data?.length ?? 0) === 0 && sustainedFatigueSummary.length > 0 && (
                      <Badge variant="warning" className="w-fit">
                        Mostrando resumen estimado desde telemetria en vivo
                      </Badge>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {sustainedFatigueSummary.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No hay filas recientes en `metrics_summary` ni suficiente telemetria para estimar fatiga sostenida.
                      </p>
                    ) : (
                      sustainedFatigueSummary.map((item) => (
                        <div key={item.sessionId} className="rounded-2xl border border-border bg-muted/30 p-4">
                          <div className="flex items-center justify-between gap-4">
                            <div>
                              <p className="font-mono text-xs text-muted-foreground">{item.sessionId}</p>
                              <p className="text-sm text-foreground">
                                Puntaje promedio {formatNullableNumber(item.avgScore, 1)} | Maximo {formatNullableNumber(item.maxScore, 0)} | PERCLOS promedio {formatNullableNumber(item.avgPerclos, 1)}
                              </p>
                            </div>
                            <Badge variant={severityToBadgeVariant(String(item.maxScore >= 80 ? 4 : item.maxScore >= 60 ? 3 : item.maxScore >= 40 ? 2 : 1))}>
                              {getRiskLabel(item.maxScore >= 80 ? 4 : item.maxScore >= 60 ? 3 : item.maxScore >= 40 ? 2 : 1, false)}
                            </Badge>
                          </div>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle>Resumen reciente de sesiones</CardTitle>
                  <CardDescription>
                    Puntaje maximo, alertas, PERCLOS promedio y emergencias asociadas por sesion de los ultimos 7 dias.
                  </CardDescription>
                  {usingSessionFallback && (
                    <Badge variant="warning" className="w-fit">
                      Mostrando sesiones construidas desde telemetria en vivo
                    </Badge>
                  )}
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Sesion</TableHead>
                        <TableHead>Vehiculo</TableHead>
                        <TableHead>Conductor</TableHead>
                        <TableHead>Inicio</TableHead>
                        <TableHead>Fin</TableHead>
                        <TableHead>Duracion</TableHead>
                        <TableHead>Puntaje maximo</TableHead>
                        <TableHead>PERCLOS promedio</TableHead>
                        <TableHead>Fatiga promedio</TableHead>
                        <TableHead>Emergencias</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sessionModels.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={10} className="text-center text-muted-foreground">
                            {supabaseHistoricalEmpty
                              ? 'Supabase responde, pero `sessions`, `metrics_summary` y `telemetry_raw` todavia estan vacias.'
                              : '`sessions`, `metrics_summary` y `telemetry_raw` siguen sin datos suficientes para construir historial.'}
                          </TableCell>
                        </TableRow>
                      ) : (
                        sessionModels.slice(0, 25).map((session) => (
                          <TableRow key={session.sessionId}>
                            <TableCell className="font-mono text-xs">{session.sessionId}</TableCell>
                            <TableCell>{session.vehicleId}</TableCell>
                            <TableCell>{session.driverId}</TableCell>
                            <TableCell>{formatDateTime(session.startTime)}</TableCell>
                            <TableCell>{formatDateTime(session.endTime)}</TableCell>
                            <TableCell>{formatMinutes(session.durationMinutes)}</TableCell>
                            <TableCell>{formatNullableNumber(session.maxFatigue)}</TableCell>
                            <TableCell>{formatNullableNumber(session.avgPerclos, 1)}</TableCell>
                            <TableCell>{formatNullableNumber(session.avgFatigue, 1)}</TableCell>
                            <TableCell>{session.emergencyCount}</TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>
          )}

          {activeSection === 'conductores' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.2fr_0.8fr]">
                <Card>
                <CardHeader>
                  <CardTitle>Perfil de conductores</CardTitle>
                  <CardDescription>
                    Ranking de riesgo basado en sesiones, alertas y emergencias de los ultimos 7 dias.
                  </CardDescription>
                  {usingDriverFallback && (
                    <Badge variant="warning" className="w-fit">
                      Mostrando perfiles construidos desde telemetria en vivo
                    </Badge>
                  )}
                </CardHeader>
                  <CardContent>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Conductor</TableHead>
                          <TableHead>Sesiones</TableHead>
                          <TableHead>Puntaje maximo</TableHead>
                          <TableHead>Alertas</TableHead>
                          <TableHead>Emergencias</TableHead>
                          <TableHead>Fatiga promedio</TableHead>
                          <TableHead>PERCLOS promedio</TableHead>
                          <TableHead>Eventos frecuentes</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {driverProfiles.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={8} className="text-center text-muted-foreground">
                              {supabaseHistoricalEmpty
                                ? 'Supabase responde, pero todavia no hay historial suficiente en las tablas para perfilar conductores.'
                                : 'No hay historial suficiente en Supabase ni telemetria acumulada para perfilar conductores.'}
                            </TableCell>
                          </TableRow>
                        ) : (
                          driverProfiles.slice(0, 12).map((driver) => (
                            <TableRow key={driver.driverId}>
                              <TableCell>
                                <div className="space-y-1">
                                  <p className="font-medium">{driver.driverId}</p>
                                  <Badge variant={getBadgeVariantForRisk(driver.currentRisk)}>{driver.currentRisk}</Badge>
                                </div>
                              </TableCell>
                              <TableCell>{driver.sessions}</TableCell>
                              <TableCell>{driver.maxFatigue.toFixed(0)}</TableCell>
                              <TableCell>{driver.totalAlerts}</TableCell>
                              <TableCell>{driver.emergencyCount}</TableCell>
                              <TableCell>{formatNullableNumber(driver.avgFatigue, 1)}</TableCell>
                              <TableCell>{formatNullableNumber(driver.avgPerclos, 1)}</TableCell>
                              <TableCell>{driver.topEvents.length > 0 ? driver.topEvents.join(', ') : 'N/D'}</TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>

                <div className="space-y-6">
                  <Card>
                    <CardHeader>
                      <CardTitle>Top 5 vehiculos por alertas</CardTitle>
                      <CardDescription>Agregado sobre la tabla `events`.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {topVehicleAlerts.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No hay eventos suficientes para este ranking.</p>
                      ) : (
                        topVehicleAlerts.map((item) => (
                          <div key={item.vehicleId} className="flex items-center justify-between rounded-2xl border border-border bg-muted/30 px-4 py-3">
                            <span className="font-medium">{item.vehicleId}</span>
                            <Badge variant="warning">{item.total} alertas</Badge>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle>Horas mas criticas</CardTitle>
                      <CardDescription>Ventanas con mayor densidad de alertas y emergencias.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {criticalHours.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Sin suficientes eventos historicos para determinar horas criticas.</p>
                      ) : (
                        criticalHours.map((bucket) => (
                          <div key={bucket.hour} className="space-y-2">
                            <div className="flex items-center justify-between text-sm">
                              <span>{bucket.hour}</span>
                              <span>{bucket.total} eventos</span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-muted">
                              <div
                                className="h-full rounded-full bg-primary"
                                style={{ width: `${Math.min(100, bucket.total * 10)}%` }}
                              />
                            </div>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                </div>
              </div>
            </div>
          )}

          {activeSection === 'historico' && (
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Periodo de consulta</CardTitle>
                  <CardDescription>
                    Filtra sesiones, eventos y emergencias por rango de fechas. Los datos se cargan bajo demanda desde Supabase.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap items-end gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs text-muted-foreground">Desde</label>
                      <input
                        type="date"
                        value={histDateFrom}
                        max={histDateTo}
                        onChange={(e) => setHistDateFrom(e.target.value)}
                        className="rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs text-muted-foreground">Hasta</label>
                      <input
                        type="date"
                        value={histDateTo}
                        min={histDateFrom}
                        max={new Date().toISOString().slice(0, 10)}
                        onChange={(e) => setHistDateTo(e.target.value)}
                        className="rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground"
                      />
                    </div>
                    <div className="flex items-center gap-2 pb-0.5">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleExportExcel}
                        disabled={histSessionModels.length === 0}
                      >
                        <FileDown className="mr-2 h-4 w-4" />
                        Excel
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleExportPdf}
                        disabled={histSessionModels.length === 0}
                      >
                        <FileDown className="mr-2 h-4 w-4" />
                        PDF
                      </Button>
                    </div>
                    {!supabaseConfig.enabled && (
                      <p className="text-sm text-muted-foreground">
                        Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY para activar el historico.
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>

              <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
                <Card className="gradient-card border-border/60">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <CardDescription>Sesiones</CardDescription>
                      <Clock3 className="h-5 w-5 text-primary" />
                    </div>
                    <CardTitle>
                      {histSessionsQuery.isLoading ? '...' : histSessionModels.length}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0 text-sm text-muted-foreground">
                    En el periodo seleccionado.
                  </CardContent>
                </Card>
                <Card className="gradient-card border-border/60">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <CardDescription>Eventos</CardDescription>
                      <AlertTriangle className="h-5 w-5 text-primary" />
                    </div>
                    <CardTitle>
                      {histEventsQuery.isLoading ? '...' : (histEventsQuery.data?.length ?? 0)}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0 text-sm text-muted-foreground">
                    Alertas registradas en el periodo.
                  </CardContent>
                </Card>
                <Card className="gradient-card border-border/60">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <CardDescription>Emergencias</CardDescription>
                      <ShieldAlert className="h-5 w-5 text-primary" />
                    </div>
                    <CardTitle>
                      {histEmergenciesQuery.isLoading ? '...' : (histEmergenciesQuery.data?.length ?? 0)}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0 text-sm text-muted-foreground">
                    Alertas criticas del periodo.
                  </CardContent>
                </Card>
                <Card className="gradient-card border-border/60">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <CardDescription>Fatiga promedio</CardDescription>
                      <Activity className="h-5 w-5 text-primary" />
                    </div>
                    <CardTitle>
                      {histMetricsQuery.isLoading ? '...' : (formatNullableNumber(histAvgFatigue, 1) ?? 'N/D')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0 text-sm text-muted-foreground">
                    Promedio de metrics_summary.
                  </CardContent>
                </Card>
              </section>

              <Card>
                <CardHeader>
                  <CardTitle>Sesiones del periodo</CardTitle>
                  <CardDescription>
                    {histSessionModels.length > 100
                      ? `Mostrando primeras 100 de ${histSessionModels.length} sesiones.`
                      : `${histSessionModels.length} sesiones encontradas.`}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {histSessionsQuery.isLoading ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">Cargando sesiones...</p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Sesion</TableHead>
                          <TableHead>Vehiculo</TableHead>
                          <TableHead>Conductor</TableHead>
                          <TableHead>Inicio</TableHead>
                          <TableHead>Fin</TableHead>
                          <TableHead>Duracion</TableHead>
                          <TableHead>Puntaje maximo</TableHead>
                          <TableHead>PERCLOS promedio</TableHead>
                          <TableHead>Alertas</TableHead>
                          <TableHead>Emergencias</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {histSessionModels.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={10} className="text-center text-muted-foreground">
                              {!supabaseConfig.enabled
                                ? 'Configura Supabase para ver el historico de sesiones.'
                                : 'No hay sesiones en el rango seleccionado.'}
                            </TableCell>
                          </TableRow>
                        ) : (
                          histSessionModels.slice(0, 100).map((session) => (
                            <TableRow key={session.sessionId}>
                              <TableCell className="font-mono text-xs">{session.sessionId}</TableCell>
                              <TableCell>{session.vehicleId}</TableCell>
                              <TableCell>{session.driverId}</TableCell>
                              <TableCell>{formatDateTime(session.startTime)}</TableCell>
                              <TableCell>{formatDateTime(session.endTime)}</TableCell>
                              <TableCell>{formatMinutes(session.durationMinutes)}</TableCell>
                              <TableCell>{formatNullableNumber(session.maxFatigue)}</TableCell>
                              <TableCell>{formatNullableNumber(session.avgPerclos, 1)}</TableCell>
                              <TableCell>{session.alertCount}</TableCell>
                              <TableCell>{session.emergencyCount}</TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Eventos del periodo</CardTitle>
                  <CardDescription>
                    {histAlertFeed.length > 100
                      ? `Mostrando primeros 100 de ${histAlertFeed.length} registros de \`events\` y \`emergency_alerts\`.`
                      : `${histAlertFeed.length} registros de \`events\` y \`emergency_alerts\`.`}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {histEventsQuery.isLoading || histEmergenciesQuery.isLoading ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">Cargando eventos...</p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Hora</TableHead>
                          <TableHead>Fuente</TableHead>
                          <TableHead>Sesion</TableHead>
                          <TableHead>Tipo</TableHead>
                          <TableHead>Severidad</TableHead>
                          <TableHead>Puntaje</TableHead>
                          <TableHead>Duracion</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {histAlertFeed.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={7} className="text-center text-muted-foreground">
                              {!supabaseConfig.enabled
                                ? 'Configura Supabase para ver eventos historicos.'
                                : 'No hay eventos en el rango seleccionado.'}
                            </TableCell>
                          </TableRow>
                        ) : (
                          histAlertFeed.slice(0, 100).map((alert) => (
                            <TableRow key={alert.id}>
                              <TableCell>{formatDateTime(alert.timestamp)}</TableCell>
                              <TableCell>{formatAlertSource(alert.source)}</TableCell>
                              <TableCell className="font-mono text-xs">{alert.vehicleId}</TableCell>
                              <TableCell>{alert.kind}</TableCell>
                              <TableCell>
                                <Badge variant={severityToBadgeVariant(alert.severity)}>
                                  {alert.severity}
                                </Badge>
                              </TableCell>
                              <TableCell>{alert.score}</TableCell>
                              <TableCell>{alert.duration}</TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {activeSection === 'configuracion' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.05fr_0.95fr]">
                <ConnectionForm
                  status={status}
                  onConnect={handleConnect}
                  onDisconnect={handleDisconnect}
                  defaultConfig={{
                    ...savedConfig,
                    password: '',
                  }}
                />

                <div className="space-y-6">
                  <TopicManager
                    subscribedTopics={subscribedTopics}
                    onSubscribe={subscribe}
                    onUnsubscribe={unsubscribe}
                    disabled={status !== 'connected'}
                  />

                  <Card>
                    <CardHeader>
                      <CardTitle>Estado de integraciones</CardTitle>
                      <CardDescription>
                        Verifica de un vistazo si el panel ya tiene lo necesario para tiempo real e historico.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <IntegrationStatusRow
                        icon={Radio}
                        title="EMQX WebSocket/TLS"
                        status={savedConfig.host !== '' && savedConfig.wsPath !== ''}
                        detail={`${savedConfig.host || 'sin host'}:${savedConfig.port}${savedConfig.wsPath ?? '/mqtt'} | topic ${savedConfig.topic ?? 'N/D'}`}
                      />
                      <IntegrationStatusRow
                        icon={Database}
                        title="Supabase lectura historica"
                        status={supabaseConfig.enabled && supabaseErrorMessage === null}
                        badgeLabel={supabaseStatusMeta.badgeLabel}
                        badgeVariant={supabaseStatusMeta.badgeVariant}
                        detail={`${supabaseConfig.enabled ? `${supabaseConfig.url} (${supabaseConfig.schema})` : 'Sin configurar'}${supabaseStatusMeta.detail ? ` | ${supabaseStatusMeta.detail}` : ''}`}
                      />
                      <IntegrationStatusRow
                        icon={Clock3}
                        title="Ultimo mensaje MQTT"
                        status={lastMessage !== null}
                        detail={lastMessage ? `${formatDateTime(lastMessage.timestamp)} en ${lastMessage.topic}` : 'Todavia sin mensajes entrantes'}
                      />
                      <IntegrationStatusRow
                        icon={Settings2}
                        title="Errores del cliente"
                        status={error === null}
                        detail={error ?? 'Sin errores reportados por el hook MQTT'}
                      />
                    </CardContent>
                  </Card>
                </div>
              </div>

              <Card>
                <CardHeader>
                  <CardTitle>Variables esperadas</CardTitle>
                  <CardDescription>
                    El frontend usa un subconjunto seguro de variables y nunca debe recibir la clave de servicio.
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4 lg:grid-cols-2">
                  <InfoListCard
                    title="MQTT"
                    description="Se leen desde `import.meta.env`."
                    items={[
                      'VITE_EMQX_HOST',
                      'VITE_EMQX_PORT',
                      'VITE_EMQX_USERNAME',
                      'VITE_EMQX_PASSWORD',
                      'VITE_EMQX_TLS=true',
                      'VITE_MQTT_TRANSPORT=websockets',
                      'VITE_MQTT_WS_PATH=/mqtt',
                      'VITE_MQTT_SUBSCRIBE_TOPIC=fleet/+/telemetry',
                      'VITE_MQTT_QOS=1',
                      'VITE_MQTT_CLIENT_ID=somnoalert-admin-web-01',
                    ]}
                  />
                  <InfoListCard
                    title="Supabase"
                    description="Solo para lectura segura desde frontend."
                    items={[
                      'VITE_SUPABASE_URL',
                      'VITE_SUPABASE_ANON_KEY',
                      'VITE_SUPABASE_SCHEMA=public',
                      'No usar SUPABASE_SERVICE_ROLE_KEY en este frontend',
                    ]}
                  />
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
};

function InfoListCard({
  title,
  description,
  items,
}: {
  title: string;
  description: string;
  items: string[];
}) {
  return (
    <div className="rounded-2xl border border-border bg-muted/30 p-4">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      <div className="mt-4 space-y-2 text-sm">
        {items.map((item) => (
          <div key={item} className="rounded-xl border border-border/70 bg-background/80 px-3 py-2">
            {item}
          </div>
        ))}
      </div>
    </div>
  );
}

function IntegrationStatusRow({
  icon: Icon,
  title,
  status,
  detail,
  badgeLabel,
  badgeVariant,
}: {
  icon: typeof Activity;
  title: string;
  status: boolean;
  detail: string;
  badgeLabel?: string;
  badgeVariant?: 'success' | 'warning' | 'destructive' | 'secondary';
}) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-border bg-muted/30 p-4">
      <div className="rounded-full bg-background p-2">
        <Icon className="h-4 w-4 text-primary" />
      </div>
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium">{title}</p>
          <Badge variant={badgeVariant ?? (status ? 'success' : 'secondary')}>
            {badgeLabel ?? (status ? 'Listo' : 'Pendiente')}
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground">{detail}</p>
      </div>
    </div>
  );
}

export default Index;
