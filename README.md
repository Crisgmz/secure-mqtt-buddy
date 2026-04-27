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
VITE_MQTT_SUBSCRIBE_TOPIC=fleet/+/telemetry
VITE_MQTT_QOS=1
VITE_MQTT_CLIENT_ID=somnoalert-admin-web-01

VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key>
VITE_SUPABASE_SCHEMA=public
```

Importante:

- No pongas `SUPABASE_SERVICE_ROLE_KEY` en este frontend.
- No expongas credenciales MQTT administrativas en un despliegue publico sin controles adicionales.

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
