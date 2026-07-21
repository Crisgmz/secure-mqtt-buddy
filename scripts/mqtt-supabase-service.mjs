/**
 * MQTT → Supabase Backend Service (SUPPLEMENTARY)
 *
 * NOTE: The Raspberry Pi already persists structured data to Supabase
 * (sessions, metrics_summary, events, emergency_alerts) via supabasesync.py.
 * Running this service simultaneously WILL create duplicate rows in some tables.
 *
 * This service is useful as a:
 * - Backup writer when the Raspberry cannot reach Supabase directly
 * - Raw telemetry logger (telemetry_raw)
 * - Independent event detector for dashboard-side alerting
 *
 * Column names match the Raspberry-defined schema (supabase_setup.sql).
 *
 * Variables de entorno requeridas:
 * - EMQX_HOST, EMQX_PORT, EMQX_USERNAME, EMQX_PASSWORD
 * - SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 */

import mqtt from 'mqtt';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

// ==================== CONFIGURACION ====================

const MQTT_CONFIG = {
  host: process.env.EMQX_HOST || process.env.MQTT_HOST,
  port: parseInt(process.env.EMQX_PORT || process.env.MQTT_PORT || '8883'),
  username: process.env.EMQX_USERNAME || process.env.MQTT_USERNAME,
  password: process.env.EMQX_PASSWORD || process.env.MQTT_PASSWORD,
  topic: process.env.MQTT_TOPIC || 'test/connection',
  qos: parseInt(process.env.MQTT_QOS || '1'),
  clientId: process.env.MQTT_CLIENT_ID || `somnoalert-backend-${Date.now()}`,
  useTLS: process.env.EMQX_TLS !== 'false',
};

const SUPABASE_CONFIG = {
  url: process.env.SUPABASE_URL,
  key: process.env.SUPABASE_SERVICE_ROLE_KEY,
};

// ==================== SERVICIO ====================

class MQTTSupabaseService {
  constructor() {
    this.mqttClient = null;
    this.supabase = null;
    this.messageCount = 0;
    this.errorCount = 0;
    this.startTime = new Date();
  }

  async initialize() {
    console.log('[MQTT-Supabase Service] Inicializando...');
    console.warn(
      '⚠️  AVISO: El Raspberry ya persiste sessions, metrics_summary, events y emergency_alerts.\n' +
      '   Este servicio es SUPLEMENTARIO. Si ambos corren simultáneamente, habrá duplicados\n' +
      '   en events y emergency_alerts. telemetry_raw siempre es seguro (append-only).'
    );

    if (!MQTT_CONFIG.host || !MQTT_CONFIG.username || !MQTT_CONFIG.password) {
      throw new Error('Variables EMQX_HOST, EMQX_USERNAME y EMQX_PASSWORD requeridas en .env');
    }

    if (!SUPABASE_CONFIG.url || !SUPABASE_CONFIG.key) {
      throw new Error('Variables de entorno SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY requeridas');
    }

    this.supabase = createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.key);
    console.log('Supabase inicializado');

    await this.connectMQTT();
    console.log('MQTT conectado');

    this.logStatus();
  }

  connectMQTT() {
    return new Promise((resolve, reject) => {
      const mqttUrl = MQTT_CONFIG.useTLS
        ? `mqtts://${MQTT_CONFIG.host}:${MQTT_CONFIG.port}`
        : `mqtt://${MQTT_CONFIG.host}:${MQTT_CONFIG.port}`;

      console.log(`Conectando a MQTT: ${mqttUrl}`);

      this.mqttClient = mqtt.connect(mqttUrl, {
        username: MQTT_CONFIG.username,
        password: MQTT_CONFIG.password,
        clientId: MQTT_CONFIG.clientId,
        reconnectPeriod: 5000,
        connectTimeout: 10000,
        queueQoSZero: true,
      });

      this.mqttClient.on('connect', () => {
        console.log('[MQTT] Conectado al broker');
        this.mqttClient.subscribe(MQTT_CONFIG.topic, { qos: MQTT_CONFIG.qos }, (err) => {
          if (err) { console.error('[MQTT] Error suscribiendo:', err); reject(err); }
          else { console.log(`[MQTT] Suscrito a: ${MQTT_CONFIG.topic}`); resolve(); }
        });
      });

      this.mqttClient.on('message', (topic, payload) => this.handleMessage(topic, payload));
      this.mqttClient.on('error', (err) => { console.error('[MQTT] Error:', err.message); this.errorCount++; });
      this.mqttClient.on('close', () => console.warn('[MQTT] Conexion cerrada'));
      this.mqttClient.on('offline', () => console.warn('[MQTT] Desconectado, reconectando...'));

      setTimeout(() => {
        if (!this.mqttClient.connected) reject(new Error('Timeout conectando a MQTT'));
      }, 15000);
    });
  }

  async handleMessage(topic, payload) {
    this.messageCount++;

    try {
      const data = JSON.parse(payload.toString());

      // Extract identifiers from Raspberry payload
      const vehicleMatch = topic.match(/fleet\/([^/]+)\//);
      const vehicleId = data.v || vehicleMatch?.[1] || 'unknown';
      const driverId = data.d || 'unknown';
      const sessionId = data.session_id || `session_${vehicleId}_${Date.now()}`;
      const timestamp = data.ts ? new Date(data.ts * 1000) : new Date();

      console.log(`[${vehicleId}] Mensaje recibido - Fatiga: ${data.score?.fatigue_score || 0}%`);

      // 1. Device heartbeat — marca el dispositivo "en línea" para el dashboard.
      //    device_code = data.device_code si el equipo lo manda, si no el vehicle_id.
      await this.touchDevice(data.device_code || vehicleId, vehicleId, driverId);

      // 2. Save raw telemetry (always safe — append-only)
      await this.saveTelemetryRaw(vehicleId, driverId, sessionId, timestamp, data);

      // 3. Process emergency alerts (only if Raspberry flagged one)
      if (data.emergency?.emergencyflag && data.emergency?.emergencytype) {
        await this.saveEmergencyAlert(sessionId, timestamp, data);
      }

      // 4. Process high-severity events
      await this.processEvents(sessionId, timestamp, data);

    } catch (error) {
      console.error('Error procesando mensaje:', error.message);
      this.errorCount++;
    }
  }

  /**
   * Upsert device heartbeat into public.devices (last_seen_at = now).
   * Si el usuario ya reclamó el código desde el dashboard, la fila conserva
   * su user_id y el dispositivo aparece "en línea" automáticamente.
   */
  async touchDevice(deviceCode, vehicleId, driverId) {
    try {
      const code = String(deviceCode || '').toUpperCase().replace(/[\s-]/g, '');
      if (code.length < 4) return;

      const { error } = await this.supabase.rpc('device_heartbeat', {
        p_device_code: code,
        p_vehicle_id: vehicleId || null,
        p_driver_id: driverId || null,
      });

      if (error) console.error('Error actualizando heartbeat de dispositivo:', error);
    } catch (err) {
      console.error('Exception en touchDevice:', err.message);
    }
  }

  /**
   * Save raw telemetry to public.telemetry_raw
   * Columns: session_id, ts, vehicle_id, driver_id, payload
   */
  async saveTelemetryRaw(vehicleId, driverId, sessionId, timestamp, payload) {
    try {
      const { error } = await this.supabase
        .from('telemetry_raw')
        .insert({
          session_id: sessionId,
          ts: timestamp.toISOString(),
          vehicle_id: vehicleId,
          driver_id: driverId,
          payload: payload,
        });

      if (error) console.error('Error guardando telemetria cruda:', error);
    } catch (err) {
      console.error('Exception guardando telemetria:', err.message);
    }
  }

  /**
   * Save emergency alert to public.emergency_alerts
   * Columns: session_id, ts, emergency_type, trigger_params, payload
   */
  async saveEmergencyAlert(sessionId, timestamp, data) {
    try {
      const { error } = await this.supabase
        .from('emergency_alerts')
        .insert({
          session_id: sessionId,
          ts: timestamp.toISOString(),
          emergency_type: data.emergency.emergencytype,
          trigger_params: {
            reasons: data.emergency.reasons || [],
            fatigue_score: data.score?.fatigue_score,
            level: data.score?.level,
          },
          payload: data,
        });

      if (error) console.error('Error guardando alerta de emergencia:', error);
      else console.log(`[${data.v}] Alerta de emergencia registrada: ${data.emergency.emergencytype}`);
    } catch (err) {
      console.error('Exception en saveEmergencyAlert:', err.message);
    }
  }

  /**
   * Detect and save events to public.events
   * Columns: session_id, ts, event_type, severity_level, param_id, param_value, fatigue_score, payload
   */
  async processEvents(sessionId, timestamp, data) {
    try {
      const events = [];
      const fatigueScore = data.score?.fatigue_score ?? 0;
      const level = data.score?.level ?? 0;

      // High fatigue event (level >= 3 = CRITICO)
      if (level >= 3) {
        events.push({
          session_id: sessionId,
          ts: timestamp.toISOString(),
          event_type: 'high_fatigue',
          severity_level: level,
          fatigue_score: fatigueScore,
          payload: { label: data.score?.label, reasons: data.score?.reasons },
        });
      }

      // Alert activated
      if (data.alerts?.active && data.alerts?.level >= 2) {
        events.push({
          session_id: sessionId,
          ts: timestamp.toISOString(),
          event_type: 'alert_activated',
          severity_level: data.alerts.level,
          fatigue_score: fatigueScore,
          payload: { reasons: data.alerts.reasons },
        });
      }

      for (const event of events) {
        const { error } = await this.supabase.from('events').insert(event);
        if (error) console.error('Error guardando evento:', error);
      }

      if (events.length > 0) {
        console.log(`[${data.v}] ${events.length} evento(s) registrado(s)`);
      }
    } catch (err) {
      console.error('Exception en processEvents:', err.message);
    }
  }

  logStatus() {
    setInterval(() => {
      const uptime = Math.floor((Date.now() - this.startTime.getTime()) / 1000);
      console.log(`
--- Estado del servicio MQTT-Supabase ---
Uptime: ${uptime}s
Mensajes procesados: ${this.messageCount}
Errores: ${this.errorCount}
MQTT: ${this.mqttClient?.connected ? 'Conectado' : 'Desconectado'}
-----------------------------------------
      `);
    }, 30000);
  }

  async shutdown() {
    console.log('\nCerrando servicio...');
    if (this.mqttClient) this.mqttClient.end(true);
    process.exit(0);
  }
}

// ==================== MAIN ====================

const service = new MQTTSupabaseService();

service.initialize()
  .then(() => {
    console.log('\n[MQTT-Supabase Service] Iniciado correctamente');
    console.log('Escaneando mensajes MQTT y persistiendo en Supabase...\n');
  })
  .catch((err) => {
    console.error('\nError inicializando servicio:', err);
    process.exit(1);
  });

process.on('SIGINT', () => service.shutdown());
process.on('SIGTERM', () => service.shutdown());
