import { useEffect, useMemo, useState } from 'react';
import type { MQTTConfig } from './MQTTConfigPanel';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Settings, AlertCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { ActiveDrivers } from './ActiveDrivers';
import { RecentEvents } from './RecentEvents';
import { AppLogs } from './AppLogs';
import { ReportSection } from './ReportSection';
import { MQTTStatus } from './MQTTStatus';
import { DrowsinessTrendChart, MetricsComparisonChart } from './Charts';

type DashboardStats = {
  activeDrivers: number;
  alertsToday: number;
  lastTelemetryTs: string | null;
  mqttConnected: boolean;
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
    mqttConnected: false,
  });
  const [mqttConfig, setMqttConfig] = useState<MQTTConfig | null>(null);

  const fetchStats = async () => {
    try {
      const todayIso = new Date();
      todayIso.setHours(0, 0, 0, 0);

      const [{ count: activeDrivers }, { count: alertsToday }, latestTelemetry] = await Promise.all([
        supabase
          .from('sessions')
          .select('session_id', { count: 'exact', head: true })
          .is('end_time', null),
        supabase
          .from('emergency_alerts')
          .select('id', { count: 'exact', head: true })
          .gte('ts', todayIso.toISOString()),
        supabase
          .from('telemetry_raw')
          .select('ts, payload')
          .order('ts', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      const lastTelemetryTs = latestTelemetry?.data?.ts ?? null;
      const mqttConnected = !!lastTelemetryTs && (Date.now() - new Date(lastTelemetryTs).getTime()) < 20000;

      setStats({
        activeDrivers: activeDrivers || 0,
        alertsToday: alertsToday || 0,
        lastTelemetryTs,
        mqttConnected,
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

  useEffect(() => {
    try {
      const saved = localStorage.getItem('mqtt_config');
      if (saved) setMqttConfig(JSON.parse(saved));
    } catch (error) {
      console.error('Error reading mqtt_config:', error);
    }
  }, []);

  const operationLabel = useMemo(() => formatTimeSince(stats.lastTelemetryTs), [stats.lastTelemetryTs]);

  return (
    <div className="min-h-screen bg-background">
      <div className="p-6 space-y-6">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">Dashboard de Monitoreo</h1>
          <p className="text-muted-foreground">Monitoreo en tiempo real de conductores y eventos del sistema</p>
        </div>

        {!stats.mqttConnected && (
          <div className="bg-yellow-500/10 border border-yellow-200/50 rounded-lg p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 text-yellow-600" />
              <div>
                <p className="font-semibold text-yellow-900">No hay telemetría fresca en este momento</p>
                <p className="text-sm text-yellow-800">Revisa Raspberry, broker MQTT o bridge si esperabas datos en vivo</p>
              </div>
            </div>
            <Link to="/settings">
              <Button variant="outline" size="sm" className="gap-2">
                <Settings className="h-4 w-4" />
                Configurar MQTT
              </Button>
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <div className="lg:col-span-1">
            <MQTTStatus
              isConnected={stats.mqttConnected}
              broker={mqttConfig?.host || 'EMQX Cloud (US-EAST-1)'}
              lastMessage={stats.lastTelemetryTs ?? undefined}
              onConfigChange={setMqttConfig}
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
                  isConnected={stats.mqttConnected}
                  broker={mqttConfig?.host || 'EMQX Cloud (US-EAST-1)'}
                  lastMessage={stats.lastTelemetryTs ?? undefined}
                  onConfigChange={setMqttConfig}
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
