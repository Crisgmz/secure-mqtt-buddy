import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Eye, AlertTriangle, Clock, Gauge, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { TableSkeleton } from './Skeletons';
import { levelLabel, paramLabel, formatDateTime, shortSession, makeFleetLookup, makeDriverLookup } from '@/lib/labels';
import { useRegisteredVehicles } from '@/hooks/useRegisteredVehicles';

type FleetDeviceRow = {
  device_code: string | null;
  vehicle_id: string | null;
  name: string | null;
  fleet_number: string | null;
};

// Matches Raspberry sessions table
interface ActiveSession {
  session_id: string;
  vehicle_id: string;
  driver_id: string;
  start_time: string;
  max_fatigue: number;
  alert_count: number;
  updated_at: string;
}

// Latest telemetry payload shape from Raspberry
interface TelemetryPayload {
  score?: {
    fatigue_score?: number;
    level?: number;
    label?: string;
    reasons?: string[];
  };
  alerts?: {
    active?: boolean;
    level?: number;
    reasons?: string[];
  };
  emergency?: {
    emergencyflag?: boolean;
    emergencytype?: string | null;
  };
  drowsiness?: {
    committed_level?: number;
    corroborated?: boolean;
    face_quality_ok?: boolean;
  };
  sys?: {
    fps?: number;
    status?: string;
    calibrated?: boolean;
  };
}

type TelemetryByVehicle = Record<string, { payload: TelemetryPayload; ts: string }>;

const getFatigueColor = (score: number) => {
  if (score < 20) return 'bg-green-500/10 text-green-700 border-green-200';
  if (score < 40) return 'bg-yellow-500/10 text-yellow-700 border-yellow-200';
  if (score < 60) return 'bg-orange-500/10 text-orange-700 border-orange-200';
  return 'bg-red-500/10 text-red-700 border-red-200';
};

const getElapsedTime = (startTime: string) => {
  const start = new Date(startTime);
  const now = new Date();
  const diff = Math.floor((now.getTime() - start.getTime()) / 1000);
  const hours = Math.floor(diff / 3600);
  const minutes = Math.floor((diff % 3600) / 60);
  return `${hours}h ${minutes}m`;
};

const getTimeSince = (timestamp?: string) => {
  if (!timestamp) return '—';
  const time = new Date(timestamp);
  const now = new Date();
  const diff = Math.floor((now.getTime() - time.getTime()) / 1000);
  const hours = Math.floor(diff / 3600);
  const minutes = Math.floor((diff % 3600) / 60);
  const seconds = diff % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
};

export const ActiveDrivers = () => {
  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [telemetryByVehicle, setTelemetryByVehicle] = useState<TelemetryByVehicle>({});
  const [loading, setLoading] = useState(true);
  const [selectedSession, setSelectedSession] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'vehicle' | 'fatigue' | 'time'>('fatigue');
  const [fleetDevices, setFleetDevices] = useState<FleetDeviceRow[]>([]);
  const [driverRows, setDriverRows] = useState<{ driver_code: string; name: string | null }[]>([]);

  useEffect(() => {
    supabase
      .from('devices')
      .select('device_code, vehicle_id, name, fleet_number')
      .then(({ data }) => { if (data) setFleetDevices(data as FleetDeviceRow[]); });
    supabase
      .from('drivers')
      .select('driver_code, name')
      .then(({ data }) => { if (data) setDriverRows(data as { driver_code: string; name: string | null }[]); });
  }, []);

  const fleetLabel = useMemo(() => makeFleetLookup(fleetDevices), [fleetDevices]);
  const driverLabel = useMemo(() => makeDriverLookup(driverRows), [driverRows]);
  const { isRegistered } = useRegisteredVehicles();

  const fetchLatestTelemetry = async (vehicleIds: string[]) => {
    if (!vehicleIds.length) return;
    try {
      const { data, error } = await supabase
        .from('telemetry_raw')
        .select('vehicle_id, payload, ts')
        .in('vehicle_id', vehicleIds)
        .order('ts', { ascending: false })
        .limit(200);

      if (!error && data) {
        const telemetry: TelemetryByVehicle = {};
        (data as Array<{ vehicle_id: string; payload: TelemetryPayload; ts: string }>).forEach((row) => {
          if (!telemetry[row.vehicle_id]) {
            telemetry[row.vehicle_id] = {
              payload: row.payload as TelemetryPayload,
              ts: row.ts,
            };
          }
        });
        setTelemetryByVehicle(telemetry);
      }
    } catch (error) {
      console.error('Error fetching latest telemetry:', error);
    }
  };

  const fetchActiveSessions = async () => {
    setLoading(true);
    try {
      // Sessions without end_time are considered active
      const { data, error } = await supabase
        .from('sessions')
        .select('session_id, vehicle_id, driver_id, start_time, max_fatigue, alert_count, updated_at')
        .is('end_time', null)
        .order('start_time', { ascending: false });

      if (!error && data) {
        setSessions(data as ActiveSession[]);
        const vehicleIds = (data as ActiveSession[]).map(s => s.vehicle_id).filter(Boolean);
        await fetchLatestTelemetry(vehicleIds);
      }
    } catch (error) {
      console.error('Error fetching active sessions:', error);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchActiveSessions();
    const interval = setInterval(fetchActiveSessions, 30000);
    return () => clearInterval(interval);
  }, []);

  // UNA fila por vehículo = su estado actual. Se dedupe porque el equipo crea un
  // session_id nuevo en cada arranque y las sesiones viejas quedan colgadas
  // (end_time nulo); todas comparten el mismo vehículo. Solo "en vivo" (< 2 min).
  const RECENT_MS = 2 * 60 * 1000;
  const liveByVehicle = new Map<string, ActiveSession>();
  for (const s of sessions) {
    if (!isRegistered(s.vehicle_id)) continue; // no mostrar hasta que el equipo esté agregado
    const t = telemetryByVehicle[s.vehicle_id];
    if (!t || Date.now() - new Date(t.ts).getTime() >= RECENT_MS) continue;
    const existing = liveByVehicle.get(s.vehicle_id);
    if (!existing || new Date(s.start_time).getTime() > new Date(existing.start_time).getTime()) {
      liveByVehicle.set(s.vehicle_id, s);
    }
  }
  const filtered = Array.from(liveByVehicle.values())
    .filter(s =>
      !searchTerm ||
      s.vehicle_id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      s.driver_id.toLowerCase().includes(searchTerm.toLowerCase())
    )
    .sort((a, b) => {
      if (sortBy === 'fatigue') return b.max_fatigue - a.max_fatigue;
      if (sortBy === 'vehicle') return a.vehicle_id.localeCompare(b.vehicle_id);
      return new Date(b.start_time).getTime() - new Date(a.start_time).getTime();
    });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
          <Gauge className="h-5 w-5 text-primary" />
          Conductores Activos
        </h2>
        <Button onClick={fetchActiveSessions} variant="outline" size="sm" disabled={loading}>
          Actualizar
        </Button>
      </div>

      <div className="flex gap-3 flex-col sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar por vehículo o conductor..."
            className="pl-10"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'vehicle' | 'fatigue' | 'time')}
          className="px-3 py-2 rounded-md border border-border bg-card text-foreground text-sm"
        >
          <option value="fatigue">Ordenar por Fatiga</option>
          <option value="vehicle">Ordenar por Vehículo</option>
          <option value="time">Ordenar por Tiempo</option>
        </select>
      </div>

      <div className="bg-card rounded-lg border border-border overflow-hidden">
        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-4"><TableSkeleton /></div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th className="text-left p-4 font-medium text-muted-foreground">Vehículo</th>
                  <th className="text-left p-4 font-medium text-muted-foreground">Conductor</th>
                  <th className="text-left p-4 font-medium text-muted-foreground">Tiempo</th>
                  <th className="text-left p-4 font-medium text-muted-foreground">Última lectura</th>
                  <th className="text-left p-4 font-medium text-muted-foreground">Fatiga</th>
                  <th className="text-center p-4 font-medium text-muted-foreground">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-muted-foreground">
                      No hay conductores activos.
                      <div className="mt-2 text-xs">
                        Aquí se muestran las sesiones de conducción que siguen en curso.
                      </div>
                    </td>
                  </tr>
                ) : (
                  filtered.map((session) => {
                    const telemetry = telemetryByVehicle[session.vehicle_id];
                    const liveScore = telemetry?.payload?.score?.fatigue_score ?? session.max_fatigue;
                    // Nivel a mostrar = committed_level (corroborado), no el nivel crudo.
                    const liveLevel =
                      telemetry?.payload?.drowsiness?.committed_level ??
                      telemetry?.payload?.score?.level ?? 0;
                    const liveLabel = levelLabel(liveLevel, telemetry?.payload?.score?.label);
                    const calibrating = telemetry?.payload?.sys?.calibrated === false;
                    const alertActive = telemetry?.payload?.alerts?.active ?? false;
                    const { fleet: fleetName, detail: fleetDetail } = fleetLabel(session.vehicle_id);
                    const driverName = driverLabel(session.driver_id).name;

                    return (
                      <tr key={session.session_id} className="border-b border-border hover:bg-muted/50 transition-colors">
                        <td className="p-4">
                          <p className="font-medium text-foreground text-sm">{fleetName}</p>
                          {fleetDetail && (
                            <p className="text-[11px] text-muted-foreground font-mono">{fleetDetail}</p>
                          )}
                        </td>
                        <td className="p-4 text-foreground">{driverName}</td>
                        <td className="p-4">
                          <div className="flex items-center gap-2 text-foreground">
                            <Clock className="h-4 w-4 text-muted-foreground" />
                            {getElapsedTime(session.start_time)}
                          </div>
                        </td>
                        <td className="p-4">
                          <div className="flex flex-col gap-1">
                            <span className="text-foreground text-sm">{getTimeSince(telemetry?.ts)}</span>
                            <Badge className="w-fit" variant={alertActive ? 'destructive' : 'secondary'}>
                              {alertActive ? 'Alerta' : 'Normal'}
                            </Badge>
                          </div>
                        </td>
                        <td className="p-4">
                          {calibrating ? (
                            <Badge variant="secondary" className="gap-1">Calibrando…</Badge>
                          ) : (
                            <Badge className={`${getFatigueColor(liveScore)} border`} variant="outline">
                              {liveLabel} ({liveScore}%)
                            </Badge>
                          )}
                        </td>
                        <td className="p-4">
                          <Dialog open={selectedSession === session.session_id} onOpenChange={(open) => {
                            setSelectedSession(open ? session.session_id : null);
                          }}>
                            <DialogTrigger asChild>
                              <Button variant="ghost" size="sm" className="gap-2">
                                <Eye className="h-4 w-4" /> Detalles
                              </Button>
                            </DialogTrigger>
                            <DialogContent className="max-w-2xl">
                              <DialogHeader>
                                <DialogTitle>Detalles - {fleetName}</DialogTitle>
                              </DialogHeader>

                              {telemetry && (
                                <div className="bg-muted/50 rounded-lg p-4">
                                  <p className="text-xs text-muted-foreground mb-2">Estado actual (última lectura)</p>
                                  <div className="flex flex-wrap gap-4 text-sm">
                                    <span><strong>Fatiga:</strong> {telemetry.payload.score?.fatigue_score ?? '—'}%</span>
                                    <span><strong>Nivel:</strong> {levelLabel(telemetry.payload.drowsiness?.committed_level ?? telemetry.payload.score?.level, telemetry.payload.score?.label)}</span>
                                    <span><strong>Corroborado:</strong> {telemetry.payload.drowsiness?.corroborated ? 'Sí' : 'No'}</span>
                                    <span><strong>Alerta:</strong> {telemetry.payload.alerts?.active ? 'Sí' : 'No'}</span>
                                    <span><strong>FPS:</strong> {telemetry.payload.sys?.fps?.toFixed(1) ?? '—'}</span>
                                    <span><strong>Calibrado:</strong> {telemetry.payload.sys?.calibrated === false ? 'Calibrando…' : 'Sí'}</span>
                                  </div>
                                  {telemetry.payload.score?.reasons && telemetry.payload.score.reasons.length > 0 && (
                                    <div className="mt-2 text-xs text-muted-foreground">
                                      <strong>Indicadores detectados:</strong>{' '}
                                      {telemetry.payload.score.reasons.map(paramLabel).join(', ')}
                                    </div>
                                  )}
                                </div>
                              )}

                              <div className="grid grid-cols-2 gap-4 mt-4">
                                <div className="bg-muted/50 rounded-lg p-4">
                                  <p className="text-xs text-muted-foreground mb-1">Fatiga Máxima (sesión)</p>
                                  <p className="text-2xl font-bold text-foreground">{session.max_fatigue}%</p>
                                </div>
                                <div className="bg-muted/50 rounded-lg p-4">
                                  <p className="text-xs text-muted-foreground mb-1">Total Alertas</p>
                                  <p className="text-2xl font-bold text-metric-warning">{session.alert_count}</p>
                                </div>
                                <div className="bg-muted/50 rounded-lg p-4">
                                  <p className="text-xs text-muted-foreground mb-1">Inicio de Sesión</p>
                                  <p className="text-sm">{formatDateTime(session.start_time)}</p>
                                </div>
                                <div className="bg-muted/50 rounded-lg p-4">
                                  <p className="text-xs text-muted-foreground mb-1">Sesión</p>
                                  <p className="text-xs font-mono">{shortSession(session.session_id)}</p>
                                </div>
                              </div>
                            </DialogContent>
                          </Dialog>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
