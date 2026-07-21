import { useState, useEffect, useRef, useCallback } from 'react';
import { Wifi, WifiOff, Settings, RotateCcw, Eye, AlertTriangle, Clock, Activity, Cpu, Radio } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import mqtt, { MqttClient } from 'mqtt';
import { paramLabel, levelLabel } from '@/lib/labels';
import { playSomnolenceAlert } from '@/lib/alertAudio';

// ── Raspberry MQTT payload types (source of truth) ──────────────────

interface RaspberryScore {
  fatigue_score: number;   // 0-100
  level: number;           // 0-4
  label: string;           // NORMAL | FATIGA | SOMNOLENCIA | CRITICO | EMERGENCIA
  reasons: string[];
  max_fatigue: number;
  alert_count: number;
}

interface RaspberryAlerts {
  active: boolean;
  level: number;
  reasons: string[];
}

interface RaspberryEmergency {
  emergencyflag: boolean;
  emergencytype: string | null;
  reasons: string[];
  fixedbuzzer: boolean;
}

interface RaspberryAlertMemory {
  active_level: number;
  active_reasons: string[];
  active_emergency_type: string | null;
  active_duration_s: number;
  last_transition_s_ago: number;
  transition_count: number;
  escalation_count: number;
  peaks: { '5m': number; '15m': number; '60m': number };
  emergency_counts: { '5m': number; '15m': number; '60m': number };
  top_reasons: Record<string, { reason: string; count: number }[]>;
  history_size: number;
}

interface RaspberrySys {
  fps: number;
  status: string;          // "online" | "offline"
  mqtt: {
    connected: boolean;
    last_publish_ts: number;
    published_count: number;
    delivered_count: number;
    dropped_count: number;
    queue_size: number;
    level: number;
    last_error: string;
  };
  supabase: {
    enabled: boolean;
    pending: number;
    queued: number;
    flushed: number;
    failed: number;
    last_error: string;
    last_flush_ts: number;
  };
  calibrated: boolean;
}

interface RaspberryPayload {
  v: string;               // vehicle_id
  d: string;               // driver_id
  ts: number;              // unix epoch seconds
  session_id: string;
  score: RaspberryScore;
  alerts: RaspberryAlerts;
  emergency: RaspberryEmergency;
  alert_memory?: RaspberryAlertMemory;
  sys?: RaspberrySys;
}

// ── Fatigue level helpers ───────────────────────────────────────────

const getLevelColor = (level: number): string => {
  if (level >= 4) return 'text-metric-danger';
  if (level >= 3) return 'text-metric-danger';
  if (level >= 2) return 'text-metric-warning';
  if (level >= 1) return 'text-metric-warning';
  return 'text-metric-success';
};

const getLevelBgColor = (level: number): string => {
  if (level >= 3) return 'bg-metric-danger';
  if (level >= 2) return 'bg-metric-warning';
  if (level >= 1) return 'bg-metric-warning';
  return 'bg-metric-success';
};

const getLevelBorderClass = (level: number): string => {
  if (level >= 3) return 'border-metric-danger border-2';
  if (level >= 2) return 'border-metric-warning';
  return 'border-border';
};

// ── Reason code display names (compartidos con el resto del dashboard) ──

const formatReason = (reason: string): string => paramLabel(reason);

// ── Component types ─────────────────────────────────────────────────

interface MqttConfig {
  host: string;
  port: string;
  username: string;
  password: string;
  topic: string;
}

interface EventLogEntry {
  timestamp: string;
  topic: string;
  payload: string;
}

interface TimelineEvent {
  time: string;
  level: 'normal' | 'warning' | 'danger';
}

// ── Main component ──────────────────────────────────────────────────

const FatigueMonitor = () => {
  const [isConnected, setIsConnected] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<string>('-');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const clientRef = useRef<MqttClient | null>(null);
  const bridgeSocketRef = useRef<WebSocket | null>(null);
  const lastSoundLevelRef = useRef(0);

  const [config, setConfig] = useState<MqttConfig>({
    host: 'hbc0fc94.ala.us-east-1.emqxsl.com',
    port: '8883',
    username: 'Cristian',
    password: 'Noviembre0824@',
    topic: 'test/connection'
  });

  // Core state derived from Raspberry payload
  const [vehicleId, setVehicleId] = useState<string>('-');
  const [driverId, setDriverId] = useState<string>('-');
  const [sessionId, setSessionId] = useState<string>('-');

  const [score, setScore] = useState({
    fatigue_score: 0,
    level: 0,
    label: 'Normal',
    reasons: [] as string[],
    max_fatigue: 0,
    alert_count: 0,
  });

  const [alertState, setAlertState] = useState({
    active: false,
    level: 0,
    reasons: [] as string[],
  });

  const [emergency, setEmergency] = useState({
    flag: false,
    type: null as string | null,
    reasons: [] as string[],
  });

  const [sysInfo, setSysInfo] = useState({
    fps: 0,
    status: 'offline',
    calibrated: false,
    mqttConnected: false,
    supabaseEnabled: false,
    supabasePending: 0,
  });

  const [alertMemory, setAlertMemory] = useState({
    activeDurationS: 0,
    transitionCount: 0,
    escalationCount: 0,
    peaks5m: 0,
    peaks15m: 0,
  });

  const [eventLog, setEventLog] = useState<EventLogEntry[]>([]);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);

  const handleMessage = useCallback((topic: string, message: Buffer | string) => {
    const raw = typeof message === 'string' ? message : message.toString();
    const now = new Date();
    const timeStr = now.toLocaleTimeString('es-ES');

    setLastUpdate(timeStr);

    try {
      const data: RaspberryPayload = JSON.parse(raw);

      // Identity
      setVehicleId(data.v || '-');
      setDriverId(data.d || '-');
      setSessionId(data.session_id || '-');

      // Score
      const s = data.score || {} as RaspberryScore;
      setScore({
        fatigue_score: s.fatigue_score ?? 0,
        level: s.level ?? 0,
        label: levelLabel(s.level ?? 0, s.label),
        reasons: s.reasons || [],
        max_fatigue: s.max_fatigue ?? 0,
        alert_count: s.alert_count ?? 0,
      });

      // Alerts
      const a = data.alerts || {} as RaspberryAlerts;
      setAlertState({
        active: a.active ?? false,
        level: a.level ?? 0,
        reasons: a.reasons || [],
      });

      // Emergency
      const e = data.emergency || {} as RaspberryEmergency;
      setEmergency({
        flag: e.emergencyflag ?? false,
        type: e.emergencytype || null,
        reasons: e.reasons || [],
      });

      // System info
      if (data.sys) {
        setSysInfo({
          fps: data.sys.fps ?? 0,
          status: data.sys.status || 'offline',
          calibrated: data.sys.calibrated ?? false,
          mqttConnected: data.sys.mqtt?.connected ?? false,
          supabaseEnabled: data.sys.supabase?.enabled ?? false,
          supabasePending: data.sys.supabase?.pending ?? 0,
        });
      }

      // Alert memory
      if (data.alert_memory) {
        setAlertMemory({
          activeDurationS: data.alert_memory.active_duration_s ?? 0,
          transitionCount: data.alert_memory.transition_count ?? 0,
          escalationCount: data.alert_memory.escalation_count ?? 0,
          peaks5m: data.alert_memory.peaks?.['5m'] ?? 0,
          peaks15m: data.alert_memory.peaks?.['15m'] ?? 0,
        });
      }

      // Sonido solo al escalar (no en cada mensaje): 2 = crítico/emergencia, 1 = aviso
      const soundLevel = e.emergencyflag || (s.level ?? 0) >= 3 ? 2 : a.active ? 1 : 0;
      if (soundLevel > lastSoundLevelRef.current) {
        void playSomnolenceAlert(soundLevel === 2 ? 'critico' : 'aviso');
      }
      lastSoundLevelRef.current = soundLevel;

      // Timeline
      const fatigueLevel = s.level ?? 0;
      const timelineLevel: 'normal' | 'warning' | 'danger' =
        fatigueLevel >= 3 ? 'danger' : fatigueLevel >= 1 ? 'warning' : 'normal';
      setTimeline(prev => [...prev, { time: timeStr, level: timelineLevel }].slice(-60));

      // Event log entries
      const logEntries: EventLogEntry[] = [];

      if (e.emergencyflag) {
        logEntries.push({
          timestamp: timeStr,
          topic: 'EMERGENCIA',
          payload: `${e.emergencytype || 'Desconocida'} — ${(e.reasons || []).join(', ')}`,
        });
      }

      if (a.active) {
        logEntries.push({
          timestamp: timeStr,
          topic: 'ALERTA',
          payload: `Nivel ${a.level} — ${(a.reasons || []).map(formatReason).join(', ')}`,
        });
      }

      // Compact summary line
      logEntries.push({
        timestamp: timeStr,
        topic: topic.replace('fleet/', '').replace('/telemetry', ''),
        payload: `Fatiga: ${s.fatigue_score ?? 0}% · Nivel: ${levelLabel(s.level ?? 0, s.label)} · FPS: ${data.sys?.fps?.toFixed(1) ?? '-'}`,
      });

      setEventLog(prev => [...logEntries, ...prev].slice(0, 100));

    } catch {
      setEventLog(prev => [{
        timestamp: timeStr,
        topic,
        payload: raw,
      }, ...prev].slice(0, 100));
    }
  }, []);

  // ── Connection logic (unchanged bridge + direct WS) ───────────────

  const connect = useCallback(() => {
    if (clientRef.current) {
      clientRef.current.end();
      clientRef.current = null;
    }
    if (bridgeSocketRef.current) {
      bridgeSocketRef.current.close();
      bridgeSocketRef.current = null;
    }

    if (config.port === '8883') {
      const bridgeUrl = import.meta.env.VITE_MQTT_BRIDGE_URL || 'ws://localhost:8787';
      const bridgeSocket = new WebSocket(bridgeUrl);

      bridgeSocket.onopen = () => {
        bridgeSocket.send(JSON.stringify({
          type: 'connect',
          host: config.host,
          port: Number(config.port),
          username: config.username,
          password: config.password,
          topic: config.topic,
        }));
      };

      bridgeSocket.onmessage = (event) => {
        if (typeof event.data !== 'string') return;
        try {
          const data = JSON.parse(event.data) as {
            type: 'status' | 'message' | 'error';
            status?: string;
            topic?: string;
            payload?: string;
            message?: string;
          };

          if (data.type === 'status') {
            setIsConnected(data.status === 'connected');
            return;
          }
          if (data.type === 'message' && data.topic && typeof data.payload === 'string') {
            handleMessage(data.topic, data.payload);
            return;
          }
          if (data.type === 'error') {
            console.error('MQTT bridge error:', data.message);
            setIsConnected(false);
          }
        } catch (error) {
          console.error('Invalid bridge message:', error);
        }
      };

      bridgeSocket.onerror = () => setIsConnected(false);
      bridgeSocket.onclose = () => setIsConnected(false);
      bridgeSocketRef.current = bridgeSocket;
      return;
    }

    const url = `wss://${config.host}:${config.port}/mqtt`;
    const client = mqtt.connect(url, {
      username: config.username,
      password: config.password,
      protocol: 'wss',
      reconnectPeriod: 5000,
      connectTimeout: 10000,
    });

    client.on('connect', () => {
      setIsConnected(true);
      client.subscribe(config.topic, (err) => {
        if (err) console.error('Subscribe error:', err);
      });
    });
    client.on('message', handleMessage);
    client.on('error', () => setIsConnected(false));
    client.on('close', () => setIsConnected(false));
    clientRef.current = client;
  }, [config, handleMessage]);

  const disconnect = useCallback(() => {
    if (clientRef.current) { clientRef.current.end(); clientRef.current = null; }
    if (bridgeSocketRef.current) { bridgeSocketRef.current.close(); bridgeSocketRef.current = null; }
    setIsConnected(false);
  }, []);

  const resetCounters = () => {
    setTimeline([]);
    setEventLog([]);
  };

  useEffect(() => {
    return () => {
      if (clientRef.current) clientRef.current.end();
      if (bridgeSocketRef.current) bridgeSocketRef.current.close();
    };
  }, []);

  const levelColor = getLevelColor(score.level);
  const levelBg = getLevelBgColor(score.level);

  return (
    <div className="min-h-screen bg-background p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-foreground">Monitor de Fatiga del Conductor</h1>
        <div className="flex items-center gap-4">
          <Button
            onClick={isConnected ? disconnect : connect}
            variant={isConnected ? "destructive" : "default"}
            className="gap-2"
          >
            {isConnected ? <WifiOff className="h-4 w-4" /> : <Wifi className="h-4 w-4" />}
            {isConnected ? 'Desconectar' : 'Conectar'}
          </Button>
          <div className="flex items-center gap-2">
            {isConnected ? (
              <Wifi className="h-4 w-4 text-metric-success" />
            ) : (
              <WifiOff className="h-4 w-4 text-muted-foreground" />
            )}
            <span className={isConnected ? 'text-metric-success' : 'text-muted-foreground'}>
              {isConnected ? 'Conectado' : 'Desconectado'}
            </span>
          </div>
          <span className="text-muted-foreground text-sm">Actualizado: {lastUpdate}</span>

          <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
            <DialogTrigger asChild>
              <Button variant="ghost" size="icon">
                <Settings className="h-5 w-5" />
              </Button>
            </DialogTrigger>
            <DialogContent className="bg-card border-border">
              <DialogHeader>
                <DialogTitle>Configuración MQTT</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 p-4 bg-card-elevated rounded-lg">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm text-primary mb-1 block">Host</label>
                    <Input value={config.host} onChange={(e) => setConfig({ ...config, host: e.target.value })} className="bg-input-bg border-input-border" />
                  </div>
                  <div>
                    <label className="text-sm text-primary mb-1 block">Puerto</label>
                    <Input value={config.port} onChange={(e) => setConfig({ ...config, port: e.target.value })} className="bg-input-bg border-input-border" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm text-primary mb-1 block">Usuario</label>
                    <Input value={config.username} onChange={(e) => setConfig({ ...config, username: e.target.value })} className="bg-input-bg border-input-border" />
                  </div>
                  <div>
                    <label className="text-sm text-primary mb-1 block">Contraseña</label>
                    <Input type="password" value={config.password} onChange={(e) => setConfig({ ...config, password: e.target.value })} className="bg-input-bg border-input-border" />
                  </div>
                </div>
                <div>
                  <label className="text-sm text-primary mb-1 block">Topic</label>
                  <Input value={config.topic} onChange={(e) => setConfig({ ...config, topic: e.target.value })} placeholder="fleet/+/telemetry" className="bg-input-bg border-input-border" />
                </div>
                <Button
                  onClick={() => { if (isConnected) disconnect(); connect(); setSettingsOpen(false); }}
                  className="w-full bg-destructive hover:bg-destructive/90 text-destructive-foreground"
                >
                  {isConnected ? <><WifiOff className="h-4 w-4 mr-2" /> Desconectar</> : <><Wifi className="h-4 w-4 mr-2" /> Conectar</>}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Identity bar */}
      <div className="flex items-center gap-6 mb-6 text-sm text-muted-foreground bg-card rounded-lg p-3 border border-border">
        <span><strong>Vehículo:</strong> <span className="font-mono">{vehicleId}</span></span>
        <span><strong>Conductor:</strong> <span className="font-mono">{driverId}</span></span>
        <span><strong>Sesión:</strong> <span className="font-mono">{sessionId.slice(0, 12)}</span></span>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left Column — Fatigue Score & Alert Info */}
        <div className="space-y-6">
          {/* Fatigue Level Card */}
          <div className={`bg-card rounded-lg p-6 border ${getLevelBorderClass(score.level)}`}>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-foreground">Nivel de Fatiga</h2>
                {emergency.flag && (
                  <span className="px-2 py-0.5 bg-metric-danger/20 text-metric-danger text-xs rounded-full font-semibold animate-pulse">
                    EMERGENCIA
                  </span>
                )}
              </div>
              <span className={`text-3xl font-mono ${levelColor}`}>
                {score.fatigue_score}%
              </span>
            </div>
            <div className="w-full bg-card-elevated rounded-full h-8 overflow-hidden">
              <div
                className={`h-full ${levelBg} transition-all duration-500`}
                style={{ width: `${Math.min(score.fatigue_score, 100)}%` }}
              />
            </div>
            <p className={`text-center mt-2 font-bold text-lg ${levelColor}`}>
              {score.label}
            </p>

            {/* Active reasons */}
            {score.reasons.length > 0 && (
              <div className="mt-4 p-3 bg-metric-danger/10 rounded-lg border border-metric-danger/30">
                <div className="flex items-center gap-2 mb-2">
                  <AlertTriangle className="h-4 w-4 text-metric-danger" />
                  <span className="text-sm font-semibold text-metric-danger">Razones Activas</span>
                </div>
                <ul className="space-y-1">
                  {score.reasons.map((reason, i) => (
                    <li key={i} className="text-xs text-metric-danger/90">{formatReason(reason)}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Emergency detail */}
            {emergency.flag && emergency.type && (
              <div className="mt-4 p-3 bg-red-900/30 rounded-lg border border-red-500">
                <p className="text-sm font-bold text-red-400">
                  Emergencia: {emergency.type.replace(/_/g, ' ')}
                </p>
                {emergency.reasons.length > 0 && (
                  <p className="text-xs text-red-300 mt-1">
                    {emergency.reasons.map(formatReason).join(', ')}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Alert Memory summary */}
          <div className="bg-card rounded-lg p-6 border border-border">
            <h2 className="text-lg font-semibold mb-4 text-foreground">Historial de Alertas</h2>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <span className="text-muted-foreground text-xs">Pico Máx (sesión)</span>
                <p className="text-2xl font-mono text-foreground">{score.max_fatigue}%</p>
              </div>
              <div>
                <span className="text-muted-foreground text-xs">Total Alertas</span>
                <p className="text-2xl font-mono text-metric-warning">{score.alert_count}</p>
              </div>
              <div>
                <span className="text-muted-foreground text-xs">Duración Activa</span>
                <p className="text-2xl font-mono text-foreground">{alertMemory.activeDurationS.toFixed(0)}s</p>
              </div>
              <div>
                <span className="text-muted-foreground text-xs">Transiciones</span>
                <p className="text-2xl font-mono text-foreground">{alertMemory.transitionCount}</p>
              </div>
              <div>
                <span className="text-muted-foreground text-xs">Escalaciones</span>
                <p className="text-2xl font-mono text-metric-danger">{alertMemory.escalationCount}</p>
              </div>
              <div>
                <span className="text-muted-foreground text-xs">Picos 5m / 15m</span>
                <p className="text-2xl font-mono text-foreground">{alertMemory.peaks5m} / {alertMemory.peaks15m}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column — System Info & Counters */}
        <div className="space-y-6">
          {/* System Status */}
          <div className="bg-card rounded-lg p-6 border border-border">
            <h2 className="text-lg font-semibold mb-4 text-foreground flex items-center gap-2">
              <Cpu className="h-5 w-5 text-primary" />
              Estado del Sistema (Raspberry)
            </h2>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <span className="text-muted-foreground text-xs">FPS</span>
                <p className={`text-2xl font-mono ${sysInfo.fps >= 10 ? 'text-metric-success' : sysInfo.fps >= 5 ? 'text-metric-warning' : 'text-metric-danger'}`}>
                  {sysInfo.fps.toFixed(1)}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground text-xs">Estado</span>
                <p className={`text-2xl font-mono ${sysInfo.status === 'online' ? 'text-metric-success' : 'text-metric-danger'}`}>
                  {sysInfo.status === 'online' ? 'EN LÍNEA' : 'FUERA DE LÍNEA'}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground text-xs">Calibrado</span>
                <p className={`text-2xl font-mono ${sysInfo.calibrated ? 'text-metric-success' : 'text-metric-warning'}`}>
                  {sysInfo.calibrated ? 'SI' : 'NO'}
                </p>
              </div>
            </div>
            <div className="mt-4 pt-4 border-t border-border grid grid-cols-2 gap-4 text-sm">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-muted-foreground" />
                <span className="text-muted-foreground">MQTT Raspi:</span>
                <span className={sysInfo.mqttConnected ? 'text-metric-success' : 'text-metric-danger'}>
                  {sysInfo.mqttConnected ? 'Conectado' : 'Desconectado'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-muted-foreground" />
                <span className="text-muted-foreground">Supabase:</span>
                <span className={sysInfo.supabaseEnabled ? 'text-metric-success' : 'text-muted-foreground'}>
                  {sysInfo.supabaseEnabled ? `Activo (${sysInfo.supabasePending} pend.)` : 'Deshabilitado'}
                </span>
              </div>
            </div>
          </div>

          {/* Alert Status Card */}
          <div className={`bg-card rounded-lg p-6 border ${alertState.active ? 'border-metric-danger border-2' : 'border-border'}`}>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-lg font-semibold text-foreground">Estado de Alerta</h2>
              <span className={`px-3 py-1 rounded-full text-sm font-bold ${alertState.active ? 'bg-metric-danger/20 text-metric-danger animate-pulse' : 'bg-metric-success/20 text-metric-success'}`}>
                {alertState.active ? 'ACTIVA' : 'Normal'}
              </span>
            </div>
            {alertState.active && alertState.reasons.length > 0 && (
              <div className="mt-2 space-y-1">
                {alertState.reasons.map((r, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm text-metric-danger">
                    <AlertTriangle className="h-3 w-3" />
                    {formatReason(r)}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick counters */}
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-card rounded-lg p-4 border border-border text-center">
              <Eye className="h-8 w-8 mx-auto text-metric-purple mb-2" />
              <p className="text-3xl font-mono text-metric-purple">{score.alert_count}</p>
              <p className="text-sm text-muted-foreground">Total Alertas</p>
            </div>
            <div className="bg-card rounded-lg p-4 border border-border text-center">
              <AlertTriangle className="h-8 w-8 mx-auto text-metric-warning mb-2" />
              <p className="text-3xl font-mono text-metric-warning">{score.max_fatigue}%</p>
              <p className="text-sm text-muted-foreground">Fatiga Maxima</p>
            </div>
            <div className="bg-card rounded-lg p-4 border border-border text-center">
              <Clock className="h-8 w-8 mx-auto text-metric-danger mb-2" />
              <p className="text-3xl font-mono text-metric-danger">{alertMemory.escalationCount}</p>
              <p className="text-sm text-muted-foreground">Escalaciones</p>
            </div>
            <div className="bg-card rounded-lg p-4 border border-border text-center">
              <Activity className="h-8 w-8 mx-auto text-metric-info mb-2" />
              <p className="text-3xl font-mono text-metric-info">{sysInfo.fps.toFixed(0)}</p>
              <p className="text-sm text-muted-foreground">FPS</p>
            </div>
          </div>
        </div>
      </div>

      {/* Timeline */}
      <div className="mt-6 bg-card rounded-lg p-6 border border-border">
        <h2 className="text-lg font-semibold mb-4 text-foreground">Historial de Eventos</h2>
        <div className="flex gap-1 overflow-x-auto pb-2">
          {timeline.length > 0 ? (
            timeline.map((event, i) => (
              <div
                key={i}
                className={`w-2 h-6 rounded-sm flex-shrink-0 ${
                  event.level === 'danger' ? 'bg-metric-danger' :
                  event.level === 'warning' ? 'bg-metric-warning' : 'bg-metric-success'
                }`}
                title={event.time}
              />
            ))
          ) : (
            <div className="flex gap-1">
              {Array.from({ length: 60 }).map((_, i) => (
                <div key={i} className="w-2 h-6 rounded-sm bg-card-elevated flex-shrink-0" />
              ))}
            </div>
          )}
        </div>
        {timeline.length > 0 && (
          <div className="flex justify-between text-xs text-muted-foreground mt-2">
            <span>{timeline[0]?.time}</span>
            <span>{timeline[timeline.length - 1]?.time}</span>
          </div>
        )}
      </div>

      {/* Reset Button */}
      <Button onClick={resetCounters} className="w-full mt-6 bg-primary hover:bg-primary/90">
        <RotateCcw className="h-4 w-4 mr-2" />
        Reiniciar Contadores
      </Button>

      {/* Event Log */}
      <div className="mt-6 bg-card rounded-lg p-6 border border-border">
        <h2 className="text-lg font-semibold mb-4 text-foreground">Log de Eventos</h2>
        <div className="max-h-64 overflow-y-auto space-y-2 font-mono text-sm">
          {eventLog.length > 0 ? (
            eventLog.map((entry, i) => (
              <div key={i} className="p-2 bg-card-elevated rounded text-muted-foreground break-all">
                <span className="text-metric-info">[{entry.timestamp}]</span>{' '}
                <span className="text-metric-primary">[{entry.topic}]</span>{' '}
                <span className="text-foreground">{entry.payload}</span>
              </div>
            ))
          ) : (
            <p className="text-muted-foreground text-center">Sin eventos recientes</p>
          )}
        </div>
      </div>
    </div>
  );
};

export default FatigueMonitor;
