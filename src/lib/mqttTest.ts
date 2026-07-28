import mqtt from 'mqtt';

// Mismo mapeo que el MqttContext: el navegador solo puede WSS (no los puertos
// TLS nativos 8883/8884). En EMQX el WSS es el 8084.
const WSS_PORT = import.meta.env.VITE_EMQX_WSS_PORT || '8084';

function toBrowserWssPort(port: string): string {
  if (!port || port === '8883' || port === '8884' || port === '1883') return WSS_PORT;
  return port;
}

export interface MqttTestConfig {
  host: string;
  port: string;
  username: string;
  password: string;
}

export interface MqttTestResult {
  ok: boolean;
  message: string;
}

/**
 * Prueba una conexión MQTT (WSS) con la configuración dada. No deja la conexión
 * abierta: se conecta, reporta el resultado y cierra.
 */
export function testMqttConnection(config: MqttTestConfig): Promise<MqttTestResult> {
  return new Promise((resolve) => {
    const { host, username, password } = config;
    if (!host) {
      resolve({ ok: false, message: 'Falta el host del broker.' });
      return;
    }

    const wsPort = toBrowserWssPort(config.port);
    const url = `wss://${host}:${wsPort}/mqtt`;
    let done = false;

    const client = mqtt.connect(url, {
      username,
      password,
      protocol: 'wss',
      reconnectPeriod: 0,
      connectTimeout: 8000,
    });

    const finish = (result: MqttTestResult) => {
      if (done) return;
      done = true;
      try {
        client.end(true);
      } catch {
        /* ignore */
      }
      resolve(result);
    };

    client.on('connect', () => finish({ ok: true, message: `Conexión exitosa (wss://${host}:${wsPort}/mqtt).` }));
    client.on('error', (e) => finish({ ok: false, message: e?.message || 'No se pudo conectar al broker.' }));
    client.on('close', () => finish({ ok: false, message: 'La conexión se cerró antes de establecerse.' }));

    // Respaldo por si ningún evento se dispara.
    window.setTimeout(() => finish({ ok: false, message: 'Tiempo de espera agotado: el broker no respondió.' }), 9000);
  });
}
