import mqtt from 'mqtt';
import { WebSocketServer } from 'ws';

const BRIDGE_PORT = Number(process.env.MQTT_BRIDGE_PORT || 8787);

const safeSend = (ws, message) => {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(message));
  }
};

const wss = new WebSocketServer({ port: BRIDGE_PORT });

wss.on('listening', () => {
  console.log(`[mqtt-bridge] listening on ws://localhost:${BRIDGE_PORT}`);
});

wss.on('connection', (ws) => {
  let mqttClient = null;

  const closeMqtt = () => {
    if (mqttClient) {
      mqttClient.end(true);
      mqttClient = null;
    }
  };

  ws.on('message', (raw) => {
    let parsed;
    try {
      parsed = JSON.parse(raw.toString());
    } catch {
      safeSend(ws, { type: 'error', message: 'Invalid JSON message.' });
      return;
    }

    if (parsed.type === 'disconnect') {
      closeMqtt();
      safeSend(ws, { type: 'status', status: 'disconnected' });
      return;
    }

    if (parsed.type !== 'connect') {
      safeSend(ws, { type: 'error', message: 'Unknown message type.' });
      return;
    }

    const { host, port, username, password, topic } = parsed;
    if (!host || !port || !topic) {
      safeSend(ws, { type: 'error', message: 'host, port and topic are required.' });
      return;
    }

    closeMqtt();

    const mqttUrl = `mqtts://${host}:${port}`;

    mqttClient = mqtt.connect(mqttUrl, {
      username,
      password,
      protocol: 'mqtts',
      reconnectPeriod: 5000,
      connectTimeout: 10000,
    });

    mqttClient.on('connect', () => {
      safeSend(ws, { type: 'status', status: 'connected' });
      mqttClient?.subscribe(topic, (err) => {
        if (err) {
          safeSend(ws, { type: 'error', message: `Subscribe error: ${err.message}` });
        }
      });
    });

    mqttClient.on('message', (receivedTopic, payload) => {
      safeSend(ws, {
        type: 'message',
        topic: receivedTopic,
        payload: payload.toString(),
      });
    });

    mqttClient.on('error', (err) => {
      safeSend(ws, { type: 'error', message: err.message });
    });

    mqttClient.on('close', () => {
      safeSend(ws, { type: 'status', status: 'disconnected' });
    });
  });

  ws.on('close', () => {
    closeMqtt();
  });

  ws.on('error', () => {
    closeMqtt();
  });
});
