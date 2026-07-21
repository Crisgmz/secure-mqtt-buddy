import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, AreaChart, Area } from 'recharts';
import { Card } from '@/components/ui/card';
import { ChartSkeleton } from './Skeletons';

interface TrendPoint {
  time: string;
  score: number;
}

const tooltipStyle = {
  contentStyle: {
    backgroundColor: 'hsl(var(--card))',
    border: '1px solid hsl(var(--border))',
    borderRadius: '8px',
  },
  labelStyle: { color: 'hsl(var(--foreground))' },
};

// Promedio de fatiga por hora en las últimas 24 h (datos reales de metrics_summary)
export const DrowsinessTrendChart = ({ sessionId }: { sessionId?: string }) => {
  const [data, setData] = useState<TrendPoint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchTrendData = async () => {
      setLoading(true);
      const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      let query = supabase
        .from('metrics_summary')
        .select('ts, fatigue_score')
        .gte('ts', since)
        .order('ts', { ascending: true })
        .limit(2000);
      if (sessionId) query = query.eq('session_id', sessionId);
      const { data: rows, error } = await query;

      if (!error && rows) {
        const byHour: Record<string, number[]> = {};
        rows.forEach((r: { ts: string; fatigue_score: number | null }) => {
          if (r.fatigue_score === null) return;
          const hour = `${new Date(r.ts).getHours()}:00`;
          (byHour[hour] ??= []).push(r.fatigue_score);
        });
        setData(
          Object.entries(byHour).map(([time, scores]) => ({
            time,
            score: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
          }))
        );
      }
      setLoading(false);
    };

    fetchTrendData();
  }, [sessionId]);

  if (loading) return <ChartSkeleton />;

  return (
    <Card className="p-6 border border-border">
      <div className="space-y-4">
        <div>
          <h3 className="font-semibold text-foreground">Tendencia de Somnolencia</h3>
          <p className="text-sm text-muted-foreground">Fatiga promedio por hora · últimas 24 horas</p>
        </div>
        {data.length === 0 ? (
          <div className="h-[300px] flex items-center justify-center text-sm text-muted-foreground">
            Sin registros en las últimas 24 horas
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart data={data}>
              <defs>
                <linearGradient id="colorScore" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#6366f1" stopOpacity={0.8} />
                  <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="time" stroke="hsl(var(--muted-foreground))" />
              <YAxis domain={[0, 100]} stroke="hsl(var(--muted-foreground))" />
              <Tooltip {...tooltipStyle} />
              <Area
                type="monotone"
                dataKey="score"
                stroke="#6366f1"
                fillOpacity={1}
                fill="url(#colorScore)"
                name="Fatiga (%)"
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  );
};

interface ComparisonPoint {
  day: string;
  fatiga: number;
  perclos: number;
  parpadeos: number;
}

// Promedios diarios reales de los últimos 7 días (metrics_summary)
export const MetricsComparisonChart = () => {
  const [data, setData] = useState<ComparisonPoint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchComparison = async () => {
      setLoading(true);
      const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
      const { data: rows, error } = await supabase
        .from('metrics_summary')
        .select('ts, fatigue_score, perclos, blink_freq')
        .gte('ts', since)
        .order('ts', { ascending: true })
        .limit(2000);

      if (!error && rows) {
        const byDay: Record<string, { fatiga: number[]; perclos: number[]; parpadeos: number[] }> = {};
        rows.forEach((r: { ts: string; fatigue_score: number | null; perclos: number | null; blink_freq: number | null }) => {
          const day = new Date(r.ts).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
          const bucket = (byDay[day] ??= { fatiga: [], perclos: [], parpadeos: [] });
          if (r.fatigue_score !== null) bucket.fatiga.push(r.fatigue_score);
          if (r.perclos !== null) bucket.perclos.push(r.perclos * 100);
          if (r.blink_freq !== null) bucket.parpadeos.push(r.blink_freq);
        });
        const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : 0);
        setData(Object.entries(byDay).map(([day, b]) => ({
          day,
          fatiga: avg(b.fatiga),
          perclos: avg(b.perclos),
          parpadeos: avg(b.parpadeos),
        })));
      }
      setLoading(false);
    };

    fetchComparison();
  }, []);

  if (loading) return <ChartSkeleton />;

  return (
    <Card className="p-6 border border-border">
      <div className="space-y-4">
        <div>
          <h3 className="font-semibold text-foreground">Comparativa de Métricas</h3>
          <p className="text-sm text-muted-foreground">Promedios diarios · últimos 7 días</p>
        </div>
        {data.length === 0 ? (
          <div className="h-[300px] flex items-center justify-center text-sm text-muted-foreground">
            Sin registros en los últimos 7 días
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis dataKey="day" stroke="hsl(var(--muted-foreground))" />
              <YAxis stroke="hsl(var(--muted-foreground))" />
              <Tooltip {...tooltipStyle} />
              <Legend />
              <Line
                type="monotone"
                dataKey="fatiga"
                stroke="#06b6d4"
                name="Fatiga (%)"
                strokeWidth={2}
              />
              <Line
                type="monotone"
                dataKey="perclos"
                stroke="#f59e0b"
                name="PERCLOS (% del tiempo)"
                strokeWidth={2}
              />
              <Line
                type="monotone"
                dataKey="parpadeos"
                stroke="#8b5cf6"
                name="Parpadeos/min"
                strokeWidth={2}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  );
};
