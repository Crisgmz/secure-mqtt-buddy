# Despliegue en Coolify

El sistema se despliega como **dos aplicaciones** en Coolify (el broker EMQX y Supabase ya
están en la nube; el `docker-compose.yml` del repo es solo para desarrollo local):

| App | Dockerfile | Puerto interno | Obligatoria |
|-----|-----------|----------------|-------------|
| Frontend (dashboard) | `Dockerfile` | 80 | Sí |
| MQTT WebSocket bridge | `Dockerfile.bridge` | 8787 | Sí (lo usa el FatigueMonitor) |
| MQTT→Supabase service | `Dockerfile.bridge` (comando custom) | — | No (opcional, duplica datos si la Raspberry ya escribe) |

## 1. Frontend

1. **New Resource → Public/Private Repository**, rama `main` (o la que corresponda).
2. Build Pack: **Dockerfile** (detecta el `Dockerfile` de la raíz automáticamente).
3. **Ports Exposes**: `80`.
4. Variables de entorno — marcarlas todas como **Build Variable** (se incrustan en el
   bundle durante `vite build`; cambiar una requiere redeploy):

   | Variable | Valor |
   |----------|-------|
   | `VITE_SUPABASE_URL` | `https://<proyecto>.supabase.co` |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | anon/publishable key de Supabase |
   | `VITE_MQTT_BRIDGE_URL` | `wss://<dominio-del-bridge>` (la URL pública de la app del paso 2) |
   | `VITE_EMQX_WSS_PORT` | `8084` (u omitir; es el default) |

5. Asignar dominio con HTTPS. Importante: si el frontend va por HTTPS, el bridge
   **debe** ir por `wss://` (no `ws://`), o el navegador bloqueará la conexión.

## 2. MQTT bridge

1. Nueva app sobre el mismo repo, Build Pack **Dockerfile**, y en
   *Dockerfile Location* poner `/Dockerfile.bridge`.
2. **Ports Exposes**: `8787`.
3. Variables de entorno (runtime, no build): `MQTT_BRIDGE_PORT=8787` (opcional, es el default).
4. Asignar dominio con HTTPS (Coolify/Traefik hace el upgrade a WSS automáticamente;
   los WebSockets funcionan sin config extra).
5. Usar ese dominio como `VITE_MQTT_BRIDGE_URL` en el frontend (`wss://...`) y redeployar
   el frontend.

Nota: el bridge no lleva credenciales; el navegador le envía host/usuario/contraseña
del broker al conectar y el bridge abre la conexión `mqtts://` hacia EMQX.

## 3. (Opcional) Servicio MQTT→Supabase

Solo si se necesita como respaldo cuando la Raspberry no puede escribir en Supabase
(correrlo junto a la Raspberry duplica filas).

1. Nueva app, mismo repo, Dockerfile Location `/Dockerfile.bridge`.
2. En **Custom Start Command**: `node scripts/mqtt-supabase-service.mjs`.
3. No expone puertos.
4. Variables de entorno (runtime):
   `EMQX_HOST`, `EMQX_PORT` (8883), `EMQX_USERNAME`, `EMQX_PASSWORD`, `EMQX_TLS=true`,
   `MQTT_TOPIC`, `MQTT_QOS=1`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
   (⚠️ service role, nunca exponerla en el frontend).

## Verificación local antes de subir

```bash
docker build -t somnoalert-front \
  --build-arg VITE_SUPABASE_URL=... \
  --build-arg VITE_SUPABASE_PUBLISHABLE_KEY=... \
  --build-arg VITE_MQTT_BRIDGE_URL=ws://localhost:8787 .
docker run --rm -p 3000:80 somnoalert-front   # http://localhost:3000

docker build -t somnoalert-bridge -f Dockerfile.bridge .
docker run --rm -p 8787:8787 somnoalert-bridge
```
