import { useEffect, useState, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { BarChart2, RefreshCw, Download, Calendar, AlertTriangle, FileText, Activity } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  LineChart, Line, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import {
  paramLabel, emergencyLabel, resolutionLabel,
  formatDateTime, formatSeconds, formatMinutes, shortSession, makeFleetLookup, makeDriverLookup,
} from '@/lib/labels';
import { printProReport } from '@/lib/printReport';
import { useRegisteredVehicles } from '@/hooks/useRegisteredVehicles';

type SessionRecord = Tables<'sessions'>;
type EventRecord = Tables<'events'>;
type AlertRecord = Tables<'emergency_alerts'>;
type DeviceRecord = Tables<'devices'>;
type MetricTrend = { ts: string; fatigue_score: number | null };

const fatigueBadgeClass = (score: number) => {
  if (score >= 80) return 'bg-metric-danger/10 text-metric-danger';
  if (score >= 60) return 'bg-orange-500/10 text-orange-500';
  if (score >= 40) return 'bg-metric-warning/10 text-metric-warning';
  if (score >= 20) return 'bg-metric-info/10 text-metric-info';
  return 'bg-metric-success/10 text-metric-success';
};

const toDateInput = (d: Date) => d.toISOString().split('T')[0];

type KPIColor = 'info' | 'success' | 'warning' | 'danger';
const kpiColorMap: Record<KPIColor, { bg: string; text: string }> = {
  info:    { bg: 'bg-metric-info/10',    text: 'text-metric-info' },
  success: { bg: 'bg-metric-success/10', text: 'text-metric-success' },
  warning: { bg: 'bg-metric-warning/10', text: 'text-metric-warning' },
  danger:  { bg: 'bg-metric-danger/10',  text: 'text-metric-danger' },
};

const KPICard = ({
  title, value, icon, color = 'info',
}: { title: string; value: string | number; icon: React.ReactNode; color?: KPIColor }) => {
  const { bg, text } = kpiColorMap[color];
  return (
    <div className="bg-card rounded-xl border border-border p-4 flex items-center gap-3">
      <div className={`p-2 rounded-lg ${bg} ${text}`}>{icon}</div>
      <div>
        <p className="text-xs text-muted-foreground">{title}</p>
        <p className={`text-xl font-bold ${text}`}>{value}</p>
      </div>
    </div>
  );
};

const Reports = () => {
  const today = new Date();
  const sevenDaysAgo = new Date(today);
  sevenDaysAgo.setDate(today.getDate() - 7);

  const [dateFrom, setDateFrom] = useState(toDateInput(sevenDaysAgo));
  const [dateTo, setDateTo]     = useState(toDateInput(today));
  const [applied, setApplied]   = useState({ from: toDateInput(sevenDaysAgo), to: toDateInput(today) });

  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [events,   setEvents]   = useState<EventRecord[]>([]);
  const [alerts,   setAlerts]   = useState<AlertRecord[]>([]);
  const [metrics,  setMetrics]  = useState<MetricTrend[]>([]);
  const [devices,  setDevices]  = useState<DeviceRecord[]>([]);
  const [drivers,  setDrivers]  = useState<{ driver_code: string; name: string | null }[]>([]);
  const [loading,  setLoading]  = useState(false);

  const fleetLabel = useMemo(() => makeFleetLookup(devices), [devices]);
  const driverLabel = useMemo(() => makeDriverLookup(drivers), [drivers]);
  const { isRegistered } = useRegisteredVehicles();
  // Solo sesiones de equipos registrados (la data de no-agregados no se muestra).
  const visibleSessions = useMemo(() => sessions.filter((s) => isRegistered(s.vehicle_id)), [sessions, isRegistered]);

  const fetchAll = async (from: string, to: string) => {
    setLoading(true);
    const fromTs = `${from}T00:00:00`;
    const toTs   = `${to}T23:59:59`;

    const [{ data: s }, { data: e }, { data: a }, { data: m }, { data: d }, { data: dr }] = await Promise.all([
      supabase.from('sessions')
        .select('*')
        .gte('start_time', fromTs).lte('start_time', toTs)
        .order('start_time', { ascending: false })
        .limit(200),
      supabase.from('events')
        .select('*')
        .gte('ts', fromTs).lte('ts', toTs)
        .limit(500),
      supabase.from('emergency_alerts')
        .select('*')
        .gte('ts', fromTs).lte('ts', toTs)
        .limit(200),
      supabase.from('metrics_summary')
        .select('ts,fatigue_score')
        .gte('ts', fromTs).lte('ts', toTs)
        .order('ts', { ascending: true })
        .limit(2000),
      supabase.from('devices').select('*'),
      supabase.from('drivers').select('driver_code, name'),
    ]);

    if (s) setSessions(s as SessionRecord[]);
    if (e) setEvents(e as EventRecord[]);
    if (a) setAlerts(a as AlertRecord[]);
    if (m) setMetrics(m as unknown as MetricTrend[]);
    if (d) setDevices(d as DeviceRecord[]);
    if (dr) setDrivers(dr as { driver_code: string; name: string | null }[]);
    setLoading(false);
  };

  useEffect(() => { fetchAll(applied.from, applied.to); }, [applied]);

  const applyFilter = () => setApplied({ from: dateFrom, to: dateTo });

  const avgMaxFatigue = visibleSessions.length > 0
    ? Math.round(visibleSessions.reduce((sum, s) => sum + s.max_fatigue, 0) / visibleSessions.length)
    : 0;

  const trendData = useMemo(() => {
    const byDay: Record<string, number[]> = {};
    metrics.forEach(m => {
      const day = m.ts.split('T')[0];
      if (!byDay[day]) byDay[day] = [];
      if (m.fatigue_score !== null) byDay[day].push(m.fatigue_score);
    });
    return Object.entries(byDay)
      .map(([date, scores]) => ({
        date: date.slice(5),
        avgFatigue: scores.length
          ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
          : 0,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [metrics]);

  const eventsByType = useMemo(() => {
    const counts: Record<string, number> = {};
    events.forEach(e => { counts[e.event_type] = (counts[e.event_type] || 0) + 1; });
    return Object.entries(counts)
      .map(([type, count]) => ({ type: paramLabel(type), count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [events]);

  const exportCSV = () => {
    const header = 'sesion,unidad_flota,vehiculo_id,conductor,inicio,fin,fatiga_maxima,alertas';
    const rows = visibleSessions.map(s =>
      [
        s.session_id,
        fleetLabel(s.vehicle_id).fleet,
        s.vehicle_id,
        s.driver_id,
        s.start_time,
        s.end_time ?? '',
        s.max_fatigue,
        s.alert_count,
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `somnolert-${applied.from}_${applied.to}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const exportPDF = () => {
    printProReport({
      title: `Reporte de fatiga — ${applied.from} a ${applied.to}`,
      period: `${applied.from} a ${applied.to}`,
      generatedAt: new Date().toLocaleString('es-ES'),
      kpis: [
        { label: 'Sesiones', value: String(visibleSessions.length), tone: 'neutral' },
        {
          label: 'Fatiga máx. promedio',
          value: `${avgMaxFatigue}%`,
          tone: avgMaxFatigue >= 60 ? 'danger' : avgMaxFatigue >= 40 ? 'warn' : 'ok',
        },
        { label: 'Alertas de emergencia', value: String(alerts.length), tone: alerts.length > 0 ? 'danger' : 'ok' },
        { label: 'Eventos registrados', value: String(events.length), tone: 'neutral' },
      ],
      sessions: visibleSessions.map((s) => ({
        session: shortSession(s.session_id),
        fleet: fleetLabel(s.vehicle_id).fleet,
        driver: driverLabel(s.driver_id).name,
        start: formatDateTime(s.start_time),
        end: s.end_time ? formatDateTime(s.end_time) : 'En curso',
        duration: s.end_time
          ? formatMinutes(Math.round((new Date(s.end_time).getTime() - new Date(s.start_time).getTime()) / 60000))
          : '—',
        fatigue: s.max_fatigue,
        alerts: s.alert_count,
      })),
      alerts: alerts.map((a) => ({
        date: formatDateTime(a.ts),
        type: emergencyLabel(a.emergency_type),
        session: shortSession(a.session_id),
        duration: a.duration_seconds ? formatSeconds(a.duration_seconds) : '—',
        status: a.resolved_at ? 'Resuelta' : 'Activa',
        resolution: resolutionLabel(a.resolution_type),
      })),
    });
  };

  const tooltipStyle = {
    contentStyle: { background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8 },
    labelStyle: { color: 'hsl(var(--foreground))' },
  };

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <BarChart2 className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-2xl font-bold text-foreground">Histórico y Reportes</h1>
            <p className="text-sm text-muted-foreground">Período {applied.from} — {applied.to}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            onClick={exportCSV}
            variant="outline"
            size="sm"
            className="gap-2"
            disabled={loading || visibleSessions.length === 0}
          >
            <Download className="h-4 w-4" /> Exportar CSV
          </Button>
          <Button
            onClick={exportPDF}
            variant="outline"
            size="sm"
            className="gap-2"
            disabled={loading || visibleSessions.length === 0}
          >
            <FileText className="h-4 w-4" /> Exportar PDF
          </Button>
        </div>
      </div>

      {/* Date filter */}
      <div className="bg-card rounded-xl border border-border p-4 flex flex-wrap items-end gap-4">
        <Calendar className="h-5 w-5 text-muted-foreground self-center" />
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground font-medium">Desde</label>
          <input
            type="date"
            value={dateFrom}
            onChange={e => setDateFrom(e.target.value)}
            className="bg-background border border-border rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground font-medium">Hasta</label>
          <input
            type="date"
            value={dateTo}
            onChange={e => setDateTo(e.target.value)}
            className="bg-background border border-border rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <Button onClick={applyFilter} size="sm" className="gap-2" disabled={loading}>
          {loading
            ? <RefreshCw className="h-4 w-4 animate-spin" />
            : <RefreshCw className="h-4 w-4" />}
          Aplicar
        </Button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard
          title="Sesiones"
          value={visibleSessions.length}
          icon={<FileText className="h-4 w-4" />}
          color="info"
        />
        <KPICard
          title="Fatiga Máx Promedio"
          value={`${avgMaxFatigue}%`}
          icon={<Activity className="h-4 w-4" />}
          color={avgMaxFatigue >= 60 ? 'danger' : avgMaxFatigue >= 40 ? 'warning' : 'success'}
        />
        <KPICard
          title="Alertas de Emergencia"
          value={alerts.length}
          icon={<AlertTriangle className="h-4 w-4" />}
          color={alerts.length > 0 ? 'danger' : 'success'}
        />
        <KPICard
          title="Eventos Registrados"
          value={events.length}
          icon={<BarChart2 className="h-4 w-4" />}
          color="info"
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-card rounded-xl border border-border p-4">
          <h2 className="text-sm font-semibold text-foreground mb-4">Tendencia de Fatiga Promedio</h2>
          {trendData.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-sm text-muted-foreground">
              Sin datos para el período
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={trendData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                <Tooltip {...tooltipStyle} />
                <Line
                  type="monotone"
                  dataKey="avgFatigue"
                  stroke="hsl(var(--primary))"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  name="Fatiga Prom."
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-card rounded-xl border border-border p-4">
          <h2 className="text-sm font-semibold text-foreground mb-4">Eventos por Tipo (Top 8)</h2>
          {eventsByType.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-sm text-muted-foreground">
              Sin eventos para el período
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart
                data={eventsByType}
                layout="vertical"
                margin={{ top: 5, right: 20, left: 80, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                <YAxis
                  dataKey="type"
                  type="category"
                  tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
                  width={170}
                />
                <Tooltip {...tooltipStyle} />
                <Bar dataKey="count" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} name="Cantidad" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Sessions table */}
      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="p-4 border-b border-border">
          <h2 className="text-sm font-semibold text-foreground">
            Sesiones en el Período ({visibleSessions.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="text-left p-4 font-medium text-muted-foreground">Sesión</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Unidad de Flota</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Conductor</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Inicio</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Fin</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Duración</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Max Fatiga</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Alertas</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-muted-foreground">Cargando...</td>
                </tr>
              ) : visibleSessions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-muted-foreground">
                    No hay sesiones en este período.
                  </td>
                </tr>
              ) : visibleSessions.map(s => {
                const duration = s.end_time
                  ? Math.round(
                      (new Date(s.end_time).getTime() - new Date(s.start_time).getTime()) / 60000
                    )
                  : null;
                return (
                  <tr
                    key={s.session_id}
                    className="border-b border-border hover:bg-muted/30 transition-colors"
                  >
                    <td className="p-4 font-mono text-xs">{shortSession(s.session_id)}</td>
                    <td className="p-4">{fleetLabel(s.vehicle_id).fleet}</td>
                    <td className="p-4">{driverLabel(s.driver_id).name}</td>
                    <td className="p-4 whitespace-nowrap">{formatDateTime(s.start_time)}</td>
                    <td className="p-4 whitespace-nowrap">
                      {s.end_time ? formatDateTime(s.end_time) : 'En curso'}
                    </td>
                    <td className="p-4">{duration !== null ? formatMinutes(duration) : '—'}</td>
                    <td className="p-4">
                      <span
                        className={`px-2 py-1 rounded-full text-xs font-medium ${fatigueBadgeClass(s.max_fatigue)}`}
                      >
                        {s.max_fatigue}%
                      </span>
                    </td>
                    <td className="p-4 font-mono">{s.alert_count}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Emergency alerts (only shown when there are any) */}
      {alerts.length > 0 && (
        <div className="bg-card rounded-xl border border-border overflow-hidden">
          <div className="p-4 border-b border-border flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-metric-danger" />
            <h2 className="text-sm font-semibold text-foreground">
              Alertas de Emergencia ({alerts.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th className="text-left p-4 font-medium text-muted-foreground">Fecha</th>
                  <th className="text-left p-4 font-medium text-muted-foreground">Tipo</th>
                  <th className="text-left p-4 font-medium text-muted-foreground">Sesión</th>
                  <th className="text-left p-4 font-medium text-muted-foreground">Duración</th>
                  <th className="text-left p-4 font-medium text-muted-foreground">Estado</th>
                  <th className="text-left p-4 font-medium text-muted-foreground">Resolución</th>
                </tr>
              </thead>
              <tbody>
                {alerts.map(a => (
                  <tr
                    key={a.id}
                    className="border-b border-border hover:bg-muted/30 transition-colors"
                  >
                    <td className="p-4 whitespace-nowrap">{formatDateTime(a.ts)}</td>
                    <td className="p-4 font-medium">{emergencyLabel(a.emergency_type)}</td>
                    <td className="p-4 font-mono text-xs">{shortSession(a.session_id)}</td>
                    <td className="p-4">
                      {a.duration_seconds ? formatSeconds(a.duration_seconds) : '—'}
                    </td>
                    <td className="p-4">
                      <span
                        className={`px-2 py-1 rounded-full text-xs font-medium ${
                          a.resolved_at
                            ? 'bg-metric-success/10 text-metric-success'
                            : 'bg-metric-danger/10 text-metric-danger'
                        }`}
                      >
                        {a.resolved_at ? 'Resuelta' : 'Activa'}
                      </span>
                    </td>
                    <td className="p-4 text-muted-foreground">{resolutionLabel(a.resolution_type)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default Reports;
