import { useEffect, useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { ArrowLeft, Activity, AlertTriangle, Clock, Truck, User, Gauge } from 'lucide-react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceArea,
} from 'recharts';
import {
  formatDateTime, formatMinutes, paramLabel, emergencyLabel, makeFleetLookup, makeDriverLookup,
} from '@/lib/labels';

type SessionRow = Tables<'sessions'>;
type MetricRow = Tables<'metrics_summary'>;
type EventRow = Tables<'events'>;
type EmergencyRow = Tables<'emergency_alerts'>;

// Bandas de nivel (score 0-100) — la progresión cruza estas franjas.
const LEVELS = [
  { min: 0, max: 20, label: 'Normal', color: '#16a34a' },
  { min: 20, max: 40, label: 'Fatiga', color: '#2563eb' },
  { min: 40, max: 60, label: 'Somnolencia', color: '#d97706' },
  { min: 60, max: 80, label: 'Crítico', color: '#ea580c' },
  { min: 80, max: 100, label: 'Emergencia', color: '#dc2626' },
];

const SessionDetail = () => {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [session, setSession] = useState<SessionRow | null>(null);
  const [metrics, setMetrics] = useState<MetricRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [emergencies, setEmergencies] = useState<EmergencyRow[]>([]);
  const [devices, setDevices] = useState<{ device_code: string | null; vehicle_id: string | null; name: string | null; fleet_number: string | null }[]>([]);
  const [drivers, setDrivers] = useState<{ driver_code: string; name: string | null }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    (async () => {
      setLoading(true);
      const [sRes, mRes, eRes, aRes, dRes, drRes] = await Promise.all([
        supabase.from('sessions').select('*').eq('session_id', sessionId).maybeSingle(),
        supabase.from('metrics_summary').select('*').eq('session_id', sessionId).order('ts', { ascending: true }).limit(1000),
        supabase.from('events').select('*').eq('session_id', sessionId).order('ts', { ascending: true }).limit(500),
        supabase.from('emergency_alerts').select('*').eq('session_id', sessionId).order('ts', { ascending: true }).limit(100),
        supabase.from('devices').select('device_code, vehicle_id, name, fleet_number'),
        supabase.from('drivers').select('driver_code, name'),
      ]);
      if (!active) return;
      if (sRes.data) setSession(sRes.data as SessionRow);
      if (mRes.data) setMetrics(mRes.data as MetricRow[]);
      if (eRes.data) setEvents(eRes.data as EventRow[]);
      if (aRes.data) setEmergencies(aRes.data as EmergencyRow[]);
      if (dRes.data) setDevices(dRes.data as typeof devices);
      if (drRes.data) setDrivers(drRes.data as typeof drivers);
      setLoading(false);
    })();
    return () => { active = false; };
  }, [sessionId]);

  const fleetLabel = useMemo(() => makeFleetLookup(devices), [devices]);
  const driverLabel = useMemo(() => makeDriverLookup(drivers), [drivers]);

  const chartData = useMemo(
    () =>
      metrics.map((m) => ({
        time: new Date(m.ts).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
        score: m.fatigue_score ?? 0,
        level: m.fatigue_level ?? 0,
      })),
    [metrics],
  );

  // % de tiempo por nivel (cada fila de metrics_summary = 1 minuto).
  // Excluye ~5 min de calibración iniciales (sys.calibrated=false) como pide el PRD.
  const levelDistribution = useMemo(() => {
    const startMs = session?.start_time ? new Date(session.start_time).getTime() : null;
    const cutoff = startMs !== null ? startMs + 5 * 60 * 1000 : null;
    const afterCalib = cutoff !== null ? metrics.filter((m) => new Date(m.ts).getTime() >= cutoff) : metrics;
    // Si toda la sesión cae dentro de la calibración, usar todo para no dejarlo vacío.
    const rows = afterCalib.length > 0 ? afterCalib : metrics;
    const counts = [0, 0, 0, 0, 0];
    rows.forEach((m) => {
      const lvl = Math.min(4, Math.max(0, Math.round(m.fatigue_level ?? 0)));
      counts[lvl] += 1;
    });
    const total = counts.reduce((a, b) => a + b, 0) || 1;
    return LEVELS.map((L, i) => ({ ...L, minutes: counts[i], pct: Math.round((counts[i] / total) * 100) }));
  }, [metrics, session]);

  const durationMin =
    session?.end_time && session?.start_time
      ? Math.round((new Date(session.end_time).getTime() - new Date(session.start_time).getTime()) / 60000)
      : null;

  const fleet = session ? fleetLabel(session.vehicle_id).fleet : '—';
  const driver = session ? driverLabel(session.driver_id).name : '—';

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-3">
        <Link to="/sessions">
          <button className="p-2 rounded-lg border border-border hover:bg-accent text-muted-foreground">
            <ArrowLeft className="h-4 w-4" />
          </button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-foreground">Progresión de la sesión</h1>
          <p className="text-sm text-muted-foreground font-mono">{sessionId}</p>
        </div>
      </div>

      {loading ? (
        <div className="bg-card rounded-xl border border-border p-8 text-center text-muted-foreground">Cargando...</div>
      ) : !session ? (
        <div className="bg-card rounded-xl border border-border p-8 text-center text-muted-foreground">
          No se encontró la sesión.
        </div>
      ) : (
        <>
          {/* Cabecera de la sesión */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <InfoCard icon={Truck} label="Unidad de flota" value={fleet} />
            <InfoCard icon={User} label="Conductor" value={driver} />
            <InfoCard icon={Clock} label="Duración" value={durationMin !== null ? formatMinutes(durationMin) : (session.end_time ? '—' : 'En curso')} />
            <InfoCard icon={Gauge} label="Fatiga máxima" value={`${session.max_fatigue}%`} />
          </div>

          {/* Gráfica de progresión con bandas de nivel */}
          <div className="bg-card rounded-xl border border-border p-4">
            <div className="flex items-center gap-2 mb-1">
              <Activity className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold text-foreground">Progresión de la fatiga</h2>
            </div>
            <p className="text-xs text-muted-foreground mb-4">
              Puntaje de fatiga promedio por minuto. La somnolencia es un proceso: se ve cómo cruza
              las franjas de nivel (Normal → Emergencia).
            </p>
            {chartData.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-sm text-muted-foreground text-center px-4">
                Aún no hay resumen por minuto para esta sesión (metrics_summary se genera 1 vez por minuto).
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={chartData} margin={{ top: 5, right: 16, left: -8, bottom: 5 }}>
                  <defs>
                    <linearGradient id="scoreFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  {LEVELS.map((L) => (
                    <ReferenceArea key={L.label} y1={L.min} y2={L.max} fill={L.color} fillOpacity={0.06} strokeOpacity={0} />
                  ))}
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="time" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} minTickGap={24} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                  <Tooltip
                    contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8 }}
                    labelStyle={{ color: 'hsl(var(--foreground))' }}
                    formatter={(v: number) => [`${v}%`, 'Fatiga']}
                  />
                  <Area type="monotone" dataKey="score" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#scoreFill)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* % de tiempo por nivel */}
          <div className="bg-card rounded-xl border border-border p-4">
            <h2 className="text-sm font-semibold text-foreground mb-1">Tiempo por nivel</h2>
            <p className="text-xs text-muted-foreground mb-3">Excluye los ~5 min iniciales de calibración.</p>
            {metrics.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin datos por minuto.</p>
            ) : (
              <>
                <div className="flex w-full h-4 rounded-full overflow-hidden border border-border">
                  {levelDistribution.map((L) =>
                    L.pct > 0 ? (
                      <div key={L.label} style={{ width: `${L.pct}%`, background: L.color }} title={`${L.label}: ${L.pct}%`} />
                    ) : null,
                  )}
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-1 mt-3">
                  {levelDistribution.map((L) => (
                    <div key={L.label} className="flex items-center gap-2 text-xs">
                      <span className="inline-block w-3 h-3 rounded-sm" style={{ background: L.color }} />
                      <span className="text-foreground">{L.label}</span>
                      <span className="text-muted-foreground">{L.pct}% · {L.minutes} min</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Eventos y emergencias */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-card rounded-xl border border-border overflow-hidden">
              <div className="p-4 border-b border-border">
                <h2 className="text-sm font-semibold text-foreground">Eventos ({events.length})</h2>
              </div>
              <div className="max-h-72 overflow-y-auto">
                {events.length === 0 ? (
                  <p className="p-6 text-sm text-muted-foreground text-center">Sin eventos registrados.</p>
                ) : (
                  <table className="w-full text-sm">
                    <tbody>
                      {events.map((ev) => (
                        <tr key={ev.id} className="border-b border-border/70">
                          <td className="p-3 whitespace-nowrap text-muted-foreground text-xs">
                            {new Date(ev.ts).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
                          </td>
                          <td className="p-3 text-foreground">{paramLabel(ev.event_type)}</td>
                          <td className="p-3 text-right">
                            <span className="px-2 py-0.5 rounded-full text-xs bg-muted text-muted-foreground">
                              N{ev.severity_level ?? 0}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            <div className="bg-card rounded-xl border border-border overflow-hidden">
              <div className="p-4 border-b border-border flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-metric-danger" />
                <h2 className="text-sm font-semibold text-foreground">Emergencias ({emergencies.length})</h2>
              </div>
              <div className="max-h-72 overflow-y-auto">
                {emergencies.length === 0 ? (
                  <p className="p-6 text-sm text-muted-foreground text-center">Sin emergencias en esta sesión.</p>
                ) : (
                  <table className="w-full text-sm">
                    <tbody>
                      {emergencies.map((em) => (
                        <tr key={em.id} className="border-b border-border/70">
                          <td className="p-3 whitespace-nowrap text-muted-foreground text-xs">{formatDateTime(em.ts)}</td>
                          <td className="p-3 font-medium text-foreground">{emergencyLabel(em.emergency_type)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            La gráfica usa promedios por minuto (metrics_summary). Para el detalle fino cada 2 s
            (telemetry_raw con committed_level) se requiere el índice de rendimiento.
          </p>
        </>
      )}
    </div>
  );
};

function InfoCard({ icon: Icon, label, value }: { icon: typeof Truck; label: string; value: string }) {
  return (
    <div className="bg-card rounded-xl border border-border p-4 flex items-center gap-3">
      <div className="rounded-lg bg-muted p-2">
        <Icon className="h-5 w-5 text-primary" />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="font-semibold text-foreground truncate">{value}</p>
      </div>
    </div>
  );
}

export default SessionDetail;
