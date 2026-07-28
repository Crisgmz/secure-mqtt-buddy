import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { Users, RefreshCw, Truck, AlertTriangle, Plus, Pencil, Trash2, Loader2, Radio, Wifi, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { makeFleetLookup, levelLabel, paramLabel } from '@/lib/labels';
import { useMqttConnection } from '@/contexts/MqttContext';
import { useRegisteredVehicles } from '@/hooks/useRegisteredVehicles';

type DriverRow = Tables<'drivers'>;
type SessionRecord = Tables<'sessions'>;
type DeviceRecord = Tables<'devices'>;

interface DriverStats {
  sessions: number;
  fleets: string[];
  maxFatigue: number;
  totalAlerts: number;
  emergencies: number;
  // Estado RECIENTE (últimos 7 días) — para la recomendación "actual" con histéresis.
  recentAvgFatigue: number;
  recentEmergencies: number;
  lastActivity: string | null;
}

const EMPTY_STATS: DriverStats = {
  sessions: 0, fleets: [], maxFatigue: 0, totalAlerts: 0, emergencies: 0,
  recentAvgFatigue: 0, recentEmergencies: 0, lastActivity: null,
};

function levelColor(level: number): string {
  if (level >= 3) return 'bg-metric-danger/10 text-metric-danger';
  if (level >= 1) return 'bg-metric-warning/10 text-metric-warning';
  return 'bg-metric-success/10 text-metric-success';
}

// Recomendación basada en el estado RECIENTE (7d): promedio de fatiga y emergencias
// recientes. Al usar el promedio de la ventana, es estable (histéresis) y se
// recupera con el tiempo — no queda pegada por un pico o una emergencia vieja.
function recFor(recentAvgFatigue: number, recentEmergencies: number): { label: string; cls: string } {
  if (recentEmergencies > 0) return { label: 'Evaluación médica', cls: 'bg-metric-danger/10 text-metric-danger' };
  if (recentAvgFatigue >= 60) return { label: 'Descanso / rotación', cls: 'bg-metric-danger/10 text-metric-danger' };
  if (recentAvgFatigue >= 40) return { label: 'Monitoreo cercano', cls: 'bg-metric-warning/10 text-metric-warning' };
  return { label: 'Sin acción', cls: 'bg-metric-success/10 text-metric-success' };
}

function riskFor(maxFatigue: number, emergencies: number): { label: string; cls: string } {
  if (emergencies > 0 || maxFatigue >= 80) return { label: 'Emergencia', cls: 'bg-metric-danger/10 text-metric-danger' };
  if (maxFatigue >= 60) return { label: 'Crítico', cls: 'bg-metric-danger/10 text-metric-danger' };
  if (maxFatigue >= 40) return { label: 'Somnolencia', cls: 'bg-metric-warning/10 text-metric-warning' };
  if (maxFatigue >= 20) return { label: 'Fatiga', cls: 'bg-metric-warning/10 text-metric-warning' };
  return { label: 'Normal', cls: 'bg-metric-success/10 text-metric-success' };
}

interface FormState {
  driver_code: string;
  name: string;
  license_number: string;
  phone: string;
  status: string;
}

const EMPTY_FORM: FormState = { driver_code: '', name: '', license_number: '', phone: '', status: 'activo' };

const Conductores = () => {
  const { toast } = useToast();
  const { liveByDriver, connected: mqttConnected } = useMqttConnection();
  const [liveDriverCode, setLiveDriverCode] = useState<string | null>(null);
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [emergencies, setEmergencies] = useState<{ session_id: string | null; ts: string | null }[]>([]);
  const [onlineDriverIds, setOnlineDriverIds] = useState<string[]>([]);
  const [dailyMetrics, setDailyMetrics] = useState<{ driver_id: string; minutes: number; avg_fatigue: number }[]>([]);
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Dialogo de alta/edicion
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formDeviceId, setFormDeviceId] = useState('');

  const fetchData = async () => {
    setLoading(true);
    // "En línea" = telemetría emitida en los últimos 2 minutos (modelo domótica).
    const since = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const [driversRes, sessionsRes, devicesRes, emergenciesRes, telemetryRes] = await Promise.all([
      supabase.from('drivers').select('*').order('created_at', { ascending: false }),
      supabase.from('sessions').select('*').order('start_time', { ascending: false }).limit(300),
      supabase.from('devices').select('*'),
      supabase.from('emergency_alerts').select('session_id, ts').limit(500),
      supabase.from('telemetry_raw').select('driver_id').gte('ts', since).order('ts', { ascending: false }).limit(500),
    ]);
    if (!driversRes.error && driversRes.data) setDrivers(driversRes.data as DriverRow[]);
    if (!sessionsRes.error && sessionsRes.data) setSessions(sessionsRes.data as SessionRecord[]);
    if (!devicesRes.error && devicesRes.data) setDevices(devicesRes.data as DeviceRecord[]);
    if (!emergenciesRes.error && emergenciesRes.data) setEmergencies(emergenciesRes.data as { session_id: string | null; ts: string | null }[]);
    if (!telemetryRes.error && telemetryRes.data) {
      const ids = Array.from(
        new Set(
          (telemetryRes.data as { driver_id: string | null }[])
            .map((r) => r.driver_id)
            .filter((x): x is string => !!x && x !== 'driver_unknown'),
        ),
      );
      setOnlineDriverIds(ids);
    }
    setLoading(false);
  };

  // Refrescar la detección "en línea" periódicamente (como un flujo de emparejamiento).
  useEffect(() => {
    const id = window.setInterval(fetchData, 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => { fetchData(); }, []);

  // Fatiga promedio por conductor en el rango de fechas (rollup driver_daily_metrics).
  useEffect(() => {
    supabase
      .from('driver_daily_metrics')
      .select('driver_id, minutes, avg_fatigue')
      .gte('day', dateFrom)
      .lte('day', dateTo)
      .then(({ data }) => {
        if (data) setDailyMetrics(data as { driver_id: string; minutes: number; avg_fatigue: number }[]);
      });
  }, [dateFrom, dateTo]);

  const avgFatigueByDriver = useMemo(() => {
    const acc = new Map<string, { num: number; den: number }>();
    dailyMetrics.forEach((r) => {
      if (!r.driver_id) return;
      const key = r.driver_id.trim().toLowerCase();
      const cur = acc.get(key) ?? { num: 0, den: 0 };
      cur.num += r.avg_fatigue * r.minutes;
      cur.den += r.minutes;
      acc.set(key, cur);
    });
    const out = new Map<string, number>();
    acc.forEach((v, k) => out.set(k, v.den > 0 ? Math.round(v.num / v.den) : 0));
    return out;
  }, [dailyMetrics]);

  const fleetLabel = useMemo(() => makeFleetLookup(devices), [devices]);
  const { isRegistered } = useRegisteredVehicles();

  // Solo sesiones de equipos registrados (la data de no-agregados no se muestra).
  const regSessions = useMemo(() => sessions.filter((s) => isRegistered(s.vehicle_id)), [sessions, isRegistered]);

  // Último driver_id reportado por cada vehículo (para auto-asignar el ID del conductor
  // al elegir el dispositivo en el alta).
  const latestDriverByVehicle = useMemo(() => {
    const map = new Map<string, string>();
    const seenTs = new Map<string, number>();
    sessions.forEach((s) => {
      if (!s.vehicle_id || !s.driver_id) return;
      const key = s.vehicle_id.trim().toLowerCase();
      const t = s.start_time ? new Date(s.start_time).getTime() : 0;
      if (!seenTs.has(key) || t > (seenTs.get(key) ?? 0)) {
        seenTs.set(key, t);
        map.set(key, s.driver_id);
      }
    });
    return map;
  }, [sessions]);

  // Al elegir un dispositivo en el alta, el ID del conductor se asigna solo:
  // desde el conductor asignado del dispositivo, o el último que reportó ese vehículo.
  const selectFormDevice = (deviceId: string) => {
    setFormDeviceId(deviceId);
    if (editingId) return; // en edición el ID no cambia
    const dev = devices.find((d) => d.id === deviceId);
    let code = dev?.driver_id ?? '';
    if (!code && dev?.vehicle_id) code = latestDriverByVehicle.get(dev.vehicle_id.trim().toLowerCase()) ?? '';
    setForm((f) => ({ ...f, driver_code: code }));
  };

  // Estadisticas por driver_code a partir de las sesiones.
  const statsByCode = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const driverBySession = new Map<string, string>();
    regSessions.forEach((s) => { if (s.session_id) driverBySession.set(s.session_id, s.driver_id); });

    const emergencyByDriver = new Map<string, number>();        // histórico (para riesgo/columna)
    const recentEmergencyByDriver = new Map<string, number>();  // últimos 7 días (para recomendación)
    emergencies.forEach((e) => {
      const driver = e.session_id ? driverBySession.get(e.session_id) : undefined;
      if (!driver) return;
      emergencyByDriver.set(driver, (emergencyByDriver.get(driver) ?? 0) + 1);
      if (e.ts && new Date(e.ts).getTime() >= sevenDaysAgo) {
        recentEmergencyByDriver.set(driver, (recentEmergencyByDriver.get(driver) ?? 0) + 1);
      }
    });

    const map = new Map<string, {
      sessions: number; maxFatigue: number; totalAlerts: number;
      fleetsSet: Set<string>; lastActivity: string | null;
      recentSum: number; recentCount: number;
    }>();
    regSessions.forEach((s) => {
      const key = s.driver_id || 'sin-conductor';
      const cur = map.get(key) ?? {
        sessions: 0, maxFatigue: 0, totalAlerts: 0,
        fleetsSet: new Set<string>(), lastActivity: null as string | null,
        recentSum: 0, recentCount: 0,
      };
      cur.sessions += 1;
      cur.maxFatigue = Math.max(cur.maxFatigue, s.max_fatigue ?? 0);
      cur.totalAlerts += s.alert_count ?? 0;
      cur.fleetsSet.add(fleetLabel(s.vehicle_id).fleet);
      // Promedio del pico de fatiga en sesiones RECIENTES (7d) → estado actual con histéresis.
      if (s.start_time && new Date(s.start_time).getTime() >= sevenDaysAgo) {
        cur.recentSum += s.max_fatigue ?? 0;
        cur.recentCount += 1;
      }
      const activity = s.end_time ?? s.start_time;
      if (activity && (!cur.lastActivity || activity > cur.lastActivity)) cur.lastActivity = activity;
      map.set(key, cur);
    });

    const out = new Map<string, DriverStats>();
    map.forEach((v, k) => {
      out.set(k, {
        sessions: v.sessions,
        fleets: Array.from(v.fleetsSet),
        maxFatigue: v.maxFatigue,
        totalAlerts: v.totalAlerts,
        emergencies: emergencyByDriver.get(k) ?? 0,
        recentAvgFatigue: v.recentCount > 0 ? Math.round(v.recentSum / v.recentCount) : 0,
        recentEmergencies: recentEmergencyByDriver.get(k) ?? 0,
        lastActivity: v.lastActivity,
      });
    });
    return out;
  }, [regSessions, emergencies, fleetLabel]);

  // Filas: conductores registrados + sus estadisticas.
  const rows = useMemo(() => {
    return drivers
      .map((d) => ({ driver: d, stats: statsByCode.get(d.driver_code) ?? EMPTY_STATS }))
      .sort((a, b) => b.stats.emergencies - a.stats.emergencies || b.stats.maxFatigue - a.stats.maxFatigue);
  }, [drivers, statsByCode]);

  // Detectados EN LÍNEA (emitiendo telemetría ahora) que aún no están registrados.
  // Modelo domótica: solo se ofrece registrar lo que está transmitiendo en este momento.
  const unregistered = useMemo(() => {
    const registered = new Set(drivers.map((d) => d.driver_code.trim().toLowerCase()));
    return onlineDriverIds.filter((id) => !registered.has(id.trim().toLowerCase()));
  }, [drivers, onlineDriverIds]);

  const driversAtRisk = rows.filter((r) => r.stats.emergencies > 0 || r.stats.maxFatigue >= 60).length;

  // Estado en vivo del conductor seleccionado (stream MQTT).
  const liveDriver = liveDriverCode ? drivers.find((d) => d.driver_code === liveDriverCode) ?? null : null;
  const live = liveDriverCode
    ? liveByDriver[liveDriverCode] ??
      Object.values(liveByDriver).find(
        (l) => l.driverId.trim().toLowerCase() === liveDriverCode.trim().toLowerCase(),
      ) ??
      null
    : null;
  const liveFresh = live ? Date.now() - live.ts < 30000 : false;

  // ── CRUD ──────────────────────────────────────────────────────────
  const openAdd = (prefillCode = '') => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, driver_code: prefillCode });
    setFormDeviceId('');
    setFormOpen(true);
  };

  const openEdit = (d: DriverRow) => {
    setEditingId(d.id);
    setForm({
      driver_code: d.driver_code,
      name: d.name ?? '',
      license_number: d.license_number ?? '',
      phone: d.phone ?? '',
      status: d.status ?? 'activo',
    });
    // Pre-seleccionar el dispositivo que ya tiene asignado a este conductor.
    const assigned = devices.find(
      (dev) => (dev.driver_id ?? '').trim().toLowerCase() === d.driver_code.trim().toLowerCase(),
    );
    setFormDeviceId(assigned?.id ?? '');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = form.driver_code.trim();
    if (!code) {
      toast({
        title: 'Falta el dispositivo',
        description: 'Elige un dispositivo que reporte un conductor: de ahí se toma el ID.',
        variant: 'destructive',
      });
      return;
    }
    setSaving(true);
    const payload = {
      driver_code: code,
      name: form.name.trim() || null,
      license_number: form.license_number.trim() || null,
      phone: form.phone.trim() || null,
      status: form.status,
    };
    const { error } = editingId
      ? await supabase.from('drivers').update(payload).eq('id', editingId)
      : await supabase.from('drivers').insert(payload);
    setSaving(false);

    if (error) {
      const dup = error.message.includes('duplicate') || error.code === '23505';
      toast({
        title: 'No se pudo guardar',
        description: dup ? `Ya existe un conductor con el código "${code}".` : error.message,
        variant: 'destructive',
      });
      return;
    }
    // Asignar el conductor al dispositivo seleccionado (queda como "conductor asignado").
    if (formDeviceId) {
      const { error: devErr } = await supabase
        .from('devices')
        .update({ driver_id: code })
        .eq('id', formDeviceId);
      if (devErr) {
        toast({ title: 'Conductor guardado, pero no se pudo asignar el dispositivo', description: devErr.message, variant: 'destructive' });
      }
    }

    toast({ title: editingId ? 'Conductor actualizado' : 'Conductor agregado', description: code });
    setFormOpen(false);
    fetchData();
  };

  const handleDelete = async (d: DriverRow) => {
    if (typeof window !== 'undefined' && !window.confirm(`¿Eliminar al conductor "${d.name || d.driver_code}"?`)) return;
    const { error } = await supabase.from('drivers').delete().eq('id', d.id);
    if (error) {
      toast({ title: 'No se pudo eliminar', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Conductor eliminado', description: d.driver_code });
    fetchData();
  };

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Users className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold text-foreground">Conductores</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={fetchData} variant="outline" size="sm" className="gap-2">
            <RefreshCw className="h-4 w-4" /> Actualizar
          </Button>
          <Button onClick={() => openAdd()} size="sm" className="gap-2">
            <Plus className="h-4 w-4" /> Agregar conductor
          </Button>
        </div>
      </div>

      <p className="text-sm text-muted-foreground mb-4">
        Registro de conductores y su perfil de riesgo. Un conductor puede manejar distintas
        unidades de flota — no tiene una asignación fija.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
        <SummaryCard label="Conductores" value={String(drivers.length)} icon={Users} />
        <SummaryCard label="En riesgo" value={String(driversAtRisk)} icon={AlertTriangle} />
        <SummaryCard label="Sesiones totales" value={String(regSessions.length)} icon={Truck} />
      </div>

      {/* Filtro de fecha para la fatiga promedio */}
      <div className="bg-card rounded-xl border border-border p-3 mb-6 flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground font-medium">Promedio desde</label>
          <input type="date" value={dateFrom} max={dateTo}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground" />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-muted-foreground font-medium">Hasta</label>
          <input type="date" value={dateTo} min={dateFrom} max={new Date().toISOString().slice(0, 10)}
            onChange={(e) => setDateTo(e.target.value)}
            className="rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground" />
        </div>
        <p className="text-xs text-muted-foreground self-center">
          La columna «Fatiga promedio» muestra el promedio de cada conductor en este rango.
        </p>
      </div>

      {unregistered.length > 0 && (
        <div className="mb-6 bg-metric-success/5 border border-metric-success/30 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-1">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-metric-success opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-metric-success" />
            </span>
            <p className="text-sm font-medium text-foreground">Conductores detectados en línea</p>
          </div>
          <p className="text-xs text-muted-foreground mb-3">
            Están transmitiendo ahora y no están registrados. Haz clic para agregarlos.
          </p>
          <div className="flex flex-wrap gap-2">
            {unregistered.map((code) => (
              <Button key={code} variant="outline" size="sm" className="gap-1 font-mono"
                onClick={() => openAdd(code)}>
                <Plus className="h-3 w-3" /> {code}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="text-left p-4 font-medium text-muted-foreground">Conductor</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Código</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Unidades manejadas</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Sesiones</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Fatiga promedio</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Emergencias</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Riesgo</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Recomendación</th>
                <th className="text-right p-4 font-medium text-muted-foreground">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">Cargando...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">
                  Aún no hay conductores registrados. Usa «Agregar conductor».
                </td></tr>
              ) : rows.map(({ driver: d, stats }) => {
                const risk = riskFor(stats.maxFatigue, stats.emergencies);
                const rec = recFor(stats.recentAvgFatigue, stats.recentEmergencies);
                const avgFatigue = avgFatigueByDriver.get(d.driver_code.trim().toLowerCase());
                return (
                  <tr key={d.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                    <td className="p-4">
                      <p className="font-medium text-foreground">{d.name || d.driver_code}</p>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        {d.license_number && <span>Lic. {d.license_number}</span>}
                        {d.status !== 'activo' && <Badge variant="secondary">Inactivo</Badge>}
                      </div>
                    </td>
                    <td className="p-4 font-mono text-xs">{d.driver_code}</td>
                    <td className="p-4">
                      <div className="flex flex-wrap gap-1">
                        {stats.fleets.length === 0 ? (
                          <span className="text-xs text-muted-foreground">—</span>
                        ) : stats.fleets.map((f) => (
                          <span key={f} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-muted text-xs text-foreground">
                            <Truck className="h-3 w-3 text-muted-foreground" />{f}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="p-4 font-mono">{stats.sessions}</td>
                    <td className="p-4">
                      {avgFatigue === undefined ? (
                        <span className="text-xs text-muted-foreground">—</span>
                      ) : (
                        <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                          avgFatigue >= 60 ? 'bg-metric-danger/10 text-metric-danger' :
                          avgFatigue >= 40 ? 'bg-metric-warning/10 text-metric-warning' :
                          'bg-metric-success/10 text-metric-success'
                        }`}>{avgFatigue}%</span>
                      )}
                    </td>
                    <td className="p-4 font-mono">{stats.emergencies}</td>
                    <td className="p-4">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${risk.cls}`}>{risk.label}</span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${rec.cls}`}>{rec.label}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="icon" onClick={() => setLiveDriverCode(d.driver_code)} aria-label="Ver en vivo" title="Ver estado en vivo">
                          <Radio className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => openEdit(d)} aria-label="Editar">
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-destructive"
                          onClick={() => handleDelete(d)} aria-label="Eliminar">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Dialogo de alta / edicion */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle>{editingId ? 'Editar conductor' : 'Agregar conductor'}</DialogTitle>
              <DialogDescription>
                {editingId
                  ? 'Actualiza los datos del conductor.'
                  : 'Ingresa el nombre y elige su dispositivo — el ID se asigna automáticamente.'}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="driver-name">Nombre</Label>
                <Input id="driver-name" placeholder="Ej: Juan Pérez"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  autoFocus />
              </div>
              <div className="space-y-2">
                <Label htmlFor="driver-device">{editingId ? 'Dispositivo asignado' : 'Dispositivo del conductor'}</Label>
                <select id="driver-device"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={formDeviceId}
                  onChange={(e) => selectFormDevice(e.target.value)}>
                  <option value="">— Selecciona un dispositivo —</option>
                  {devices.map((dev) => (
                    <option key={dev.id} value={dev.id}>
                      {dev.fleet_number || dev.name || dev.device_code || dev.vehicle_id || dev.id}
                    </option>
                  ))}
                </select>
                {!editingId && (
                  <p className="text-xs text-muted-foreground">
                    El ID del conductor se asigna automáticamente desde el dispositivo (el que reporta el equipo).
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="driver-code">ID del conductor {editingId ? '' : '(automático)'}</Label>
                <Input id="driver-code" className="font-mono" readOnly
                  value={form.driver_code}
                  placeholder="Se asigna al elegir el dispositivo" />
                {!editingId && !!formDeviceId && !form.driver_code && (
                  <p className="text-xs text-metric-warning">
                    Este dispositivo aún no reporta un conductor. Debe transmitir (o asígnale un conductor en Dispositivos).
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="driver-license">Licencia</Label>
                  <Input id="driver-license" placeholder="N° de licencia"
                    value={form.license_number}
                    onChange={(e) => setForm({ ...form, license_number: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="driver-phone">Teléfono</Label>
                  <Input id="driver-phone" placeholder="Contacto"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="driver-status">Estado</Label>
                <select id="driver-status"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="activo">Activo</option>
                  <option value="inactivo">Inactivo</option>
                </select>
              </div>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {editingId ? 'Guardar cambios' : 'Agregar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Estado en vivo por MQTT */}
      <Dialog open={liveDriverCode !== null} onOpenChange={(o) => !o && setLiveDriverCode(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Radio className="h-5 w-5 text-primary" /> Estado en vivo
            </DialogTitle>
            <DialogDescription>
              {liveDriver?.name || liveDriverCode} · <span className="font-mono">{liveDriverCode}</span>
            </DialogDescription>
          </DialogHeader>

          {!mqttConnected ? (
            <div className="py-8 flex flex-col items-center gap-2 text-sm text-muted-foreground">
              <WifiOff className="h-6 w-6" />
              MQTT desconectado — no hay estado en vivo.
            </div>
          ) : !live || !liveFresh ? (
            <div className="py-8 flex flex-col items-center gap-2 text-sm text-muted-foreground">
              <Wifi className="h-6 w-6 text-metric-success" />
              Conectado, pero este conductor no está transmitiendo ahora.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-3 flex-wrap">
                <span className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${levelColor(live.level)}`}>
                  {levelLabel(live.level, live.label)}
                </span>
                <span className="text-2xl font-bold text-foreground">{live.score}%</span>
                {live.emergencyActive && <Badge variant="destructive">Emergencia</Badge>}
                {live.alertActive && !live.emergencyActive && <Badge variant="destructive">Alerta</Badge>}
                {live.calibrated === false && <Badge variant="secondary">Calibrando…</Badge>}
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">Vehículo</p>
                  <p className="font-medium text-foreground">{live.vehicleId ? fleetLabel(live.vehicleId).fleet : '—'}</p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">FPS</p>
                  <p className="font-medium text-foreground">{live.fps !== null ? live.fps.toFixed(1) : '—'}</p>
                </div>
              </div>
              {live.reasons.length > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Indicadores detectados</p>
                  <div className="flex flex-wrap gap-1">
                    {live.reasons.map((r) => (
                      <span key={r} className="px-2 py-0.5 rounded-full bg-muted text-xs text-foreground">{paramLabel(r)}</span>
                    ))}
                  </div>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Actualizado hace {Math.max(0, Math.round((Date.now() - live.ts) / 1000))} s · en vivo por MQTT
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

function SummaryCard({ label, value, icon: Icon }: { label: string; value: string; icon: typeof Users }) {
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

export default Conductores;
