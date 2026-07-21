import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { LayoutDashboard, RefreshCw, CheckCircle2, AlertCircle, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { levelLabel, formatDateTime, formatMinutes, shortSession } from '@/lib/labels';

type MetricsSummary = Tables<'metrics_summary'>;

const getLevelStyle = (level: number | null) => {
  if (level === null) return '';
  if (level >= 3) return 'text-metric-danger font-bold';
  if (level >= 2) return 'text-metric-warning font-bold';
  if (level >= 1) return 'text-metric-warning';
  return 'text-metric-success';
};

// Las variables no se evalúan por separado: el cumplimiento se mide sobre el
// conjunto de variables disponibles en cada registro (varias al mismo tiempo).
interface VariableCheck {
  label: string;
  value: (m: MetricsSummary) => number | null;
  ok: (v: number) => boolean;
}

const VARIABLE_CHECKS: VariableCheck[] = [
  { label: 'PERCLOS < 15%', value: m => m.perclos, ok: v => v < 0.15 },
  { label: 'EAR ≥ 0.20', value: m => m.avg_ear, ok: v => v >= 0.2 },
  { label: 'MAR ≤ 0.60 (sin bostezo)', value: m => m.avg_mar, ok: v => v <= 0.6 },
  { label: 'Parpadeo 5–25/min', value: m => m.blink_freq, ok: v => v >= 5 && v <= 25 },
  { label: 'Pitch dentro de ±20°', value: m => m.avg_pitch, ok: v => Math.abs(v) <= 20 },
];

interface Compliance {
  met: number;
  total: number;
  pct: number | null;
  failed: string[];
}

const evaluateCompliance = (m: MetricsSummary): Compliance => {
  let met = 0;
  let total = 0;
  const failed: string[] = [];
  for (const check of VARIABLE_CHECKS) {
    const value = check.value(m);
    if (value === null || value === undefined) continue;
    total += 1;
    if (check.ok(value)) met += 1;
    else failed.push(check.label);
  }
  return { met, total, pct: total > 0 ? Math.round((met / total) * 100) : null, failed };
};

const ComplianceBadge = ({ c }: { c: Compliance }) => {
  if (c.pct === null) {
    return <span className="text-muted-foreground text-xs">Sin datos</span>;
  }
  const style =
    c.pct >= 80
      ? { cls: 'bg-metric-success/10 text-metric-success', Icon: CheckCircle2, text: 'Cumple' }
      : c.pct >= 50
        ? { cls: 'bg-metric-warning/10 text-metric-warning', Icon: AlertCircle, text: 'Parcial' }
        : { cls: 'bg-metric-danger/10 text-metric-danger', Icon: XCircle, text: 'No cumple' };
  const { cls, Icon, text } = style;
  return (
    <span
      title={c.failed.length > 0 ? `Fuera de rango: ${c.failed.join(', ')}` : 'Todas las variables en rango'}
      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full text-xs font-medium ${cls}`}
    >
      <Icon className="h-3.5 w-3.5" />
      {text} · {c.met}/{c.total} ({c.pct}%)
    </span>
  );
};

const Metrics = () => {
  const [metrics, setMetrics] = useState<MetricsSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchMetrics = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('metrics_summary')
      .select('*')
      .order('ts', { ascending: false })
      .limit(50);

    if (!error && data) setMetrics(data as MetricsSummary[]);
    setLoading(false);
  };

  useEffect(() => { fetchMetrics(); }, []);

  const summary = useMemo(() => {
    const evaluated = metrics
      .map(m => evaluateCompliance(m))
      .filter(c => c.pct !== null);
    if (evaluated.length === 0) return null;
    const avgPct = Math.round(evaluated.reduce((acc, c) => acc + (c.pct ?? 0), 0) / evaluated.length);
    const fullCompliance = evaluated.filter(c => c.pct !== null && c.pct >= 80).length;
    return { avgPct, fullCompliance, count: evaluated.length };
  }, [metrics]);

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <LayoutDashboard className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold text-foreground">Resumen de Métricas</h1>
        </div>
        <Button onClick={fetchMetrics} variant="outline" size="sm" className="gap-2">
          <RefreshCw className="h-4 w-4" /> Actualizar
        </Button>
      </div>

      <p className="text-sm text-muted-foreground mb-4">
        El cumplimiento se evalúa sobre el conjunto de variables de cada registro
        (PERCLOS, EAR, MAR, parpadeo y pitch al mismo tiempo), no variable por variable.
      </p>

      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <div className="bg-card rounded-xl border border-border p-4">
            <p className="text-xs text-muted-foreground mb-1">Cumplimiento general promedio</p>
            <p className={`text-2xl font-bold ${
              summary.avgPct >= 80 ? 'text-metric-success' :
              summary.avgPct >= 50 ? 'text-metric-warning' : 'text-metric-danger'
            }`}>{summary.avgPct}%</p>
          </div>
          <div className="bg-card rounded-xl border border-border p-4">
            <p className="text-xs text-muted-foreground mb-1">Registros que cumplen (≥80%)</p>
            <p className="text-2xl font-bold text-foreground">
              {summary.fullCompliance}<span className="text-base text-muted-foreground"> / {summary.count}</span>
            </p>
          </div>
          <div className="bg-card rounded-xl border border-border p-4">
            <p className="text-xs text-muted-foreground mb-1">Variables evaluadas en conjunto</p>
            <p className="text-sm font-medium text-foreground mt-1">
              PERCLOS · EAR · MAR · Parpadeo · Pitch
            </p>
          </div>
        </div>
      )}

      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="text-left p-4 font-medium text-muted-foreground">Fecha</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Sesión</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Cumplimiento General</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Variables Fuera de Rango</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Fatiga</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Nivel</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Tiempo Tarea</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Cargando...</td></tr>
              ) : metrics.length === 0 ? (
                <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">
                  No hay métricas registradas aún.
                </td></tr>
              ) : metrics.map(m => {
                const compliance = evaluateCompliance(m);
                return (
                  <tr key={m.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                    <td className="p-4 whitespace-nowrap">{formatDateTime(m.ts)}</td>
                    <td className="p-4 font-mono text-xs">{shortSession(m.session_id)}</td>
                    <td className="p-4"><ComplianceBadge c={compliance} /></td>
                    <td className="p-4 text-xs text-muted-foreground max-w-[260px]">
                      {compliance.failed.length > 0 ? compliance.failed.join(', ') : '—'}
                    </td>
                    <td className="p-4 font-mono">{m.fatigue_score ?? '-'}%</td>
                    <td className={`p-4 ${getLevelStyle(m.fatigue_level)}`}>
                      {levelLabel(m.fatigue_level, m.fatigue_label)}
                    </td>
                    <td className="p-4">{formatMinutes(m.time_on_task)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default Metrics;
