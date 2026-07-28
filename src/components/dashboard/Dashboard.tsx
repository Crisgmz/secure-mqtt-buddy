import { useEffect, useMemo, useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { supabase } from '@/integrations/supabase/client';
import { ActiveDrivers } from './ActiveDrivers';
import { RecentEvents } from './RecentEvents';
import { AppLogs } from './AppLogs';
import { ReportSection } from './ReportSection';
import { MQTTStatus } from './MQTTStatus';
import { DrowsinessTrendChart, MetricsComparisonChart } from './Charts';
import { useMqttConnection } from '@/contexts/MqttContext';

type DashboardStats = {
  activeDrivers: number;
  alertsToday: number;
  lastTelemetryTs: string | null;
};

const formatTimeSince = (timestamp?: string | null) => {
  if (!timestamp) return 'Sin datos';
  const diff = Math.max(0, Math.floor((Date.now() - new Date(timestamp).getTime()) / 1000));
  if (diff < 60) return `${diff}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  return `${Math.floor(diff / 3600)}h ${Math.floor((diff % 3600) / 60)}m`;
};

const Dashboard = () => {
  const [activeTab, setActiveTab] = useState('conductores');
  const [stats, setStats] = useState<DashboardStats>({
    activeDrivers: 0,
    alertsToday: 0,
    lastTelemetryTs: null,
  });
  // Conexion MQTT global: persiste al navegar entre paginas (no se reinicia el contador).
  const {
    connected: mqttConnected,
    connectedSince,
    config: mqttConfig,
  } = useMqttConnection();

  const fetchStats = async () => {
    try {
      const todayIso = new Date();
      todayIso.setHours(0, 0, 0, 0);

      // "En línea" = conductores que transmitieron en los últimos 2 min (no sesiones
      // con end_time nulo, que quedan colgadas si el equipo se apaga sin red).
      const since = new Date(Date.now() - 2 * 60 * 1000).toISOString();

      const [onlineRes, { count: alertsToday }, latestTelemetry] = await Promise.all([
        supabase
          .from('telemetry_raw')
          .select('driver_id')
          .gte('ts', since)
          .order('ts', { ascending: false })
          .limit(500),
        supabase
          .from('emergency_alerts')
          .select('id', { count: 'exact', head: true })
          .gte('ts', todayIso.toISOString()),
        supabase
          .from('telemetry_raw')
          .select('ts, created_at')
          .order('ts', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      const onlineDrivers = new Set(
        ((onlineRes.data ?? []) as { driver_id: string | null }[])
          .map((r) => r.driver_id)
          .filter((x): x is string => !!x && x !== 'driver_unknown'),
      ).size;

      // Ordenamos por `ts` (indexado, rápido). Se prefiere `ts` como hora del dato
      // y `created_at` como respaldo por si faltara.
      const latest = latestTelemetry?.data ?? null;
      const lastTelemetryTs = latest?.ts ?? latest?.created_at ?? null;

      setStats({
        activeDrivers: onlineDrivers,
        alertsToday: alertsToday || 0,
        lastTelemetryTs,
      });
    } catch (error) {
      console.error('Error fetching dashboard stats:', error);
    }
  };

  useEffect(() => {
    fetchStats();
    const interval = setInterval(fetchStats, 15000);
    return () => clearInterval(interval);
  }, []);

  const operationLabel = useMemo(() => formatTimeSince(stats.lastTelemetryTs), [stats.lastTelemetryTs]);

  return (
    <div className="min-h-screen bg-background">
      <div className="p-6 space-y-6">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">Dashboard de Monitoreo</h1>
          <p className="text-muted-foreground">Monitoreo en tiempo real de conductores y eventos del sistema</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <div className="lg:col-span-1">
            <MQTTStatus
              isConnected={mqttConnected}
              connectedSince={connectedSince}
              broker={mqttConfig.host || 'EMQX Cloud (US-EAST-1)'}
              lastMessage={stats.lastTelemetryTs ?? undefined}
            />
          </div>
          <div className="lg:col-span-3 bg-gradient-to-r from-primary/10 to-primary/5 border border-primary/20 rounded-lg p-6">
            <div className="grid grid-cols-3 gap-4">
              <div>
                <p className="text-xs text-muted-foreground mb-1">Conductores en línea</p>
                <p className="text-2xl font-bold text-foreground">{stats.activeDrivers}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">Alertas del día</p>
                <p className="text-2xl font-bold text-metric-warning">{stats.alertsToday}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">Última telemetría</p>
                <p className="text-2xl font-bold text-metric-success">{operationLabel}</p>
              </div>
            </div>
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="conductores">Conductores</TabsTrigger>
            <TabsTrigger value="eventos">Eventos</TabsTrigger>
            <TabsTrigger value="reportes">Reportes</TabsTrigger>
            <TabsTrigger value="logs">Logs</TabsTrigger>
          </TabsList>

          <TabsContent value="conductores" className="mt-6 space-y-6">
            <ActiveDrivers />
          </TabsContent>

          <TabsContent value="eventos" className="mt-6 space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <RecentEvents />
              </div>
              <div className="space-y-6">
                <MQTTStatus
                  isConnected={mqttConnected}
                  connectedSince={connectedSince}
                  broker={mqttConfig?.host || 'EMQX Cloud (US-EAST-1)'}
                  lastMessage={stats.lastTelemetryTs ?? undefined}
                />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="reportes" className="mt-6 space-y-6">
            <ReportSection />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <DrowsinessTrendChart />
              <MetricsComparisonChart />
            </div>
          </TabsContent>

          <TabsContent value="logs" className="mt-6 space-y-6">
            <AppLogs />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

export default Dashboard;
