import type { MqttConfig } from '@/hooks/useMqtt';

const STORAGE_KEY = 'somnoalert-admin-preferences-v1';
const LEGACY_KEYS = ['secure-mqtt-buddy-dashboard-state-v1'];

export interface AdminPreferences {
  mqtt: Pick<
    MqttConfig,
    'host' | 'port' | 'username' | 'password' | 'clientId' | 'topic' | 'transport' | 'tls' | 'wsPath' | 'qos'
  >;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function toStringValue(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function toNumberValue(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function toBooleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function clearLegacyDemoState(): void {
  if (typeof window === 'undefined') return;
  LEGACY_KEYS.forEach((key) => window.localStorage.removeItem(key));
}

export function loadAdminPreferences(defaults: MqttConfig): AdminPreferences {
  if (typeof window === 'undefined') {
    return {
      mqtt: {
        host: defaults.host,
        port: defaults.port,
        username: defaults.username,
        password: defaults.password,
        clientId: defaults.clientId,
        topic: defaults.topic,
        transport: defaults.transport,
        tls: defaults.tls,
        wsPath: defaults.wsPath,
        qos: defaults.qos,
      },
    };
  }

  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return loadAdminPreferencesFromDefaults(defaults);
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    const mqtt = isRecord(parsed) && isRecord(parsed.mqtt) ? parsed.mqtt : {};

    return {
      mqtt: {
        host: toStringValue(mqtt.host, defaults.host),
        port: toNumberValue(mqtt.port, defaults.port),
        username: toStringValue(mqtt.username, defaults.username),
        password: toStringValue(mqtt.password, defaults.password),
        clientId: toStringValue(mqtt.clientId, defaults.clientId ?? ''),
        topic: toStringValue(mqtt.topic, defaults.topic ?? ''),
        transport:
          toStringValue(mqtt.transport, defaults.transport ?? 'websockets') === 'websockets'
            ? 'websockets'
            : 'websockets',
        tls: toBooleanValue(mqtt.tls, defaults.tls ?? true),
        wsPath: toStringValue(mqtt.wsPath, defaults.wsPath ?? '/mqtt'),
        qos: toNumberValue(mqtt.qos, defaults.qos ?? 1),
      },
    };
  } catch {
    return loadAdminPreferencesFromDefaults(defaults);
  }
}

function loadAdminPreferencesFromDefaults(defaults: MqttConfig): AdminPreferences {
  return {
    mqtt: {
      host: defaults.host,
      port: defaults.port,
      username: defaults.username,
      password: defaults.password,
      clientId: defaults.clientId,
      topic: defaults.topic,
      transport: defaults.transport,
      tls: defaults.tls,
      wsPath: defaults.wsPath,
      qos: defaults.qos,
    },
  };
}

export function saveAdminPreferences(config: MqttConfig): void {
  if (typeof window === 'undefined') return;

  const payload: AdminPreferences = {
    mqtt: {
      host: config.host,
      port: config.port,
      username: config.username,
      password: config.password,
      clientId: config.clientId,
      topic: config.topic,
      transport: config.transport,
      tls: config.tls,
      wsPath: config.wsPath,
      qos: config.qos,
    },
  };

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}
