import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { BarChart3, RefreshCw, AlertTriangle, TrendingUp, TrendingDown, Minus, Activity, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { makeDriverLookup } from '@/lib/labels';

type DailyRow = {
  driver_id: string;
  day: string;
  minutes: number;
  avg_fatigue: number;
  max_fatigue: number;
  min_level_2: number;
  min_level_3: number;
  min_level_4: number;
};

const dateNDaysAgo = (n: number): string => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
};

interface Recommendation {
  label: string;
  tone: 'ok' | 'warn' | 'danger';
}

const toneClass: Record<Recommendation['tone'], string> = {
  ok: 'bg-metric-success/10 text-metric-success',
  warn: 'bg-metric-warning/10 text-metric-warning',
  danger: 'bg-metric-danger/10 text-metric-danger',
};

function weightedAvg(rows: DailyRow[]): number | null {
  let num = 0;
  let den = 0;
  for (const r of rows) {
    num += r.avg_fatigue * r.minutes;
    den += r.minutes;
  }
  return den > 0 ? Math.round(num / den) : null;
}

function recommend(avg7d: number | null, pctRisk: number, emergencies: number, trend: number): Recommendation {
  const avg = avg7d ?? 0;
  if (emergencies > 0) return { label: 'Evaluación médica', tone: 'danger' };
  if (avg >= 55 || pctRisk >= 20) return { label: 'Descanso / rotación', tone: 'danger' };
  if (avg >= 40 || pctRisk >= 10 || trend >= 5) return { label: 'Monitoreo cercano', tone: 'warn' };
  return { label: 'Sin acción', tone: 'ok' };
}

interface DriverAnalytics {
  driverId: string;
  name: string;
  avg7d: number | null;
  avg30d: number | null;
  trend: number;
  maxFatigue: number;
  pctRisk: number;
  emergencies: number;
  riskScore: number;
  rec: Recommendation;
}

const Analitica = () => {
  const [daily, setDaily] = useState<DailyRow[]>([]);
  const [drivers, setDrivers] = useState<{ driver_code: string; name: string | null }[]>([]);
  const [emergencies, setEmergencies] = useState<{ session_id: string | null }[]>([]);
  const [sessionsMap, setSessionsMap] = useState<{ session_id: string; driver_id: string }[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    setLoading(true);
    const since30 = dateNDaysAgo(30);
    const since30ts = `${since30}T00:00:00`;
    const [dailyRes, driversRes, emergRes, sessRes] = await Promise.all([
      supabase.from('driver_daily_metrics').select('*').gte('day', since30).order('day', { ascending: true }),
      supabase.from('drivers').select('driver_code, name'),
      supabase.from('emergency_alerts').select('session_id').gte('ts', since30ts).limit(1000),
      supabase.from('sessions').select('session_id, driver_id').limit(3000),
    ]);
    if (!dailyRes.error && dailyRes.data) setDaily(dailyRes.data as DailyRow[]);
    if (!driversRes.error && driversRes.data) setDrivers(driversRes.data as { driver_code: string; name: string | null }[]);
    if (!emergRes.error && emergRes.data) setEmergencies(emergRes.data as { session_id: string | null }[]);
    if (!sessRes.error && sessRes.data) setSessionsMap(sessRes.data as { session_id: string; driver_id: string }[]);
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  const driverLabel = useMemo(() => makeDriverLookup(drivers), [drivers]);

  // Emergencias (30d) por conductor (emergency_alerts → sessions → driver_id).
  const emergByDriver = useMemo(() => {
    const driverBySession = new Map<string, string>();
    sessionsMap.forEach((s) => driverBySession.set(s.session_id, s.driver_id));
    const map = new Map<string, number>();
    emergencies.forEach((e) => {
      const d = e.session_id ? driverBySession.get(e.session_id) : undefined;
      if (d) map.set(d, (map.get(d) ?? 0) + 1);
    });
    return map;
  }, [emergencies, sessionsMap]);

  const analytics = useMemo<DriverAnalytics[]>(() => {
    const today = new Date();
    const cut7 = new Date(today); cut7.setDate(today.getDate() - 7);
    const cut14 = new Date(today); cut14.setDate(today.getDate() - 14);

    const byDriver = new Map<string, DailyRow[]>();
    daily.forEach((r) => {
      const list = byDriver.get(r.driver_id) ?? [];
      list.push(r);
      byDriver.set(r.driver_id, list);
    });

    return Array.from(byDriver.entries())
      .map(([driverId, rows]) => {
        const last7 = rows.filter((r) => new Date(r.day) >= cut7);
        const prev7 = rows.filter((r) => new Date(r.day) >= cut14 && new Date(r.day) < cut7);
        const avg7d = weightedAvg(last7);
        const avg30d = weightedAvg(rows);
        const avgPrev7 = weightedAvg(prev7);
        const trend = avg7d !== null && avgPrev7 !== null ? avg7d - avgPrev7 : 0;
        const totalMin = rows.reduce((a, r) => a + r.minutes, 0) || 1;
        const riskMin = rows.reduce((a, r) => a + r.min_level_2 + r.min_level_3 + r.min_level_4, 0);
        const pctRisk = Math.round((riskMin / totalMin) * 100);
        const maxFatigue = rows.reduce((a, r) => Math.max(a, r.max_fatigue), 0);
        const emergencies = emergByDriver.get(driverId) ?? 0;
        const riskScore = Math.min(
          100,
          Math.round(0.5 * (avg7d ?? 0) + 0.3 * pctRisk + 0.2 * Math.min(100, emergencies * 30)),
        );
        return {
          driverId,
          name: driverLabel(driverId).name,
          avg7d,
          avg30d,
          trend,
          maxFatigue,
          pctRisk,
          emergencies,
          riskScore,
          rec: recommend(avg7d, pctRisk, emergencies, trend),
        };
      })
      .sort((a, b) => b.riskScore - a.riskScore);
  }, [daily, emergByDriver, driverLabel]);

  // Tendencia de flota: fatiga promedio ponderada por día (30d).
  const fleetTrend = useMemo(() => {
    const byDay = new Map<string, { num: number; den: number }>();
    daily.forEach((r) => {
      const cur = byDay.get(r.day) ?? { num: 0, den: 0 };
      cur.num += r.avg_fatigue * r.minutes;
      cur.den += r.minutes;
      byDay.set(r.day, cur);
    });
    return Array.from(byDay.entries())
      .map(([day, v]) => ({ day: day.slice(5), avg: v.den > 0 ? Math.round(v.num / v.den) : 0 }))
      .sort((a, b) => a.day.localeCompare(b.day));
  }, [daily]);

  const fleetAvg7d = useMemo(() => {
    const vals = analytics.map((a) => a.avg7d).filter((v): v is number => v !== null);
    return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
  }, [analytics]);
  const atRisk = analytics.filter((a) => a.rec.tone !== 'ok').length;
  const totalEmerg = analytics.reduce((a, d) => a + d.emergencies, 0);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <BarChart3 className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-2xl font-bold text-foreground">Analítica y decisiones</h1>
            <p className="text-sm text-muted-foreground">Promedios de fatiga y recomendaciones sobre el historial (30 días)</p>
          </div>
        </div>
        <Button onClick={fetchData} variant="outline" size="sm" className="gap-2">
          <RefreshCw className="h-4 w-4" /> Actualizar
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <SummaryCard icon={Activity} label="Fatiga promedio flota (7d)" value={`${fleetAvg7d}%`} />
        <SummaryCard icon={AlertTriangle} label="Conductores con recomendación" value={String(atRisk)} />
        <SummaryCard icon={Users} label="Emergencias (30d)" value={String(totalEmerg)} />
      </div>

      <div className="bg-card rounded-xl border border-border p-4">
        <h2 className="text-sm font-semibold text-foreground mb-3">Tendencia de fatiga de la flota (30 días)</h2>
        {fleetTrend.length === 0 ? (
          <div className="h-48 flex items-center justify-center text-sm text-muted-foreground">Sin datos en el período.</div>
        ) : (
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={fleetTrend} margin={{ top: 5, right: 16, left: -8, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} minTickGap={24} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
              <Tooltip
                contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8 }}
                formatter={(v: number) => [`${v}%`, 'Fatiga prom.']}
              />
              <Line type="monotone" dataKey="avg" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 2 }} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="p-4 border-b border-border">
          <h2 className="text-sm font-semibold text-foreground">Ranking de riesgo por conductor</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="text-left p-4 font-medium text-muted-foreground">Conductor</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Fatiga prom. 7d</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Tendencia</th>
                <th className="text-left p-4 font-medium text-muted-foreground">% tiempo somnolencia+</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Emergencias</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Riesgo</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Recomendación</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Cargando...</td></tr>
              ) : analytics.length === 0 ? (
                <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">
                  No hay datos suficientes. Ejecuta la vista `driver_daily_metrics` en Supabase.
                </td></tr>
              ) : analytics.map((a) => (
                <tr key={a.driverId} className="border-b border-border hover:bg-muted/30 transition-colors">
                  <td className="p-4 font-medium text-foreground">{a.name}</td>
                  <td className="p-4">
                    <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                      (a.avg7d ?? 0) >= 55 ? 'bg-metric-danger/10 text-metric-danger' :
                      (a.avg7d ?? 0) >= 40 ? 'bg-metric-warning/10 text-metric-warning' :
                      'bg-metric-success/10 text-metric-success'
                    }`}>{a.avg7d !== null ? `${a.avg7d}%` : '—'}</span>
                  </td>
                  <td className="p-4">
                    <TrendChip trend={a.trend} />
                  </td>
                  <td className="p-4 font-mono">{a.pctRisk}%</td>
                  <td className="p-4 font-mono">{a.emergencies}</td>
                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-16 rounded-full bg-muted overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${a.riskScore}%`, background: a.riskScore >= 60 ? 'hsl(var(--metric-danger))' : a.riskScore >= 35 ? 'hsl(var(--metric-warning))' : 'hsl(var(--metric-success))' }} />
                      </div>
                      <span className="font-mono text-xs">{a.riskScore}</span>
                    </div>
                  </td>
                  <td className="p-4">
                    <span className={`px-2 py-1 rounded-full text-xs font-medium ${toneClass[a.rec.tone]}`}>{a.rec.label}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Cálculo sobre <code>metrics_summary</code> agregado por día (vista <code>driver_daily_metrics</code>). Los promedios se ponderan por minutos; el riesgo combina fatiga 7d, % de tiempo en somnolencia+ y emergencias.
      </p>
    </div>
  );
};

function TrendChip({ trend }: { trend: number }) {
  if (trend >= 5) {
    return <span className="inline-flex items-center gap-1 text-metric-danger text-xs"><TrendingUp className="h-4 w-4" /> +{trend}%</span>;
  }
  if (trend <= -5) {
    return <span className="inline-flex items-center gap-1 text-metric-success text-xs"><TrendingDown className="h-4 w-4" /> {trend}%</span>;
  }
  return <span className="inline-flex items-center gap-1 text-muted-foreground text-xs"><Minus className="h-4 w-4" /> estable</span>;
}

function SummaryCard({ icon: Icon, label, value }: { icon: typeof Activity; label: string; value: string }) {
  return (
    <div className="bg-card rounded-xl border border-border p-4 flex items-center gap-3">
      <div className="rounded-lg bg-muted p-2">
        <Icon className="h-5 w-5 text-primary" />
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-xl font-bold text-foreground">{value}</p>
      </div>
    </div>
  );
}

export default Analitica;
