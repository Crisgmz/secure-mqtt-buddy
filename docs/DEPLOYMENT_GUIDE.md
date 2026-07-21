# 🎯 SomnoAlert - Guía Completa de Deployment

## 📌 Índice

1. [Arquitectura](#arquitectura)
2. [Quick Start](#quick-start)
3. [Configuración Detallada](#configuración-detallada)
4. [Deployment Producción](#deployment-producción)
5. [Troubleshooting](#troubleshooting)
6. [Monitoreo](#monitoreo)

---

## 🏗️ Arquitectura

```
┌─────────────────────────────────────────────────────────────┐
│                     🌐 FRONTEND (React)                     │
│  Dashboard → Conductores | Eventos | Reportes | Logs      │
└─────────────────────────────┬───────────────────────────────┘
                              │
        ┌─────────────────────┼─────────────────────┐
        │                     │                     │
        ▼                     ▼                     ▼
   ┌─────────┐          ┌──────────┐        ┌─────────────┐
   │ Supabase│          │ WebSocket│        │   Supabase  │
   │ Anon    │          │  Bridge  │        │  Service    │
   │ (Read)  │          │  (Live)  │        │  Role Key   │
   └─────────┘          └──────────┘        └──────┬──────┘
                              │                     │
                              ▼                     ▼
                        ┌──────────────────────────────────┐
                        │    🔌 MQTT BROKER (EMQX)         │
                        │  192.168.x.x:1883 o Cloud        │
                        └──────────────────────────────────┘
                              ▲
                              │
                              │ Publica telemetría
                              │
                        ┌──────────────────────────────────┐
                        │  📱 CLIENTE MQTT (Raspberry Pi)  │
                        │  • Cámara (fatiga)                │
                        │  • EAR, MAR, PERCLOS metrics    │
                        │  • Publicador MQTT                │
                        └──────────────────────────────────┘


        ┌─────────────────────────────────────────────────────┐
        │        💾 DATABASE (Supabase PostgreSQL)            │
        │                                                     │
        │  • telemetry_raw    (todos los mensajes)           │
        │  • sessions         (conductores activos)          │
        │  • metrics_summary  (resúmenes por minuto)         │
        │  • events          (eventos detectados)            │
        │  • emergency_alerts (alertas críticas)             │
        └─────────────────────────────────────────────────────┘
```

### Flujo de Datos:
1. **Raspberry Pi** (cliente MQTT) publica telemetría a `test/connection`
2. **MQTT Service** (backend Node.js) se suscribe y procesa
3. **Supabase Service Role Key** persiste en la BD
4. **Frontend** lee de Supabase (Anon Key + RLS)

---

## 🚀 Quick Start

### 1. Clonar repo y dependencias

```bash
cd /Users/cristiangomez/dev/cyan-mqtt-eyes
npm install
```

### 2. Configurar .env

```bash
cp .env.example .env
# Editar con tus credenciales MQTT y Supabase
nano .env
```

Variables críticas:
```env
# MQTT
EMQX_HOST=hbc0fc94.ala.us-east-1.emqxsl.com
EMQX_PORT=8883
EMQX_USERNAME=tu_usuario
EMQX_PASSWORD=tu_contraseña

# Supabase
SUPABASE_URL=https://xxxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=sbp_xxxx  # ⚠️ SECRET!
```

### 3. Iniciar servicio MQTT → Supabase

```bash
# Opción A: Script directo
node scripts/mqtt-supabase-service.mjs

# Opción B: Con npm script (agregar a package.json si no existe)
npm run mqtt:service

# Opción C: Con Docker Compose (recomendado)
docker-compose up mqtt-service
```

### 4. Iniciar frontend (en otra terminal)

```bash
npm run dev
# Acceder a http://localhost:5173
```

### 5. Verificar en Dashboard

Dashboard → **Configuración** (⚙️) → **MQTT**
- Debe mostrar: ✅ **Conectado** (verde)
- Broker: EMQX Cloud
- Mensajes: incrementador en tiempo real

---

## 🔧 Configuración Detallada

### A. Variables de Entorno (Backend)

#### MQTT
| Variable | Descripción | Ejemplo | Requerido |
|----------|-------------|---------|-----------|
| `EMQX_HOST` | Host del broker MQTT | `hbc0fc94.ala.us-east-1.emqxsl.com` | ✅ |
| `EMQX_PORT` | Puerto MQTT | `8883` | ✅ |
| `EMQX_USERNAME` | Usuario MQTT | `Cristian` | ✅ |
| `EMQX_PASSWORD` | Contraseña MQTT | `Noviembre0824@` | ✅ |
| `EMQX_TLS` | Usar TLS/SSL | `true` | ❌ |
| `MQTT_TOPIC` | Tópico a suscribirse | `fleet/+/telemetry` | ❌ |
| `MQTT_QOS` | Quality of Service (0-2) | `1` | ❌ |
| `MQTT_CLIENT_ID` | ID único del cliente | `somnoalert-backend-01` | ❌ |

#### Supabase (Backend)
| Variable | Descripción | Requerido |
|----------|-------------|-----------|
| `SUPABASE_URL` | URL del proyecto | ✅ |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave secreta para escritura | ✅ |

> ⚠️ **IMPORTANTE**: Nunca expongas `SUPABASE_SERVICE_ROLE_KEY` en frontend. Solo en backend.

### B. Estructura de Payload MQTT

La Raspberry envía JSON con estructura:

```json
{
  "v": "truck_042",
  "d": "driver_007",
  "ts": 1678886400,
  "session_id": "ses_123456",
  "score": {
    "fatigue_score": 42,
    "level": 2,
    "perclos": 0.35,
    "ear": 0.42,
    "mar": 0.65,
    "blinks_per_minute": 18,
    "yawns": 2,
    "reasons": ["high_perclos", "low_ear"]
  },
  "alerts": {
    "active": true,
    "level": 2,
    "reasons": ["PERCLOS > 50%"]
  },
  "emergency": {
    "emergencyflag": false,
    "emergencytype": null
  },
  "sys": {
    "fps": 12.3,
    "status": "online"
  }
}
```

### C. Tablas Supabase (esquema esperado)

Se crean automáticamente con `supabase_setup.sql`. Si no existen, ejecutar:

```sql
-- Ver supabase/migrations/20260305190300_*.sql
```

Tablas principales:

```
1. telemetry_raw
   ├─ id (UUID)
   ├─ vehicle_id (TEXT)
   ├─ driver_id (TEXT)
   ├─ session_id (UUID FK)
   ├─ raw_payload (JSONB) ← Guarda TODO el JSON
   ├─ topic (TEXT)
   └─ received_at (TIMESTAMP)

2. sessions
   ├─ id (UUID)
   ├─ vehicle_id (TEXT)
   ├─ driver_id (TEXT)
   ├─ started_at (TIMESTAMP)
   ├─ ended_at (TIMESTAMP, nullable)
   ├─ status (TEXT: active/closed)
   └─ updated_at (TIMESTAMP)

3. emergency_alerts
   ├─ id (UUID)
   ├─ session_id (UUID FK)
   ├─ alert_type (TEXT)
   ├─ drowsiness_score (DOUBLE)
   ├─ drowsiness_level (TEXT: LOW/MEDIUM/HIGH/CRITICAL)
   ├─ acknowledged (BOOLEAN)
   └─ created_at (TIMESTAMP)

4. events
   ├─ id (UUID)
   ├─ session_id (UUID FK)
   ├─ event_type (TEXT: high_fatigue, eyes_closed, etc)
   ├─ severity (TEXT: low/medium/high/critical)
   ├─ details (JSONB)
   └─ created_at (TIMESTAMP)

5. metrics_summary
   ├─ id (UUID)
   ├─ session_id (UUID FK)
   ├─ avg_ear (DOUBLE)
   ├─ avg_perclos (DOUBLE)
   ├─ total_blinks (INTEGER)
   ├─ total_yawns (INTEGER)
   ├─ max_drowsiness_score (DOUBLE)
   └─ created_at (TIMESTAMP)
```

---

## 🐳 Deployment Producción

### Opción 1: Docker Compose (Recomendado)

```bash
# Build y ejecutar todos los servicios
docker-compose up -d

# Ver logs
docker-compose logs -f mqtt-service

# Parar
docker-compose down
```

Servicios incluidos:
- ✅ Frontend React
- ✅ MQTT Bridge (WebSocket)
- ✅ MQTT Service (Backend)
- ✅ EMQX Broker (local, opcional)

### Opción 2: PM2 (Node.js)

```bash
# Instalar PM2
npm install -g pm2

# Crear ecosystem.config.js
cat > ecosystem.config.js << 'EOF'
module.exports = {
  apps: [
    {
      name: 'mqtt-service',
      script: './scripts/mqtt-supabase-service.mjs',
      instances: 1,
      exec_mode: 'cluster',
      env: {
        NODE_ENV: 'production'
      },
      error_file: './logs/err.log',
      out_file: './logs/out.log',
      merge_logs: true,
    }
  ]
};
EOF

# Iniciar
pm2 start ecosystem.config.js

# Monitoreo
pm2 monit
```

### Opción 3: Systemd (Linux/Mac)

```bash
# Crear servicio systemd
sudo tee /etc/systemd/system/somnoalert-mqtt.service > /dev/null << 'EOF'
[Unit]
Description=SomnoAlert MQTT to Supabase Service
After=network.target

[Service]
Type=simple
User=node
WorkingDirectory=/path/to/cyan-mqtt-eyes
ExecStart=/usr/bin/node scripts/mqtt-supabase-service.mjs
Restart=on-failure
RestartSec=5s
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

# Habilitar
sudo systemctl enable somnoalert-mqtt
sudo systemctl start somnoalert-mqtt

# Ver status
sudo systemctl status somnoalert-mqtt
sudo journalctl -u somnoalert-mqtt -f
```

---

## 🐛 Troubleshooting

### ❌ Error: "ECONNREFUSED - No se puede conectar a MQTT"

**Solución:**
1. Verificar que el broker MQTT esté activo
2. Validar host/puerto en .env
3. Si es cloud (EMQX), verificar TLS está habilitado
4. Probar conectividad: `telnet host port`

```bash
# Probar EMQX
telnet hbc0fc94.ala.us-east-1.emqxsl.com 8883
```

### ❌ Error: "SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not found"

**Solución:**
1. Copiar `.env.example` a `.env`
2. Llenar valores desde Supabase Dashboard
3. Reiniciar servicio

```bash
# En Supabase:
# 1. Ir a Settings → API
# 2. Copiar "Project URL" → SUPABASE_URL
# 3. Copiar "service_role" (secret) → SUPABASE_SERVICE_ROLE_KEY
```

### ❌ Error: "No se inserta nada en la base de datos"

**Debugging:**
1. Verificar permisos RLS en Supabase:
   ```sql
   -- Ver políticas RLS
   SELECT * FROM pg_policies WHERE tablename = 'telemetry_raw';
   ```

2. Habilitar logs en el servicio:
   ```bash
   NODE_ENV=debug node scripts/mqtt-supabase-service.mjs
   ```

3. Verificar que la Raspberry publica a MQTT:
   ```bash
   # En otra máquina, suscribirse
   mosquitto_sub -h broker.example.com -p 8883 -u user -P pass -t "fleet/+/telemetry"
   ```

### ⚠️ Error: "Reconexiones constantes"

**Causas:** QoS > 1, network inestable, broker overload

**Soluciones:**
1. Reducir QoS: `MQTT_QOS=0`
2. Aumentar `reconnectPeriod` en código
3. Verificar salud del broker EMQX

---

## 📊 Monitoreo

### A. Logs del Servicio

```bash
# Opción 1: Docker
docker-compose logs -f mqtt-service

# Opción 2: Direct
tail -f logs/mqtt-service.log

# Opción 3: PM2
pm2 logs mqtt-service
```

Red flags en logs:
- `❌ Error conectando a MQTT`
- `❌ Error guardando telemetría`
- `⚠️ Reconectando...` (frecuente)

### B. Dashboards

#### Supabase
```
https://app.supabase.com/project/xxxxx
├─ Editor SQL → Ver datos en tiempo real
├─ telemetry_raw → debug payload
├─ sessions → conductores activos
└─ emergency_alerts → alertas críticas
```

#### EMQX (si es local)
```
http://localhost:18083
└─ Dashboard → Connections, Messages, etc
```

### C. Health Check

```javascript
// Script para verificar salud
setInterval(async () => {
  console.log(`📊 Estado: 
    - Mensajes: ${messageCount}
    - Errores: ${errorCount}
    - Sesiones activas: ${activeSessions.size}
    - MQTT: ${mqttClient?.connected ? 'OK' : 'DOWN'}
  `);
}, 30000);
```

---

## 🎯 Checklist de Validación

- [ ] `.env` creado con credenciales correctas
- [ ] Supabase proyecto creado y tablas migradas
- [ ] MQTT broker accesible (prueba telnet/mosquitto)
- [ ] Servicio MQTT-Supabase iniciado sin errores
- [ ] Dashboard muestra "Conectado" en Settings → MQTT
- [ ] Supabase muestra datos en `telemetry_raw`
- [ ] Frontend actualiza en tiempo real (métricas/conductores)
- [ ] Alertas notificadas cuando fatiga > umbral
- [ ] Logs sin errores persistentes

---

## 📝 Notas Finales

- **Desarrollo**: Usar MQTT local (docker-compose) para tests
- **Producción**: Usar EMQX Cloud + Supabase Cloud
- **Backup**: Exportar datos de Supabase regularmente
- **Escalado**: Si > 100 vehículos, considerar Kafka/Redis para buffer
- **Security**: Rotar credenciales MQTT/Supabase periódicamente

---

**Versión**: 1.0.0  
**Última actualización**: 2026-03-19  
**Mantenedor**: SomnoAlert Team
