import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { FileText, RefreshCw, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatDateTime, shortSession, makeFleetLookup, makeDriverLookup } from '@/lib/labels';
import { useRegisteredVehicles } from '@/hooks/useRegisteredVehicles';

type SessionRecord = Tables<'sessions'>;
type DeviceRecord = Tables<'devices'>;

const Sessions = () => {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [drivers, setDrivers] = useState<{ driver_code: string; name: string | null }[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchSessions = async () => {
    setLoading(true);
    const [sessionsRes, devicesRes, driversRes] = await Promise.all([
      supabase
        .from('sessions')
        .select('*')
        .order('start_time', { ascending: false })
        .limit(50),
      supabase.from('devices').select('*'),
      supabase.from('drivers').select('driver_code, name'),
    ]);

    if (!sessionsRes.error && sessionsRes.data) setSessions(sessionsRes.data as SessionRecord[]);
    if (!devicesRes.error && devicesRes.data) setDevices(devicesRes.data as DeviceRecord[]);
    if (!driversRes.error && driversRes.data) setDrivers(driversRes.data as { driver_code: string; name: string | null }[]);
    setLoading(false);
  };

  useEffect(() => { fetchSessions(); }, []);

  const fleetLabel = useMemo(() => makeFleetLookup(devices), [devices]);
  const driverLabel = useMemo(() => makeDriverLookup(drivers), [drivers]);
  const { isRegistered } = useRegisteredVehicles();
  // No mostrar sesiones de equipos que aún no se han agregado (la data no se borra).
  const visibleSessions = useMemo(() => sessions.filter((s) => isRegistered(s.vehicle_id)), [sessions, isRegistered]);

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <FileText className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold text-foreground">Sesiones</h1>
        </div>
        <Button onClick={fetchSessions} variant="outline" size="sm" className="gap-2">
          <RefreshCw className="h-4 w-4" /> Actualizar
        </Button>
      </div>

      <p className="text-sm text-muted-foreground mb-4">
        Cada sesión registra el vehículo (unidad de flota) y el conductor que lo manejó en ese
        turno; la asignación conductor–vehículo no es fija.
      </p>

      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="text-left p-4 font-medium text-muted-foreground">Sesión</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Unidad de Flota</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Conductor</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Inicio</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Fin</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Max Fatiga</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Alertas</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Cargando...</td></tr>
              ) : visibleSessions.length === 0 ? (
                <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">
                  {sessions.length > 0
                    ? 'Agrega el dispositivo en «Dispositivos» para ver sus sesiones.'
                    : 'No hay sesiones registradas aún.'}
                </td></tr>
              ) : visibleSessions.map(s => {
                const { fleet, detail } = fleetLabel(s.vehicle_id);
                const driver = driverLabel(s.driver_id);
                return (
                  <tr
                    key={s.session_id}
                    onClick={() => navigate(`/sessions/${s.session_id}`)}
                    className="border-b border-border hover:bg-muted/30 transition-colors cursor-pointer"
                  >
                    <td className="p-4 font-mono text-xs">{shortSession(s.session_id)}</td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Truck className="h-3.5 w-3.5 text-muted-foreground" />
                        <div>
                          <p className="font-medium text-foreground">{fleet}</p>
                          {detail && (
                            <p className="text-[11px] text-muted-foreground font-mono">{detail}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="p-4">
                      <p className="text-foreground">{driver.name}</p>
                      {driver.detail && driver.detail !== driver.name && (
                        <p className="text-[11px] text-muted-foreground font-mono">{driver.detail}</p>
                      )}
                    </td>
                    <td className="p-4 whitespace-nowrap">{formatDateTime(s.start_time)}</td>
                    <td className="p-4 whitespace-nowrap">{s.end_time ? formatDateTime(s.end_time) : 'En curso'}</td>
                    <td className="p-4">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                        s.max_fatigue >= 60 ? 'bg-metric-danger/10 text-metric-danger' :
                        s.max_fatigue >= 20 ? 'bg-metric-warning/10 text-metric-warning' :
                        'bg-metric-success/10 text-metric-success'
                      }`}>{s.max_fatigue}%</span>
                    </td>
                    <td className="p-4 font-mono">{s.alert_count}</td>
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

export default Sessions;
