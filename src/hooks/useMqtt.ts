import { useState, useCallback, useRef, useEffect } from 'react';
import mqtt, { MqttClient } from 'mqtt';

export interface MqttMessage {
  id: string;
  topic: string;
  payload: string;
  timestamp: Date;
  qos: number;
}

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

interface UseMqttReturn {
  status: ConnectionStatus;
  messages: MqttMessage[];
  subscribedTopics: string[];
  error: string | null;
  connect: (config: MqttConfig) => void;
  disconnect: () => void;
  subscribe: (topic: string) => void;
  unsubscribe: (topic: string) => void;
  clearMessages: () => void;
}

export interface MqttConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  clientId?: string;
  topic?: string;
  transport?: 'websockets';
  tls?: boolean;
  wsPath?: string;
  qos?: number;
}

export function useMqtt(): UseMqttReturn {
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [messages, setMessages] = useState<MqttMessage[]>([]);
  const [subscribedTopics, setSubscribedTopics] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const clientRef = useRef<MqttClient | null>(null);
  const subscribedTopicsRef = useRef<string[]>([]);

  useEffect(() => {
    subscribedTopicsRef.current = subscribedTopics;
  }, [subscribedTopics]);

  const connect = useCallback((config: MqttConfig) => {
    if (clientRef.current) {
      clientRef.current.end();
    }

    setStatus('connecting');
    setError(null);

    const clientId = config.clientId || `mqtt_client_${Math.random().toString(16).substring(2, 10)}`;
    const tls = config.tls ?? true;
    const protocol = tls ? 'wss' : 'ws';
    const wsPath = config.wsPath?.trim() ? config.wsPath.trim() : '/mqtt';
    const normalizedWsPath = wsPath.startsWith('/') ? wsPath : `/${wsPath}`;
    const url = `${protocol}://${config.host}:${config.port}${normalizedWsPath}`;
    const connectionTopic = config.topic?.trim();
    const qos = config.qos ?? 1;

    const client = mqtt.connect(url, {
      clientId,
      username: config.username,
      password: config.password,
      protocol,
      reconnectPeriod: 5000,
      connectTimeout: 10000,
    });

    client.on('connect', () => {
      setStatus('connected');
      setError(null);
      const topicsToSubscribe = Array.from(
        new Set([...subscribedTopicsRef.current, ...(connectionTopic ? [connectionTopic] : [])]),
      );
      topicsToSubscribe.forEach((topic) => {
        client.subscribe(topic, { qos });
      });
      if (connectionTopic) {
        setSubscribedTopics((prev) =>
          prev.includes(connectionTopic) ? prev : [...prev, connectionTopic],
        );
      }
    });

    client.on('error', (err) => {
      setError(err.message);
      setStatus('error');
    });

    client.on('close', () => {
      setStatus((currentStatus) => (currentStatus === 'error' ? currentStatus : 'disconnected'));
    });

    client.on('message', (topic, payload, packet) => {
      const newMessage: MqttMessage = {
        id: `${Date.now()}-${Math.random().toString(36).substring(7)}`,
        topic,
        payload: payload.toString(),
        timestamp: new Date(),
        qos: packet.qos,
      };
      setMessages(prev => [newMessage, ...prev].slice(0, 100));
    });

    clientRef.current = client;
  }, []);

  const disconnect = useCallback(() => {
    if (clientRef.current) {
      clientRef.current.end();
      clientRef.current = null;
    }
    setStatus('disconnected');
    setError(null);
  }, []);

  const subscribe = useCallback((topic: string) => {
    if (!topic.trim()) return;
    
    if (clientRef.current && clientRef.current.connected) {
      clientRef.current.subscribe(topic, { qos: 1 }, (err) => {
        if (!err) {
          setSubscribedTopics(prev => 
            prev.includes(topic) ? prev : [...prev, topic]
          );
        }
      });
    } else {
      setSubscribedTopics(prev => 
        prev.includes(topic) ? prev : [...prev, topic]
      );
    }
  }, []);

  const unsubscribe = useCallback((topic: string) => {
    if (clientRef.current && clientRef.current.connected) {
      clientRef.current.unsubscribe(topic);
    }
    setSubscribedTopics(prev => prev.filter(t => t !== topic));
  }, []);

  const clearMessages = useCallback(() => {
    setMessages([]);
  }, []);

  useEffect(() => {
    return () => {
      if (clientRef.current) {
        clientRef.current.end();
      }
    };
  }, []);

  return {
    status,
    messages,
    subscribedTopics,
    error,
    connect,
    disconnect,
    subscribe,
    unsubscribe,
    clearMessages,
  };
}
