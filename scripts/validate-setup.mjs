#!/usr/bin/env node

/**
 * 🧪 SomnoAlert - Validation & Health Check Script
 * 
 * Verifica:
 * - Configuración .env
 * - Conectividad MQTT
 * - Conectividad Supabase
 * - Tablas de BD
 * - Permisos RLS
 */

import mqtt from 'mqtt';
import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import fs from 'fs';

dotenv.config();

const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

const log = {
  header: (text) => console.log(`\n${colors.blue}╔${'═'.repeat(60)}╗${colors.reset}\n${colors.blue}║ ${text.padEnd(58)} ║${colors.reset}\n${colors.blue}╚${'═'.repeat(60)}╝${colors.reset}`),
  ok: (text) => console.log(`${colors.green}✅ ${text}${colors.reset}`),
  error: (text) => console.log(`${colors.red}❌ ${text}${colors.reset}`),
  warning: (text) => console.log(`${colors.yellow}⚠️  ${text}${colors.reset}`),
  info: (text) => console.log(`${colors.cyan}ℹ️  ${text}${colors.reset}`),
};

class HealthCheck {
  constructor() {
    this.results = {
      passed: 0,
      failed: 0,
      warnings: 0,
    };
  }

  // ============== CONFIG ==============
  async checkEnvironment() {
    log.header('🔐 Validando Configuración (.env)');

    const required = [
      'SUPABASE_URL',
      'SUPABASE_SERVICE_ROLE_KEY',
      'EMQX_HOST',
      'EMQX_PORT',
      'EMQX_USERNAME',
      'EMQX_PASSWORD',
    ];

    const missing = required.filter(key => !process.env[key]);

    if (missing.length > 0) {
      log.error(`Variables faltantes: ${missing.join(', ')}`);
      this.results.failed++;
      return false;
    }

    required.forEach(key => {
      const value = process.env[key];
      const masked = key.includes('KEY') || key.includes('PASSWORD') 
        ? '*'.repeat(Math.max(3, value.length - 4)) + value.slice(-4)
        : value;
      log.ok(`${key} = ${masked}`);
    });

    this.results.passed++;
    return true;
  }

  // ============== MQTT ==============
  async checkMQTT() {
    log.header('📡 Validando Conectividad MQTT');

    return new Promise((resolve) => {
      const mqttUrl = `mqtts://${process.env.EMQX_HOST}:${process.env.EMQX_PORT}`;
      log.info(`Conectando a: ${mqttUrl}`);

      const client = mqtt.connect(mqttUrl, {
        username: process.env.EMQX_USERNAME,
        password: process.env.EMQX_PASSWORD,
        clientId: `health-check-${Date.now()}`,
        connectTimeout: 5000,
      });

      const timeout = setTimeout(() => {
        client.end(true);
        log.error('Timeout conectando a MQTT (5s)');
        this.results.failed++;
        resolve(false);
      }, 5000);

      client.on('connect', () => {
        clearTimeout(timeout);
        log.ok('Conectado a MQTT');
        
        // Probar suscripción
        client.subscribe('fleet/+/telemetry', (err) => {
          if (err) {
            log.error(`Error suscribiendo: ${err.message}`);
            this.results.failed++;
          } else {
            log.ok('Suscrito a tema: fleet/+/telemetry');
            this.results.passed++;
          }
          
          client.end(true);
          resolve(true);
        });
      });

      client.on('error', (err) => {
        clearTimeout(timeout);
        log.error(`Error MQTT: ${err.message}`);
        this.results.failed++;
        resolve(false);
      });
    });
  }

  // ============== SUPABASE ==============
  async checkSupabase() {
    log.header('🗄️  Validando Conectividad Supabase');

    try {
      const supabase = createClient(
        process.env.SUPABASE_URL,
        process.env.SUPABASE_SERVICE_ROLE_KEY
      );

      log.ok('Cliente Supabase inicializado');
      this.results.passed++;

      // Probar conexión
      const { data, error } = await supabase
        .from('telemetry_raw')
        .select('count', { count: 'exact' })
        .limit(1);

      if (error) {
        log.error(`Error conectando a BD: ${error.message}`);
        this.results.failed++;
        return false;
      }

      log.ok(`Conectado a BD (telemetry_raw: ${data?.length || 0} registros)`);
      this.results.passed++;
      return true;

    } catch (err) {
      log.error(`Exception Supabase: ${err.message}`);
      this.results.failed++;
      return false;
    }
  }

  // ============== TABLES ==============
  async checkTables() {
    log.header('📋 Validando Tablas Supabase');

    const tables = [
      'telemetry_raw',
      'sessions',
      'metrics_summary',
      'events',
      'emergency_alerts',
    ];

    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    for (const table of tables) {
      try {
        const { data, error } = await supabase
          .from(table)
          .select('count', { count: 'exact' })
          .limit(1);

        if (error) {
          log.error(`Tabla no existe: ${table}`);
          this.results.failed++;
        } else {
          const count = data?.length || 0;
          log.ok(`${table} ✓`);
          this.results.passed++;
        }
      } catch (err) {
        log.error(`Error validando ${table}: ${err.message}`);
        this.results.failed++;
      }
    }
  }

  // ============== COLUMNS ==============
  async checkColumns() {
    log.header('🔍 Validando Columnas (vs Raspberry schema)');

    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    // Expected columns per table (source: supabase_setup.sql in Raspberry repo)
    const expectedColumns = {
      sessions: ['session_id', 'vehicle_id', 'driver_id', 'start_time', 'end_time', 'max_fatigue', 'alert_count', 'created_at', 'updated_at'],
      metrics_summary: ['id', 'session_id', 'ts', 'avg_ear', 'avg_mar', 'avg_pitch', 'perclos', 'blink_freq', 'fatigue_score', 'fatigue_level', 'fatigue_label', 'illumination', 'time_on_task', 'monotony_index', 'payload', 'created_at'],
      events: ['id', 'session_id', 'ts', 'event_type', 'severity_level', 'param_id', 'param_value', 'duration_ms', 'fatigue_score', 'payload', 'created_at'],
      emergency_alerts: ['id', 'session_id', 'ts', 'emergency_type', 'trigger_params', 'duration_seconds', 'resolved_at', 'resolution_type', 'payload', 'created_at'],
      telemetry_raw: ['id', 'session_id', 'ts', 'vehicle_id', 'driver_id', 'payload', 'created_at'],
    };

    for (const [table, columns] of Object.entries(expectedColumns)) {
      try {
        // Select one row requesting only the expected columns
        const selectStr = columns.join(',');
        const { error } = await supabase
          .from(table)
          .select(selectStr)
          .limit(1);

        if (error) {
          log.error(`${table}: columnas faltantes o error — ${error.message}`);
          this.results.failed++;
        } else {
          log.ok(`${table}: ${columns.length} columnas verificadas`);
          this.results.passed++;
        }
      } catch (err) {
        log.error(`Error validando columnas de ${table}: ${err.message}`);
        this.results.failed++;
      }
    }
  }

  // ============== RLS ==============
  async checkRLS() {
    log.header('🔒 Validando Políticas RLS');

    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    );

    try {
      // Insert a test row using the REAL telemetry_raw columns
      const testPayload = {
        session_id: 'test_' + Date.now(),
        ts: new Date().toISOString(),
        vehicle_id: 'test_validation',
        driver_id: 'validator',
        payload: { test: true },
      };

      const { data, error } = await supabase
        .from('telemetry_raw')
        .insert(testPayload)
        .select();

      if (error) {
        log.warning(`RLS: No se permite inserción directa (esperado): ${error.message}`);
        this.results.warnings++;
      } else {
        log.ok('RLS permite escritura en telemetry_raw');
        this.results.passed++;

        // Limpiar registro de test
        await supabase
          .from('telemetry_raw')
          .delete()
          .eq('vehicle_id', 'test_validation');
      }

    } catch (err) {
      log.error(`Error verificando RLS: ${err.message}`);
      this.results.failed++;
    }
  }

  // ============== FILES ==============
  async checkFiles() {
    log.header('📁 Validando Estructura de Archivos');

    const requiredFiles = [
      'scripts/mqtt-supabase-service.mjs',
      'scripts/mqtt-bridge.mjs',
      'package.json',
      '.env',
    ];

    requiredFiles.forEach(file => {
      if (fs.existsSync(file)) {
        log.ok(`Archivo presente: ${file}`);
        this.results.passed++;
      } else {
        log.error(`Archivo faltante: ${file}`);
        this.results.failed++;
      }
    });
  }

  // ============== TEST MESSAGE ==============
  async testMQTTMessage() {
    log.header('📬 Enviando Mensaje de Prueba');

    return new Promise((resolve) => {
      const mqttUrl = `mqtts://${process.env.EMQX_HOST}:${process.env.EMQX_PORT}`;
      const client = mqtt.connect(mqttUrl, {
        username: process.env.EMQX_USERNAME,
        password: process.env.EMQX_PASSWORD,
        clientId: `test-publisher-${Date.now()}`,
      });

      client.on('connect', () => {
        const testPayload = {
          v: 'test_vehicle',
          d: 'test_driver',
          ts: Math.floor(Date.now() / 1000),
          session_id: `test_${Date.now()}`,
          score: {
            fatigue_score: 0,
            level: 0,
            label: 'NORMAL',
            max_fatigue: 0,
            alert_count: 0,
            reasons: [],
          },
          alerts: { active: false, level: 0, reasons: [] },
          emergency: { emergencyflag: false, emergencytype: null, reasons: [], fixedbuzzer: false },
          sys: { fps: 0, status: 'online', calibrated: false },
        };

        const topic = 'test/connection';
        client.publish(topic, JSON.stringify(testPayload), { qos: 1 }, (err) => {
          if (err) {
            log.error(`Error publicando: ${err.message}`);
            this.results.failed++;
          } else {
            log.ok(`Mensaje publicado a ${topic}`);
            this.results.passed++;
          }
          
          client.end(true);
          resolve();
        });
      });

      client.on('error', (err) => {
        log.error(`Error publicador: ${err.message}`);
        this.results.failed++;
        resolve();
      });
    });
  }

  // ============== SUMMARY ==============
  async run() {
    log.header('🧪 SOMNOALERT - HEALTH CHECK');

    try {
      if (!(await this.checkEnvironment())) {
        throw new Error('Configuración incompleta. Revisa .env');
      }

      await this.checkFiles();
      await this.checkMQTT();
      await this.checkSupabase();
      await this.checkTables();
      await this.checkColumns();
      await this.checkRLS();
      await this.testMQTTMessage();

      // Resumen
      log.header('📊 RESUMEN');
      log.ok(`Pruebas exitosas: ${this.results.passed}`);
      
      if (this.results.warnings > 0) {
        log.warning(`Advertencias: ${this.results.warnings}`);
      }
      
      if (this.results.failed > 0) {
        log.error(`Pruebas fallidas: ${this.results.failed}`);
        process.exit(1);
      }

      log.ok('\n✅ Todas las validaciones pasaron correctamente\n');
      log.info('Puedes iniciar el servicio con: npm run mqtt:service');

      process.exit(0);

    } catch (err) {
      log.error(`Error general: ${err.message}`);
      process.exit(1);
    }
  }
}

const hc = new HealthCheck();
hc.run();
