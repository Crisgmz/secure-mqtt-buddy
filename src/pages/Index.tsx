import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Clock3,
  Database,
  FileDown,
  History,
  LogOut,
  Radio,
  Settings2,
  ShieldAlert,
  Truck,
  Users,
  Wifi,
} from 'lucide-react';
import { ConnectionForm } from '@/components/ConnectionForm';
import { FleetManager } from '@/components/FleetManager';
import { TopicManager } from '@/components/TopicManager';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from '@/components/ui/sonner';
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
  assignDeviceToFleet,
  createFleet,
  deleteFleet,
  fetchActiveSessions,
  fetchDevices,
  fetchEmergenciesRange,
  fetchEmergenciesSince,
  fetchEventsRange,
  fetchEventsSince,
  fetchFleets,
  findDeviceByCode,
  fetchMetricsSummaryRange,
  fetchMetricsSummarySince,
  fetchRecentTelemetry,
  fetchTelemetryRange,
  fetchSessionsRange,
  fetchSessionsSince,
  getSupabaseConfigFromEnv,
  type EmergencyAlertRow,
  type EventRow,
  type MetricSummaryRow,
  type SessionRow,
} from '@/lib/supabaseRest';
import { isAdminUnlocked, setAdminUnlocked, verifyAdminPassword } from '@/lib/adminAuth';
import { playSomnolenceAlert } from '@/lib/alertAudio';
import { exportReportToExcel, exportReportToPdf } from '@/lib/reportExport';
import {
  formatNullableNumber,
  formatReasonList,
  formatRelativeSeconds,
  getRiskLabel,
  isVehicleOnline,
  normalizeSomnoAlertTelemetry,
  normalizeSupabaseTelemetry,
  translateTelemetryLabel,
  type SomnoAlertTelemetry,
} from '@/lib/somnoalert';

interface AlertFeedItem {
  id: string;
  timestamp: Date;
  sessionId?: string | null;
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

interface SomnolenceNotification {
  sessionId: string;
  driverId: string;
  vehicleId: string;
  severity: 'ALTO' | 'CRITICO';
  title: string;
  description: string;
}

type SectionKey = 'monitor' | 'alertas' | 'sesiones' | 'conductores' | 'flotas' | 'historico' | 'configuracion';

const MQTT_ALERT_HISTORY_KEY = 'somnoalert-mqtt-alert-history-v1';
const MQTT_ALERT_HISTORY_LIMIT = 200;
const SOMNOLENCE_NOTIFICATION_COOLDOWN_MS = 5 * 60 * 1000;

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
    username: import.meta.env.VITE_EMQX_USERNAME?.trim() || '',
    password: import.meta.env.VITE_EMQX_PASSWORD?.trim() || '',
    clientId:
      import.meta.env.VITE_MQTT_CLIENT_ID?.trim() || 'somnoalert-admin-web-01',
    topic:
      import.meta.env.VITE_MQTT_SUBSCRIBE_TOPIC?.trim() || 'test/connection',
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
          sessionId: toStringValue(record.sessionId),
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parsePayloadRecord(value: unknown): Record<string, unknown> | null {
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

function toStringValue(value: unknown): string | null {
  if (typeof value === 'string' && value.trim() !== '') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function toNumberValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function getFirstPayloadText(payloads: unknown[], keys: string[]): string | null {
  for (const payload of payloads) {
    const record = parsePayloadRecord(payload);
    if (!record) continue;

    for (const key of keys) {
      const value = toStringValue(record[key]);
      if (value !== null) return value;
    }
  }

  return null;
}

function getFirstPayloadNumber(payloads: unknown[], keys: string[]): number | null {
  for (const payload of payloads) {
    const record = parsePayloadRecord(payload);
    if (!record) continue;

    for (const key of keys) {
      const value = toNumberValue(record[key]);
      if (value !== null) return value;
    }
  }

  return null;
}

function maxOrNull(values: Array<number | null | undefined>): number | null {
  const filtered = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  if (filtered.length === 0) return null;
  return filtered.reduce((max, value) => Math.max(max, value), filtered[0]);
}

function minDate(values: Array<Date | null | undefined>): Date | null {
  const filtered = values.filter((value): value is Date => value instanceof Date && !Number.isNaN(value.getTime()));
  if (filtered.length === 0) return null;
  return filtered.reduce((min, value) => (value.getTime() < min.getTime() ? value : min), filtered[0]);
}

function maxDate(values: Array<Date | null | undefined>): Date | null {
  const filtered = values.filter((value): value is Date => value instanceof Date && !Number.isNaN(value.getTime()));
  if (filtered.length === 0) return null;
  return filtered.reduce((max, value) => (value.getTime() > max.getTime() ? value : max), filtered[0]);
}

function normalizeSessionId(value: string | null | undefined): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function groupRowsBySessionId<T extends { session_id?: string | null }>(rows: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();

  rows.forEach((row) => {
    const sessionId = normalizeSessionId(row.session_id);
    if (!sessionId) return;

    const bucket = map.get(sessionId);
    if (bucket) {
      bucket.push(row);
    } else {
      map.set(sessionId, [row]);
    }
  });

  return map;
}

function groupTelemetryBySessionId(rows: SomnoAlertTelemetry[]): Map<string, SomnoAlertTelemetry[]> {
  const map = new Map<string, SomnoAlertTelemetry[]>();

  rows.forEach((row) => {
    const sessionId = normalizeSessionId(row.sessionId);
    if (!sessionId) return;

    const bucket = map.get(sessionId);
    if (bucket) {
      bucket.push(row);
    } else {
      map.set(sessionId, [row]);
    }
  });

  return map;
}

function getEventSeverity(row: EventRow): string {
  const value = row.severity_level ?? row.severity;
  if (value === null || value === undefined || value === '') return 'N/D';
  const translated = translateTelemetryLabel(String(value));
  return translated ?? String(value);
}

function getEventParameterValue(row: EventRow): string | null {
  const value = row.param_value ?? row.parameter_value;
  return value === null || value === undefined || value === '' ? null : String(value);
}

function translateEventKind(value: string | null | undefined, fallback: string): string {
  return translateTelemetryLabel(value) ?? fallback;
}

function buildSomnolenceNotifications(
  sessions: SessionViewModel[],
  sustainedFatigue: Array<{ sessionId: string; avgScore: number | null; maxScore: number; avgPerclos: number | null }>,
): SomnolenceNotification[] {
  const sustainedBySession = new Map<string, { avgScore: number | null; maxScore: number; avgPerclos: number | null }>();
  sustainedFatigue.forEach((item) => {
    sustainedBySession.set(item.sessionId, item);
  });

  return sessions.flatMap((session) => {
    const durationMinutes = session.durationMinutes ?? 0;
    const sustained = sustainedBySession.get(session.sessionId);
    const avgScore = sustained?.avgScore ?? session.avgFatigue ?? 0;
    const maxScore = Math.max(sustained?.maxScore ?? 0, session.maxFatigue ?? 0);
    const avgPerclos = sustained?.avgPerclos ?? session.avgPerclos ?? 0;

    if (durationMinutes < 10) return [];

    if (
      session.emergencyCount > 0 ||
      maxScore >= 80 ||
      avgScore >= 70 ||
      (durationMinutes >= 20 && avgPerclos >= 0.45)
    ) {
      return [
        {
          sessionId: session.sessionId,
          driverId: session.driverId,
          vehicleId: session.vehicleId,
          severity: 'CRITICO',
          title: `Somnolencia critica detectada en ${session.vehicleId}`,
          description:
            `Conductor ${session.driverId} con ${formatMinutes(durationMinutes)} continuos, ` +
            `puntaje maximo ${formatNullableNumber(maxScore)} y PERCLOS promedio ${formatNullableNumber(avgPerclos, 2)}.`,
        },
      ];
    }

    if (
      maxScore >= 60 ||
      avgScore >= 55 ||
      (durationMinutes >= 15 && avgPerclos >= 0.32) ||
      (durationMinutes >= 15 && session.alertCount >= 3)
    ) {
      return [
        {
          sessionId: session.sessionId,
          driverId: session.driverId,
          vehicleId: session.vehicleId,
          severity: 'ALTO',
          title: `Somnolencia alta detectada en ${session.vehicleId}`,
          description:
            `Conductor ${session.driverId} con ${formatMinutes(durationMinutes)} continuos, ` +
            `fatiga promedio ${formatNullableNumber(avgScore, 1)} y ${session.alertCount} alertas acumuladas.`,
        },
      ];
    }

    return [];
  });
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
  events: EventRow[] = [],
  telemetryRows: SomnoAlertTelemetry[] = [],
): SessionViewModel[] {
  const sessionsById = new Map<string, SessionRow>();
  sessions.forEach((session) => {
    const sessionId = normalizeSessionId(session.session_id);
    if (sessionId) sessionsById.set(sessionId, session);
  });

  const metricsBySession = getSessionMetricsBySession(metrics);
  const emergenciesBySession = groupRowsBySessionId(emergencies);
  const eventsBySession = groupRowsBySessionId(events);
  const telemetryBySession = groupTelemetryBySessionId(telemetryRows);
  const sessionIds = new Set<string>();

  sessionsById.forEach((_, sessionId) => sessionIds.add(sessionId));
  metricsBySession.forEach((_, sessionId) => sessionIds.add(sessionId));
  emergenciesBySession.forEach((_, sessionId) => sessionIds.add(sessionId));
  eventsBySession.forEach((_, sessionId) => sessionIds.add(sessionId));
  telemetryBySession.forEach((_, sessionId) => sessionIds.add(sessionId));

  return Array.from(sessionIds)
    .map((sessionId) => {
      const session = sessionsById.get(sessionId);
      const metricsRows = metricsBySession.get(sessionId) ?? [];
      const emergencyRows = emergenciesBySession.get(sessionId) ?? [];
      const eventRows = eventsBySession.get(sessionId) ?? [];
      const telemetryForSession = [...(telemetryBySession.get(sessionId) ?? [])].sort(
        (left, right) => left.timestamp.getTime() - right.timestamp.getTime(),
      );

      const telemetryFirst = telemetryForSession[0] ?? null;
      const telemetryLast = telemetryForSession[telemetryForSession.length - 1] ?? null;
      const payloads = [
        ...metricsRows.map((row) => row.payload),
        ...eventRows.map((row) => row.payload),
        ...emergencyRows.map((row) => row.payload),
      ];
      const observedTimestamps = [
        ...metricsRows.map((row) => parseDate(row.ts ?? row.created_at ?? null)),
        ...eventRows.map((row) => parseDate(row.ts ?? row.created_at ?? null)),
        ...emergencyRows.map((row) => parseDate(row.ts ?? row.created_at ?? null)),
        ...telemetryForSession.map((row) => row.timestamp),
      ];
      const explicitStartTime = parseDate(session?.start_time);
      const explicitEndTime = parseDate(session?.end_time);
      const lastUpdate = parseDate(session?.updated_at);
      const observedStartTime = minDate(observedTimestamps);
      const observedEndTime = maxDate(observedTimestamps);
      const startTime = explicitStartTime ?? telemetryFirst?.timestamp ?? observedStartTime;
      const endTime =
        explicitEndTime ??
        (session && session.end_time === null ? null : telemetryLast?.timestamp ?? observedEndTime);
      const durationReference = explicitEndTime ?? telemetryLast?.timestamp ?? observedEndTime ?? lastUpdate;
      const durationMinutes =
        startTime !== null && durationReference !== null
          ? Math.max(0, (durationReference.getTime() - startTime.getTime()) / 60_000)
          : null;
      const derivedMaxFatigue = maxOrNull([
        ...metricsRows.map((row) => row.fatigue_score),
        ...eventRows.map((row) => row.fatigue_score ?? getFirstPayloadNumber([row.payload], ['fatigue_score', 'fatigueLevel'])),
        ...emergencyRows.map((row) => row.fatigue_score ?? getFirstPayloadNumber([row.payload], ['fatigue_score', 'fatigueLevel'])),
        ...telemetryForSession.map((row) => row.score.maxFatigue ?? row.score.fatigueScore),
      ]);
      const telemetryAlertCount = maxOrNull(telemetryForSession.map((row) => row.score.alertCount)) ?? 0;
      const emergencyCount = Math.max(
        emergencyRows.length,
        telemetryForSession.filter((row) => row.emergency.active).length,
      );

      return {
        sessionId,
        vehicleId:
          session?.vehicle_id ??
          telemetryLast?.vehicleId ??
          getFirstPayloadText(payloads, ['vehicle_id', 'vehicleId', 'v']) ??
          'sin-vehiculo',
        driverId:
          session?.driver_id ??
          telemetryLast?.driverId ??
          getFirstPayloadText(payloads, ['driver_id', 'driverId', 'd']) ??
          'sin-conductor',
        startTime,
        endTime,
        durationMinutes,
        maxFatigue:
          typeof session?.max_fatigue === 'number' ? session.max_fatigue : derivedMaxFatigue,
        alertCount: Math.max(session?.alert_count ?? 0, eventRows.length, telemetryAlertCount),
        avgPerclos:
          metricsRows.length > 0
            ? average(metricsRows.map((row) => row.perclos))
            : average(telemetryForSession.map((row) => row.metrics.perclos)),
        avgFatigue:
          metricsRows.length > 0
            ? average(metricsRows.map((row) => row.fatigue_score))
            : average([
                ...telemetryForSession.map((row) => row.score.fatigueScore),
                ...eventRows.map((row) => row.fatigue_score),
                ...emergencyRows.map((row) => row.fatigue_score),
              ]),
        emergencyCount,
      };
    })
    .sort((left, right) => {
      const leftTime = left.endTime ?? left.startTime ?? new Date(0);
      const rightTime = right.endTime ?? right.startTime ?? new Date(0);
      return rightTime.getTime() - leftTime.getTime();
    });
}

function buildDriverProfiles(
  sessions: SessionViewModel[],
  events: EventRow[],
  emergencies: EmergencyAlertRow[],
): DriverRiskProfile[] {
  const profiles = new Map<string, DriverRiskProfile>();
  const sessionsById = new Map<string, SessionViewModel>();

  sessions.forEach((session) => {
    sessionsById.set(session.sessionId, session);
  });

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
    const linkedSession = normalizeSessionId(event.session_id)
      ? sessionsById.get(normalizeSessionId(event.session_id)!)
      : undefined;
    const key = linkedSession?.driverId ?? 'sin-conductor';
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
    current.topEvents.push(translateEventKind(event.event_type, 'Evento'));
    if (linkedSession?.vehicleId) {
      current.vehicles = Array.from(new Set([...current.vehicles, linkedSession.vehicleId]));
    }

    profiles.set(key, current);
  });

  emergencies.forEach((emergency) => {
    const linkedSession = normalizeSessionId(emergency.session_id)
      ? sessionsById.get(normalizeSessionId(emergency.session_id)!)
      : undefined;
    const key = linkedSession?.driverId ?? 'sin-conductor';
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
    if (linkedSession?.vehicleId) {
      current.vehicles = Array.from(new Set([...current.vehicles, linkedSession.vehicleId]));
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
  const [isAdmin, setIsAdmin] = useState(() => isAdminUnlocked());
  const [clockMs, setClockMs] = useState(() => Date.now());
  const [mqttAlertHistory, setMqttAlertHistory] = useState<AlertFeedItem[]>(() => loadStoredAlertHistory());
  const somnolenceNotificationStateRef = useRef<Map<string, { severity: 'ALTO' | 'CRITICO'; timestamp: number }>>(new Map());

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
    subscribedTopics,
  } = useMqtt();

  const queryClient = useQueryClient();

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

  const fleetsQuery = useQuery({
    queryKey: ['supabase', 'fleets'],
    enabled: supabaseConfig.enabled,
    queryFn: () => fetchFleets(supabaseConfig),
    refetchInterval: 60_000,
  });

  const devicesQuery = useQuery({
    queryKey: ['supabase', 'devices'],
    enabled: supabaseConfig.enabled,
    queryFn: () => fetchDevices(supabaseConfig),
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

  const histTelemetryQuery = useQuery({
    queryKey: ['supabase', 'hist-telemetry', histDateFrom, histDateTo],
    enabled: supabaseConfig.enabled && activeSection === 'historico',
    queryFn: () => fetchTelemetryRange(supabaseConfig, histFromIso, histToIso, 5000),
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
        sessionId: telemetry.sessionId,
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
        sessionId: telemetry.sessionId,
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

  const historicalTelemetryByRange = useMemo(
    () =>
      (histTelemetryQuery.data ?? [])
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
    [histTelemetryQuery.data],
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
  const onlineVehicleIds = new Set(onlineVehicles.map((vehicle) => vehicle.vehicleId));
  const detectedVehicleIds = new Set(fleetTelemetry.map((vehicle) => vehicle.vehicleId));
  const fleetCount = fleetsQuery.data?.length ?? 0;
  const registeredDeviceCount = devicesQuery.data?.length ?? 0;
  const devicesOnlineCount = (devicesQuery.data ?? []).filter(
    (device) => device.vehicle_id !== null && device.vehicle_id !== undefined && onlineVehicleIds.has(device.vehicle_id),
  ).length;
  const activeAlertsCount = fleetTelemetry.filter((vehicle) => vehicle.alerts.active).length;
  const activeEmergenciesCount = fleetTelemetry.filter((vehicle) => vehicle.emergency.active).length;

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

  const fallbackSessionModels = useMemo(
    () => buildTelemetrySessionViewModels(combinedTelemetryHistory, now),
    [combinedTelemetryHistory, now],
  );

  const sessionModels = useMemo(() => {
    const supabaseSessions = buildSessionViewModels(
      sessionsQuery.data ?? [],
      metricsQuery.data ?? [],
      emergenciesQuery.data ?? [],
      eventsQuery.data ?? [],
      historicalTelemetry,
    );
    return supabaseSessions.length > 0 ? supabaseSessions : fallbackSessionModels;
  }, [emergenciesQuery.data, eventsQuery.data, fallbackSessionModels, historicalTelemetry, metricsQuery.data, sessionsQuery.data]);

  const activeSessionModels = useMemo(() => {
    const activeSessionIds = new Set(
      (activeSessionsQuery.data ?? [])
        .map((session) => normalizeSessionId(session.session_id))
        .filter((sessionId): sessionId is string => sessionId !== null),
    );
    const supabaseActiveSessions = buildSessionViewModels(
      activeSessionsQuery.data ?? [],
      metricsQuery.data ?? [],
      emergenciesQuery.data ?? [],
      eventsQuery.data ?? [],
      historicalTelemetry,
    ).filter((session) => activeSessionIds.has(session.sessionId));
    if (supabaseActiveSessions.length > 0) return supabaseActiveSessions;

    return fallbackSessionModels.filter((session) => session.endTime === null);
  }, [activeSessionsQuery.data, emergenciesQuery.data, eventsQuery.data, fallbackSessionModels, historicalTelemetry, metricsQuery.data]);

  const alertFeed = useMemo<AlertFeedItem[]>(() => {
    const sessionsById = new Map<string, SessionViewModel>();
    sessionModels.forEach((session) => {
      sessionsById.set(session.sessionId, session);
    });

    const eventItems = (eventsQuery.data ?? []).map((event) => {
      const sessionId = normalizeSessionId(event.session_id);
      const linkedSession = sessionId ? sessionsById.get(sessionId) : undefined;
      const parameterValue = getEventParameterValue(event);

      return {
        id: `event-${event.id ?? event.ts ?? 'sin-id'}-${event.session_id ?? 'sin-session'}-${event.event_type ?? 'evento'}`,
        timestamp: parseDate(event.ts) ?? new Date(),
        sessionId,
        vehicleId: linkedSession?.vehicleId ?? 'sin-vehiculo',
        driverId: linkedSession?.driverId ?? 'sin-conductor',
        source: 'events' as const,
        severity: getEventSeverity(event),
        kind: translateEventKind(event.event_type, 'Evento'),
        score:
          typeof event.fatigue_score === 'number' ? `${event.fatigue_score.toFixed(0)} pts` : 'N/D',
        duration: formatDurationMs(event.duration_ms),
        detail: parameterValue
          ? `Valor parametro: ${parameterValue}`
          : 'Evento historico registrado.',
      } satisfies AlertFeedItem;
    });

    const emergencyItems = (emergenciesQuery.data ?? []).map((event) => {
      const sessionId = normalizeSessionId(event.session_id);
      const linkedSession = sessionId ? sessionsById.get(sessionId) : undefined;
      const payloadFatigue = getFirstPayloadNumber([event.payload], ['fatigue_score', 'fatigueLevel']);

      return {
        id: `emergency-${event.id ?? event.ts ?? 'sin-id'}-${event.session_id ?? 'sin-session'}-${event.emergency_type ?? 'emergencia'}`,
        timestamp: parseDate(event.ts) ?? new Date(),
        sessionId,
        vehicleId: linkedSession?.vehicleId ?? 'sin-vehiculo',
        driverId: linkedSession?.driverId ?? 'sin-conductor',
        source: 'emergency_alerts' as const,
        severity: 'EMERGENCIA',
        kind: translateEventKind(event.emergency_type, 'Emergencia'),
        score:
          typeof event.fatigue_score === 'number'
            ? `${event.fatigue_score.toFixed(0)} pts`
            : payloadFatigue !== null
              ? `${payloadFatigue.toFixed(0)} pts`
              : 'N/D',
        duration:
          typeof event.duration_seconds === 'number' && event.duration_seconds > 0
            ? `${event.duration_seconds.toFixed(1)} s`
            : 'N/D',
        detail: 'Registro critico historico.',
      } satisfies AlertFeedItem;
    });

    return [...mqttAlertHistory, ...eventItems, ...emergencyItems]
      .sort((left, right) => right.timestamp.getTime() - left.timestamp.getTime())
      .slice(0, 60);
  }, [emergenciesQuery.data, eventsQuery.data, mqttAlertHistory, sessionModels]);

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
        panelLabel: 'Base de datos sin configurar',
        detail: 'Faltan VITE_SUPABASE_URL y/o VITE_SUPABASE_ANON_KEY.',
      };
    }

    if (supabaseErrorMessage) {
      return {
        badgeVariant: 'destructive' as const,
        badgeLabel: 'Con error',
        panelLabel: 'Base de datos con error',
        detail: supabaseErrorMessage,
      };
    }

    if (supabaseRowsLoaded === 0) {
      return {
        badgeVariant: 'warning' as const,
        badgeLabel: 'Sin historico',
        panelLabel: 'Sin historico',
        detail:
          'La conexion responde, pero `telemetry_raw`, `sessions`, `events`, `emergency_alerts` y `metrics_summary` no devolvieron filas. Si sabes que hay datos cargados, lo mas probable es RLS sin policy de SELECT para `anon` o que este frontend apunta a otro proyecto de Supabase.',
      };
    }

    return {
      badgeVariant: 'success' as const,
      badgeLabel: 'Listo',
      panelLabel: 'Base de datos lista',
      detail: `Filas leidas: telemetry_raw ${supabaseTableCounts.telemetryRaw}, sessions ${supabaseTableCounts.sessions}, events ${supabaseTableCounts.events}, emergency_alerts ${supabaseTableCounts.emergencyAlerts}, metrics_summary ${supabaseTableCounts.metricsSummary}.`,
    };
  }, [supabaseConfig.enabled, supabaseErrorMessage, supabaseRowsLoaded, supabaseTableCounts]);

  const topVehicleAlerts = useMemo(() => {
    const counts = new Map<string, number>();
    const sessionsById = new Map<string, SessionViewModel>();
    sessionModels.forEach((session) => {
      sessionsById.set(session.sessionId, session);
    });

    const sourceItems =
      (eventsQuery.data ?? []).length > 0
        ? (eventsQuery.data ?? []).map((event) => ({
            vehicleId:
              (normalizeSessionId(event.session_id)
                ? sessionsById.get(normalizeSessionId(event.session_id)!)?.vehicleId
                : null) ?? 'sin-vehiculo',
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
  }, [eventsQuery.data, mqttAlertHistory, sessionModels]);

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

  const somnolenceNotifications = useMemo(
    () => buildSomnolenceNotifications(activeSessionModels, sustainedFatigueSummary),
    [activeSessionModels, sustainedFatigueSummary],
  );

  useEffect(() => {
    const activeKeys = new Set(somnolenceNotifications.map((item) => item.sessionId));
    const previous = somnolenceNotificationStateRef.current;
    const next = new Map<string, { severity: 'ALTO' | 'CRITICO'; timestamp: number }>();
    const nowMs = Date.now();

    previous.forEach((value, key) => {
      if (activeKeys.has(key)) {
        next.set(key, value);
      }
    });

    somnolenceNotifications.forEach((notification) => {
      const existing = previous.get(notification.sessionId);
      const withinCooldown =
        existing !== undefined && nowMs - existing.timestamp < SOMNOLENCE_NOTIFICATION_COOLDOWN_MS;
      const sameSeverity = existing?.severity === notification.severity;

      if (withinCooldown && sameSeverity) {
        next.set(notification.sessionId, existing);
        return;
      }

      if (notification.severity === 'CRITICO') {
        toast.error(notification.title, {
          id: `somnolencia-${notification.sessionId}`,
          description: notification.description,
          duration: 15000,
        });
        void playSomnolenceAlert('critico');
      } else {
        toast.warning(notification.title, {
          id: `somnolencia-${notification.sessionId}`,
          description: notification.description,
          duration: 12000,
        });
        void playSomnolenceAlert('aviso');
      }

      next.set(notification.sessionId, { severity: notification.severity, timestamp: nowMs });
    });

    somnolenceNotificationStateRef.current = next;
  }, [somnolenceNotifications]);

  const histSessionModels = useMemo(
    () =>
      buildSessionViewModels(
        histSessionsQuery.data ?? [],
        histMetricsQuery.data ?? [],
        histEmergenciesQuery.data ?? [],
        histEventsQuery.data ?? [],
        historicalTelemetryByRange,
      ),
    [histSessionsQuery.data, histMetricsQuery.data, histEmergenciesQuery.data, histEventsQuery.data, historicalTelemetryByRange],
  );

  const histAlertFeed = useMemo<AlertFeedItem[]>(() => {
    const sessionsById = new Map<string, SessionViewModel>();
    histSessionModels.forEach((session) => {
      sessionsById.set(session.sessionId, session);
    });

    const eventItems = (histEventsQuery.data ?? []).map((event) => {
      const sessionId = normalizeSessionId(event.session_id);
      const linkedSession = sessionId ? sessionsById.get(sessionId) : undefined;
      const parameterValue = getEventParameterValue(event);

      return {
        id: `hist-event-${String(event.id ?? event.ts ?? 'sin-id')}-${event.event_type ?? 'evento'}`,
        timestamp: parseDate(event.ts) ?? new Date(),
        sessionId,
        vehicleId: linkedSession?.vehicleId ?? 'sin-vehiculo',
        driverId: linkedSession?.driverId ?? 'sin-conductor',
        source: 'events' as const,
        severity: getEventSeverity(event),
        kind: translateEventKind(event.event_type, 'Evento'),
        score: typeof event.fatigue_score === 'number' ? `${event.fatigue_score.toFixed(0)} pts` : 'N/D',
        duration: formatDurationMs(event.duration_ms),
        detail: parameterValue ? `Valor: ${parameterValue}` : '',
      } satisfies AlertFeedItem;
    });

    const emergencyItems = (histEmergenciesQuery.data ?? []).map((event) => {
      const sessionId = normalizeSessionId(event.session_id);
      const linkedSession = sessionId ? sessionsById.get(sessionId) : undefined;
      const payloadFatigue = getFirstPayloadNumber([event.payload], ['fatigue_score', 'fatigueLevel']);

      return {
        id: `hist-emergency-${String(event.id ?? event.ts ?? 'sin-id')}-${event.emergency_type ?? 'emergencia'}`,
        timestamp: parseDate(event.ts) ?? new Date(),
        sessionId,
        vehicleId: linkedSession?.vehicleId ?? 'sin-vehiculo',
        driverId: linkedSession?.driverId ?? 'sin-conductor',
        source: 'emergency_alerts' as const,
        severity: 'EMERGENCIA',
        kind: translateEventKind(event.emergency_type, 'Emergencia'),
        score:
          typeof event.fatigue_score === 'number'
            ? `${event.fatigue_score.toFixed(0)} pts`
            : payloadFatigue !== null
              ? `${payloadFatigue.toFixed(0)} pts`
              : 'N/D',
        duration:
          typeof event.duration_seconds === 'number' && event.duration_seconds > 0
            ? `${event.duration_seconds.toFixed(1)} s`
            : 'N/D',
        detail: '',
      } satisfies AlertFeedItem;
    });

    return [...eventItems, ...emergencyItems].sort(
      (left, right) => right.timestamp.getTime() - left.timestamp.getTime(),
    );
  }, [histEmergenciesQuery.data, histEventsQuery.data, histSessionModels]);

  const histAvgFatigue = useMemo(
    () => average((histMetricsQuery.data ?? []).map((m) => m.fatigue_score)),
    [histMetricsQuery.data],
  );

  const [reportFleetId, setReportFleetId] = useState<string>('all');

  const deviceFleetIndex = useMemo(() => {
    const fleetNameById = new Map((fleetsQuery.data ?? []).map((fleet) => [fleet.id, fleet.name]));
    const fleetIdByVehicle = new Map<string, string>();
    const fleetNameByVehicle = new Map<string, string>();
    (devicesQuery.data ?? []).forEach((device) => {
      if (device.vehicle_id && device.fleet_id) {
        fleetIdByVehicle.set(device.vehicle_id, device.fleet_id);
        fleetNameByVehicle.set(device.vehicle_id, fleetNameById.get(device.fleet_id) ?? 'Sin flota');
      }
    });
    return { fleetIdByVehicle, fleetNameByVehicle };
  }, [devicesQuery.data, fleetsQuery.data]);

  const buildReportPayload = useCallback(
    (limit: number) => {
      const fleetName =
        reportFleetId === 'all'
          ? 'Todas las flotas'
          : (fleetsQuery.data ?? []).find((fleet) => fleet.id === reportFleetId)?.name ?? 'Flota';
      const sessions =
        reportFleetId === 'all'
          ? histSessionModels
          : histSessionModels.filter(
              (session) => deviceFleetIndex.fleetIdByVehicle.get(session.vehicleId) === reportFleetId,
            );
      const avgFatigue = average(sessions.map((session) => session.avgFatigue ?? session.maxFatigue));

      return {
        title: `Reporte de Fatiga - ${fleetName} - ${histDateFrom} al ${histDateTo}`,
        generatedAt: new Date().toLocaleString('es-DO'),
        summaryItems: [
          { label: 'Flota', value: fleetName, detail: `Del ${histDateFrom} al ${histDateTo}` },
          { label: 'Sesiones en el periodo', value: String(sessions.length), detail: `Del ${histDateFrom} al ${histDateTo}` },
          {
            label: 'Emergencias',
            value: String(sessions.filter((session) => session.emergencyCount > 0).length),
            detail: 'Sesiones con al menos una emergencia',
          },
          { label: 'Fatiga promedio', value: formatNullableNumber(avgFatigue, 1) ?? 'N/D', detail: 'Promedio general de fatiga' },
        ],
        highlights: [
          `${sessions.filter((session) => (session.maxFatigue ?? 0) >= 60).length} sesiones con fatiga alta (>= 60 pts)`,
          `${sessions.filter((session) => session.emergencyCount > 0).length} sesiones con al menos una emergencia`,
          `${sessions.reduce((total, session) => total + session.alertCount, 0)} alertas acumuladas en el periodo`,
        ],
        rows: sessions.slice(0, limit).map((session) => ({
          vehicleId: session.vehicleId,
          fleet: deviceFleetIndex.fleetNameByVehicle.get(session.vehicleId) ?? 'Sin flota',
          driverName: session.driverId,
          drivingTime: formatMinutes(session.durationMinutes),
          fatigueScore: formatNullableNumber(session.maxFatigue) ?? 'N/D',
          status: session.endTime ? 'Finalizada' : 'Activa',
          alerts: String(session.alertCount),
          lastUpdate: formatDateTime(session.endTime ?? session.startTime),
        })),
      };
    },
    [reportFleetId, fleetsQuery.data, histSessionModels, deviceFleetIndex, histDateFrom, histDateTo],
  );

  const handleExportExcel = useCallback(() => {
    exportReportToExcel(buildReportPayload(500));
  }, [buildReportPayload]);

  const handleExportPdf = useCallback(() => {
    exportReportToPdf(buildReportPayload(200));
  }, [buildReportPayload]);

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
      key: 'flotas',
      label: 'Flotas',
      description: 'Flotas y dispositivos registrados',
      icon: Truck,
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
      description: 'Conexion y base de datos',
      icon: Settings2,
    },
  ];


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

  const handleValidateDeviceCode = useCallback(
    (code: string) => findDeviceByCode(supabaseConfig, code),
    [supabaseConfig],
  );

  const handleAssignDevice = useCallback(
    async (deviceId: string, fleetId: string) => {
      await assignDeviceToFleet(supabaseConfig, deviceId, fleetId);
      await queryClient.invalidateQueries({ queryKey: ['supabase', 'devices'] });
    },
    [queryClient, supabaseConfig],
  );

  const handleCreateFleet = useCallback(
    async (input: { name: string; description: string }) => {
      await createFleet(supabaseConfig, input);
      await queryClient.invalidateQueries({ queryKey: ['supabase', 'fleets'] });
    },
    [queryClient, supabaseConfig],
  );

  const handleDeleteFleet = useCallback(
    async (fleetId: string) => {
      await deleteFleet(supabaseConfig, fleetId);
      await queryClient.invalidateQueries({ queryKey: ['supabase', 'fleets'] });
      await queryClient.invalidateQueries({ queryKey: ['supabase', 'devices'] });
    },
    [queryClient, supabaseConfig],
  );

  const handleUnlockAdmin = useCallback((password: string) => {
    if (verifyAdminPassword(password)) {
      setAdminUnlocked(true);
      setIsAdmin(true);
      return true;
    }
    return false;
  }, []);

  const handleLockAdmin = useCallback(() => {
    setAdminUnlocked(false);
    setIsAdmin(false);
  }, []);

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
              Monitoreo en tiempo real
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
                    Conexion
                  </span>
                  <Badge variant={getBadgeVariantForConnection(status === 'connected')}>
                    {status === 'connected' ? 'Conectado' : status === 'connecting' ? 'Conectando' : 'Desconectado'}
                  </Badge>
                </div>
              </div>

              <div className="rounded-2xl border border-sidebar-border bg-background/80 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium uppercase tracking-[0.18em] text-sidebar-foreground/70">
                    Base de datos
                  </span>
                  <Badge variant={supabaseStatusMeta.badgeVariant}>
                    {supabaseStatusMeta.badgeLabel}
                  </Badge>
                </div>
              </div>

              <div className="rounded-2xl border border-sidebar-border bg-background/80 p-3">
                <p className="text-xs font-medium uppercase tracking-[0.18em] text-sidebar-foreground/70">
                  Ultimo mensaje
                </p>
                <p className="mt-2 text-xs text-sidebar-foreground/70">
                  {lastMessage ? formatDateTime(lastMessage.timestamp) : 'Todavia sin mensajes entrantes'}
                </p>
              </div>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        {isAdmin && (
          <SidebarFooter className="p-3">
            <div className="rounded-2xl border border-sidebar-border bg-background/80 p-3">
              <p className="mb-2 text-xs font-medium text-sidebar-foreground/70">Modo administrador</p>
              <Button variant="outline" className="w-full" onClick={handleLockAdmin}>
                <LogOut className="mr-2 h-4 w-4" />
                Cerrar sesion
              </Button>
            </div>
          </SidebarFooter>
        )}
      </Sidebar>

      <SidebarInset>
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
          {activeSection === 'monitor' && (
            <div className="space-y-6">
              <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                <Card className="gradient-card border-border/60">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <CardDescription>Vehiculos online</CardDescription>
                      <Wifi className="h-5 w-5 text-primary" />
                    </div>
                    <CardTitle>{onlineVehicles.length}</CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0 text-sm text-muted-foreground">
                    {fleetTelemetry.length} vehiculos visibles.
                  </CardContent>
                </Card>

                <Card className="gradient-card border-border/60">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <CardDescription>Flotas registradas</CardDescription>
                      <Truck className="h-5 w-5 text-primary" />
                    </div>
                    <CardTitle>{fleetCount}</CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0 text-sm text-muted-foreground">
                    {registeredDeviceCount} dispositivos en total.
                  </CardContent>
                </Card>

                <Card className="gradient-card border-border/60">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <CardDescription>Dispositivos en linea</CardDescription>
                      <Radio className="h-5 w-5 text-primary" />
                    </div>
                    <CardTitle>{devicesOnlineCount}/{registeredDeviceCount}</CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0 text-sm text-muted-foreground">
                    Dispositivos registrados emitiendo telemetria.
                  </CardContent>
                </Card>

                <Card className="gradient-card border-border/60">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <CardDescription>Alertas activas</CardDescription>
                      <AlertTriangle className="h-5 w-5 text-primary" />
                    </div>
                    <CardTitle>{activeAlertsCount}</CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0 text-sm text-muted-foreground">
                    {activeEmergenciesCount} en emergencia ahora.
                  </CardContent>
                </Card>
              </section>

              <Card>
                <CardHeader>
                  <CardTitle>Flota en vivo</CardTitle>
                  <CardDescription>
                    Vista consolidada por vehiculo con la ultima informacion recibida.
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
                        <TableHead>En vivo</TableHead>
                        <TableHead>Historial</TableHead>
                        <TableHead>Ultimo mensaje</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {fleetTelemetry.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={10} className="text-center text-muted-foreground">
                            No hay telemetria disponible todavia.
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
                  Combina las alertas activas con el historial registrado.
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
                            ? 'Aun no hay alertas registradas en el historial.'
                            : 'No hay alertas activas ni registros historicos para mostrar.'}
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
                                ? 'Aun no hay sesiones activas registradas.'
                                : 'No hay sesiones activas ni suficiente telemetria en vivo en este momento.'}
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
                      Ubica las sesiones con comportamiento sostenido.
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
                        No hay datos recientes suficientes para estimar fatiga sostenida.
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
                              ? 'Aun no hay historial de sesiones disponible.'
                              : 'No hay datos suficientes para construir el historial de sesiones.'}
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
                                ? 'Aun no hay historial suficiente para perfilar conductores.'
                                : 'No hay historial ni telemetria acumulada suficiente para perfilar conductores.'}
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
                    Filtra sesiones, eventos y emergencias por rango de fechas.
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
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs text-muted-foreground">Flota</label>
                      <select
                        value={reportFleetId}
                        onChange={(e) => setReportFleetId(e.target.value)}
                        className="rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground"
                      >
                        <option value="all">Todas las flotas</option>
                        {(fleetsQuery.data ?? []).map((fleet) => (
                          <option key={fleet.id} value={fleet.id}>
                            {fleet.name}
                          </option>
                        ))}
                      </select>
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
                        Conecta la base de datos desde Configuracion para activar el historico.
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
                      {histSessionsQuery.isLoading || histTelemetryQuery.isLoading ? '...' : histSessionModels.length}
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
                    Promedio general de fatiga.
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
                  {histSessionsQuery.isLoading || histTelemetryQuery.isLoading ? (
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
                                ? 'Conecta la base de datos para ver el historico de sesiones.'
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
                      ? `Mostrando primeros 100 de ${histAlertFeed.length} registros.`
                      : `${histAlertFeed.length} registros.`}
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
                                ? 'Conecta la base de datos para ver eventos historicos.'
                                : 'No hay eventos en el rango seleccionado.'}
                            </TableCell>
                          </TableRow>
                        ) : (
                          histAlertFeed.slice(0, 100).map((alert) => (
                            <TableRow key={alert.id}>
                              <TableCell>{formatDateTime(alert.timestamp)}</TableCell>
                              <TableCell>{formatAlertSource(alert.source)}</TableCell>
                              <TableCell className="font-mono text-xs">{alert.sessionId ?? 'sin-session'}</TableCell>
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

          {activeSection === 'flotas' && (
            <FleetManager
              fleets={fleetsQuery.data ?? []}
              devices={devicesQuery.data ?? []}
              onlineVehicleIds={onlineVehicleIds}
              detectedVehicleIds={detectedVehicleIds}
              loading={fleetsQuery.isLoading || devicesQuery.isLoading}
              error={getErrorMessage(fleetsQuery.error) ?? getErrorMessage(devicesQuery.error)}
              isAdmin={isAdmin}
              onValidateCode={handleValidateDeviceCode}
              onAssignDevice={handleAssignDevice}
              onCreateFleet={handleCreateFleet}
              onDeleteFleet={handleDeleteFleet}
            />
          )}

          {activeSection === 'configuracion' && !isAdmin && (
            <AdminUnlockCard onUnlock={handleUnlockAdmin} />
          )}

          {activeSection === 'configuracion' && isAdmin && (
            <div className="space-y-6">
              <div className="flex justify-end">
                <Button variant="outline" onClick={handleLockAdmin}>
                  Bloquear configuracion
                </Button>
              </div>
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
                      'VITE_MQTT_SUBSCRIBE_TOPIC=test/connection',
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

function AdminUnlockCard({ onUnlock }: { onUnlock: (password: string) => boolean }) {
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const submit = () => {
    if (!onUnlock(password)) {
      setErrorMsg('Contrasena incorrecta.');
      setPassword('');
    }
  };

  return (
    <Card className="mx-auto max-w-md">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-primary" />
          Configuracion protegida
        </CardTitle>
        <CardDescription>
          Ingresa la contrasena de administrador para ver y editar la configuracion.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Label htmlFor="admin-password">Contrasena</Label>
        <Input
          id="admin-password"
          type="password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            setErrorMsg(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              submit();
            }
          }}
          autoFocus
        />
        {errorMsg && <p className="text-sm text-destructive">{errorMsg}</p>}
        <Button className="w-full" onClick={submit}>
          Desbloquear
        </Button>
      </CardContent>
    </Card>
  );
}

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
