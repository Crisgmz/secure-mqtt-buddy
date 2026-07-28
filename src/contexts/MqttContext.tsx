import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import mqtt, { type MqttClient } from 'mqtt';
import { toast } from '@/components/ui/sonner';
import { supabase } from '@/integrations/supabase/client';
import { DEFAULT_CONFIG, type MQTTConfig } from '@/components/dashboard/MQTTConfigPanel';

// Info de la alerta según el nivel de somnolencia (committed_level).
function levelAlertInfo(level: number): { label: string; severity: 'warning' | 'error' } | null {
  if (level >= 4) return { label: 'EMERGENCIA', severity: 'error' };
  if (level >= 3) return { label: 'nivel crítico', severity: 'error' };
  if (level >= 2) return { label: 'somnolencia', severity: 'warning' };
  if (level >= 1) return { label: 'fatiga', severity: 'warning' };
  return null;
}

// Puerto WSS (WebSocket seguro). El navegador NO puede usar los puertos TLS nativos
// (8883/8884); necesita WebSocket. En EMQX el WSS es el 8084.
const WSS_PORT = import.meta.env.VITE_EMQX_WSS_PORT || '8084';

function toBrowserWssPort(port: string): string {
  if (!port || port === '8883' || port === '8884' || port === '1883') return WSS_PORT;
  return port; // ya es un puerto WebSocket (8083 ws / 8084 wss)
}

function readSavedConfig(): MQTTConfig {
  try {
    const saved = localStorage.getItem('mqtt_config');
    if (saved) return { ...DEFAULT_CONFIG, ...(JSON.parse(saved) as Partial<MQTTConfig>) };
  } catch {
    /* ignore */
  }
  return DEFAULT_CONFIG;
}

export interface LiveTelemetry {
  driverId: string;
  vehicleId: string | null;
  level: number; // committed_level (corroborado)
  score: number; // fatigue_score
  label: string | null;
  alertActive: boolean;
  emergencyActive: boolean;
  calibrated: boolean;
  reasons: string[];
  fps: number | null;
  ts: number; // Date.now() de recepción
}

// Forma (parcial) del payload de telemetría de la Raspberry.
interface RawTelemetry {
  d?: string;
  driver_id?: string;
  v?: string;
  vehicle_id?: string;
  score?: { fatigue_score?: number; level?: number; label?: string; reasons?: string[] };
  drowsiness?: { committed_level?: number };
  alerts?: { active?: boolean };
  emergency?: { active?: boolean; emergencyflag?: boolean };
  sys?: { fps?: number; calibrated?: boolean };
}

interface MqttContextValue {
  connected: boolean;
  /** Date.now() del momento en que se conecto (para calcular el uptime). */
  connectedSince: number | null;
  config: MQTTConfig;
  setConfig: (config: MQTTConfig) => void;
  /** Último estado en vivo por driver_id (desde el stream MQTT). */
  liveByDriver: Record<string, LiveTelemetry>;
}

const MqttContext = createContext<MqttContextValue | null>(null);

/**
 * Mantiene UNA sola conexion MQTT viva por encima del router, para que al navegar
 * entre paginas no se reinicie ni la conexion ni el contador de tiempo conectado.
 */
export function MqttProvider({ children }: { children: ReactNode }) {
  const [config, setConfigState] = useState<MQTTConfig>(readSavedConfig);
  const [connected, setConnected] = useState(false);
  const [connectedSince, setConnectedSince] = useState<number | null>(null);
  const [liveByDriver, setLiveByDriver] = useState<Record<string, LiveTelemetry>>({});
  const clientRef = useRef<MqttClient | null>(null);
  // Para notificaciones: último nivel visto por conductor (para avisar solo al escalar).
  const lastLevelRef = useRef<Record<string, number>>({});
  // Nombre por driver_code (para que la alerta muestre el nombre, no el código).
  const driverNamesRef = useRef<Record<string, string>>({});

  useEffect(() => {
    supabase
      .from('drivers')
      .select('driver_code, name')
      .then(({ data }) => {
        if (!data) return;
        const map: Record<string, string> = {};
        (data as { driver_code: string; name: string | null }[]).forEach((d) => {
          if (d.driver_code) map[d.driver_code.trim().toLowerCase()] = d.name || d.driver_code;
        });
        driverNamesRef.current = map;
      });
  }, []);

  const setConfig = (next: MQTTConfig) => {
    setConfigState(next);
    try {
      localStorage.setItem('mqtt_config', JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const { host, username, password, topic } = config;
  const wsPort = toBrowserWssPort(config.port);

  useEffect(() => {
    setConnected(false);
    setConnectedSince(null);
    if (!host) return;

    let active = true;
    const url = `wss://${host}:${wsPort}/mqtt`;
    const client = mqtt.connect(url, {
      username,
      password,
      protocol: 'wss',
      reconnectPeriod: 5000,
      connectTimeout: 10000,
    });
    clientRef.current = client;

    client.on('connect', () => {
      if (!active) return;
      setConnected(true);
      setConnectedSince((prev) => prev ?? Date.now());
      if (topic) client.subscribe(topic);
    });
    client.on('message', (_topic, message) => {
      if (!active) return;
      try {
        const p = JSON.parse(message.toString()) as RawTelemetry;
        const driverId = p.d ?? p.driver_id;
        if (!driverId) return;
        const live: LiveTelemetry = {
          driverId,
          vehicleId: p.v ?? p.vehicle_id ?? null,
          level: p.drowsiness?.committed_level ?? p.score?.level ?? 0,
          score: p.score?.fatigue_score ?? 0,
          label: p.score?.label ?? null,
          alertActive: Boolean(p.alerts?.active),
          emergencyActive: Boolean(p.emergency?.active ?? p.emergency?.emergencyflag),
          calibrated: p.sys?.calibrated !== false,
          reasons: Array.isArray(p.score?.reasons) ? (p.score?.reasons as string[]) : [],
          fps: typeof p.sys?.fps === 'number' ? p.sys.fps : null,
          ts: Date.now(),
        };
        setLiveByDriver((prev) => ({ ...prev, [driverId]: live }));

        // Alerta web: avisar solo cuando el nivel ESCALA (no en cada mensaje).
        const prevLevel = lastLevelRef.current[driverId] ?? 0;
        if (live.level > prevLevel && live.level >= 1) {
          const info = levelAlertInfo(live.level);
          if (info) {
            const who = driverNamesRef.current[driverId.trim().toLowerCase()] ?? driverId;
            const description = `Vehículo ${live.vehicleId ?? '—'} · fatiga ${live.score}%`;
            const title = `${info.severity === 'error' ? '🚨' : '⚠️'} ${who}: ${info.label}`;
            if (info.severity === 'error') {
              toast.error(title, { description });
            } else {
              toast.warning(title, { description });
            }
          }
        }
        lastLevelRef.current[driverId] = live.level;
      } catch {
        /* payload no-JSON: ignorar */
      }
    });
    client.on('error', () => {
      if (active) setConnected(false);
    });
    client.on('close', () => {
      if (!active) return;
      setConnected(false);
      setConnectedSince(null);
    });
    client.on('offline', () => {
      if (!active) return;
      setConnected(false);
      setConnectedSince(null);
    });

    return () => {
      active = false;
      if (clientRef.current) {
        clientRef.current.end(true);
        clientRef.current = null;
      }
    };
  }, [host, wsPort, username, password, topic]);

  return (
    <MqttContext.Provider value={{ connected, connectedSince, config, setConfig, liveByDriver }}>
      {children}
    </MqttContext.Provider>
  );
}

export function useMqttConnection(): MqttContextValue {
  const ctx = useContext(MqttContext);
  if (!ctx) {
    throw new Error('useMqttConnection debe usarse dentro de <MqttProvider>');
  }
  return ctx;
}
