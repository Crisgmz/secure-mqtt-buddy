# SomnoAlert Admin Panel

Panel administrativo web para SomnoAlert con dos fuentes de datos:

- MQTT WebSocket/TLS para monitoreo en tiempo real.
- Supabase/Postgres para historial operativo, sesiones, alertas y analitica.

## Lo que hace esta version

- Elimina el seeded mock y el estado persistido de demo anterior.
- Lee telemetria real con el payload actual de SomnoAlert.
- Respeta `WebSockets + TLS + wsPath` para EMQX.
- Calcula online/offline por `ts < 20s`.
- Consolida monitoreo en vivo, feed de alertas, sesiones y perfilado de conductores.
- Consulta `telemetry_raw`, `sessions`, `events`, `emergency_alerts` y `metrics_summary` por REST desde Supabase.

## Variables de entorno

Copia `.env.example` a tu archivo local de entorno y completa los valores:

```bash
cp .env.example .env.local
```

Variables esperadas:

```env
VITE_EMQX_HOST=hbc0fc94.ala.us-east-1.emqxsl.com
VITE_EMQX_PORT=8084
VITE_EMQX_USERNAME=<usuario>
VITE_EMQX_PASSWORD=<password>
VITE_EMQX_TLS=true
VITE_MQTT_TRANSPORT=websockets
VITE_MQTT_WS_PATH=/mqtt
VITE_MQTT_SUBSCRIBE_TOPIC=test/connection
VITE_MQTT_QOS=1
VITE_MQTT_CLIENT_ID=somnoalert-admin-web-01

VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key>
VITE_SUPABASE_SCHEMA=public
```

Importante:

- No pongas `SUPABASE_SERVICE_ROLE_KEY` en este frontend.
- No expongas credenciales MQTT administrativas en un despliegue publico sin controles adicionales.
- Si Supabase responde `200` pero devuelve `[]` en todas las tablas, casi siempre significa una de estas dos cosas:
  1. La app apunta a otro proyecto distinto al que recibe las inserciones.
  2. El rol `anon` no tiene policies `SELECT` sobre las tablas historicas.
- Hay un script listo en [supabase/historical_read_access.sql](/Users/cristiangomez/dev/secure-mqtt-buddy/supabase/historical_read_access.sql:1) para habilitar lectura historica desde este frontend usando `VITE_SUPABASE_ANON_KEY`.

## Desarrollo

```bash
npm install
npm run dev
```

## Validacion

```bash
npm run lint
npm run build
```

Hoy el proyecto valida con:

- `npm run build` exitoso.
- `npm run lint` sin errores; quedan advertencias heredadas del scaffold de componentes `ui/*` sobre Fast Refresh.

## Siguiente paso recomendado

Para produccion, mantengan este panel leyendo historico con `VITE_SUPABASE_ANON_KEY` y evalúen mover la suscripcion MQTT a un backend administrativo seguro si no quieren exponer credenciales de broker al navegador.
