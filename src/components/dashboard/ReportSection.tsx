import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { BarChart3, RefreshCw, Download, Users, AlertTriangle, TrendingUp, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { KPICard, KPIGrid } from './KPICard';
import { CardSkeleton } from './Skeletons';
import { paramLabel, formatMinutes } from '@/lib/labels';

interface ReportSummary {
  total_sessions: number;
  avg_fatigue_score: number;
  total_emergency_alerts: number;
  total_events: number;
  most_common_event: string;
  avg_session_duration: number;
}

export const ReportSection = () => {
  const [report, setReport] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchReport = async () => {
    setLoading(true);
    try {
      // Fetch sessions summary (Raspberry schema: session_id PK, start_time, end_time)
      const { data: sessionsData } = await supabase
        .from('sessions')
        .select('session_id, start_time, end_time, max_fatigue');

      // Fetch metrics summary (Raspberry schema: fatigue_score column)
      const { data: metricsData } = await supabase
        .from('metrics_summary')
        .select('fatigue_score');

      // Fetch emergency alerts count
      const { count: alertsCount } = await supabase
        .from('emergency_alerts')
        .select('id', { count: 'exact' });

      // Fetch events
      const { data: eventsData, count: eventsCount } = await supabase
        .from('events')
        .select('event_type', { count: 'exact' });

      if (sessionsData) {
        // Calculate average fatigue score from metrics_summary
        const avgFatigue =
          metricsData && metricsData.length > 0
            ? metricsData.reduce((sum, m: any) => sum + (m.fatigue_score || 0), 0) /
              metricsData.length
            : 0;

        // Calculate average session duration from sessions with end_time
        const validSessions = (sessionsData as any[]).filter(
          (s: any) => s.end_time
        );
        const avgDuration =
          validSessions.length > 0
            ? validSessions.reduce((sum, session: any) => {
                const start = new Date(session.start_time).getTime();
                const end = new Date(session.end_time).getTime();
                return sum + (end - start) / 1000 / 60;
              }, 0) / validSessions.length
            : 0;

        // Find most common event type
        const eventCounts = (eventsData || []).reduce(
          (acc: Record<string, number>, event: any) => {
            acc[event.event_type] = (acc[event.event_type] || 0) + 1;
            return acc;
          },
          {}
        );
        const mostCommon = Object.entries(eventCounts).sort(
          ([, a], [, b]) => b - a
        )[0]?.[0] || '';

        setReport({
          total_sessions: sessionsData.length,
          avg_fatigue_score: avgFatigue,
          total_emergency_alerts: alertsCount || 0,
          total_events: eventsCount || 0,
          most_common_event: mostCommon,
          avg_session_duration: avgDuration,
        });
      }
    } catch (error) {
      console.error('Error fetching report:', error);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchReport();
  }, []);

  const downloadReport = () => {
    if (!report) return;

    const reportText = `
REPORTE DE MONITOREO DE CONDUCTORES
====================================
Generado: ${new Date().toLocaleString('es-ES')}

RESUMEN GENERAL
---------------
Total de Sesiones: ${report.total_sessions}
Fatiga Promedio: ${report.avg_fatigue_score.toFixed(1)}%
Total de Alertas de Emergencia: ${report.total_emergency_alerts}
Total de Eventos: ${report.total_events}
Indicador Más Frecuente: ${report.most_common_event ? paramLabel(report.most_common_event) : 'Sin eventos'}
Duración Promedio de Sesión: ${formatMinutes(report.avg_session_duration)}
    `;

    const blob = new Blob([reportText], { type: 'text/plain' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reporte-conductores-${new Date().toISOString().split('T')[0]}.txt`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-primary" />
          Reportes
        </h2>
        <div className="flex gap-2">
          <Button onClick={fetchReport} variant="outline" size="sm" disabled={loading}>
            <RefreshCw className="h-4 w-4" />
          </Button>
          <Button onClick={downloadReport} variant="outline" size="sm" disabled={!report} className="gap-2">
            <Download className="h-4 w-4" /> Descargar
          </Button>
        </div>
      </div>

      {loading ? (
        <CardSkeleton count={6} />
      ) : report ? (
        <>
          <KPIGrid>
            <KPICard
              title="Total de Sesiones"
              value={report.total_sessions}
              icon="📊"
              variant="info"
            />
            <KPICard
              title="Fatiga Promedio"
              value={`${report.avg_fatigue_score.toFixed(0)}%`}
              icon="😴"
              variant={
                report.avg_fatigue_score > 60
                  ? 'danger'
                  : report.avg_fatigue_score > 30
                  ? 'warning'
                  : 'success'
              }
            />
            <KPICard
              title="Alertas de Emergencia"
              value={report.total_emergency_alerts}
              icon="🚨"
              variant={report.total_emergency_alerts > 50 ? 'danger' : 'warning'}
            />
            <KPICard
              title="Total de Eventos"
              value={report.total_events}
              icon="📝"
              variant="default"
            />
            <KPICard
              title="Indicador Más Frecuente"
              value={report.most_common_event ? paramLabel(report.most_common_event) : 'Sin eventos'}
              subtitle="En el período analizado"
              icon="🔝"
              variant="info"
            />
            <KPICard
              title="Duración Prom. de Sesión"
              value={formatMinutes(report.avg_session_duration)}
              icon="⏱️"
              variant="default"
            />
          </KPIGrid>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
            <div className="bg-card border border-border rounded-lg p-6">
              <h3 className="font-semibold text-foreground mb-4 flex items-center gap-2">
                <Users className="h-5 w-5 text-primary" />
                Resumen Operativo
              </h3>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Sesiones totales:</span>
                  <span className="font-semibold text-foreground">{report.total_sessions}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tasa de emergencias:</span>
                  <span className="font-semibold text-metric-warning">
                    {((report.total_emergency_alerts / Math.max(report.total_sessions, 1)) * 100).toFixed(1)}%
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-card border border-border rounded-lg p-6">
              <h3 className="font-semibold text-foreground mb-4 flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-primary" />
                Métricas de Calidad
              </h3>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Fatiga promedio:</span>
                  <span className="font-semibold text-foreground">{report.avg_fatigue_score.toFixed(1)}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Tiempo promedio de sesión:</span>
                  <span className="font-semibold text-foreground">{formatMinutes(report.avg_session_duration)}</span>
                </div>
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="text-center py-12 text-muted-foreground">
          No hay datos disponibles
        </div>
      )}
    </div>
  );
};
