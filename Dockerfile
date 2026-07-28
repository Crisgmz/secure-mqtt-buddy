# ============================================================
# Frontend (React/Vite) — imagen de producción para Coolify
# ============================================================
# Las variables VITE_* se incrustan en el bundle EN BUILD TIME.
# En Coolify: declararlas como "Build Variable" para que lleguen
# como --build-arg.
# ============================================================

FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html vite.config.ts tsconfig.json tsconfig.app.json tsconfig.node.json postcss.config.js tailwind.config.ts components.json ./
COPY public public
COPY src src

ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ARG VITE_MQTT_BRIDGE_URL
ARG VITE_EMQX_WSS_PORT

ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL \
    VITE_SUPABASE_PUBLISHABLE_KEY=$VITE_SUPABASE_PUBLISHABLE_KEY \
    VITE_MQTT_BRIDGE_URL=$VITE_MQTT_BRIDGE_URL \
    VITE_EMQX_WSS_PORT=$VITE_EMQX_WSS_PORT

RUN npm run build

# ------------------------------------------------------------
FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null 2>&1 || exit 1
