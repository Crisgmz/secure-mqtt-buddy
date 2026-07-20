/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_EMQX_HOST?: string;
  readonly VITE_EMQX_PORT?: string;
  readonly VITE_EMQX_USERNAME?: string;
  readonly VITE_EMQX_PASSWORD?: string;
  readonly VITE_EMQX_TLS?: string;
  readonly VITE_MQTT_TRANSPORT?: string;
  readonly VITE_MQTT_WS_PATH?: string;
  readonly VITE_MQTT_SUBSCRIBE_TOPIC?: string;
  readonly VITE_MQTT_QOS?: string;
  readonly VITE_MQTT_CLIENT_ID?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_SUPABASE_SCHEMA?: string;
  readonly VITE_ADMIN_PASSWORD?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
