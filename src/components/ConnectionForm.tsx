import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Settings, Power, PowerOff } from 'lucide-react';
import type { MqttConfig, ConnectionStatus } from '@/hooks/useMqtt';

interface ConnectionFormProps {
  status: ConnectionStatus;
  onConnect: (config: MqttConfig) => void;
  onDisconnect: () => void;
  defaultConfig?: Partial<MqttConfig>;
}

export function ConnectionForm({
  status,
  onConnect,
  onDisconnect,
  defaultConfig,
}: ConnectionFormProps) {
  const [config, setConfig] = useState<MqttConfig>({
    host: defaultConfig?.host || '',
    port: defaultConfig?.port || 8084,
    username: defaultConfig?.username || '',
    password: defaultConfig?.password || '',
    clientId: defaultConfig?.clientId || '',
    topic: defaultConfig?.topic || '',
    transport: 'websockets',
    tls: defaultConfig?.tls ?? true,
    wsPath: defaultConfig?.wsPath || '/mqtt',
    qos: defaultConfig?.qos ?? 1,
  });

  useEffect(() => {
    setConfig({
      host: defaultConfig?.host || '',
      port: defaultConfig?.port || 8084,
      username: defaultConfig?.username || '',
      password: defaultConfig?.password || '',
      clientId: defaultConfig?.clientId || '',
      topic: defaultConfig?.topic || '',
      transport: 'websockets',
      tls: defaultConfig?.tls ?? true,
      wsPath: defaultConfig?.wsPath || '/mqtt',
      qos: defaultConfig?.qos ?? 1,
    });
  }, [
    defaultConfig?.clientId,
    defaultConfig?.host,
    defaultConfig?.password,
    defaultConfig?.port,
    defaultConfig?.qos,
    defaultConfig?.tls,
    defaultConfig?.topic,
    defaultConfig?.username,
    defaultConfig?.wsPath,
  ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (status === 'connected' || status === 'connecting') {
      onDisconnect();
    } else {
      onConnect(config);
    }
  };

  const isConnected = status === 'connected' || status === 'connecting';

  return (
    <Card className="gradient-card border-border/50">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2 text-lg font-semibold">
          <Settings className="w-5 h-5 text-primary" />
          Configuracion de conexion
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="host" className="text-sm text-muted-foreground">
                Host
              </Label>
              <Input
                id="host"
                value={config.host}
                onChange={(e) => setConfig({ ...config, host: e.target.value })}
                placeholder="hbc0fc94.ala.us-east-1.emqxsl.com"
                disabled={isConnected}
                className="font-mono text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="port" className="text-sm text-muted-foreground">
                Puerto WebSocket
              </Label>
              <Input
                id="port"
                type="number"
                value={config.port}
                onChange={(e) => setConfig({ ...config, port: parseInt(e.target.value) })}
                placeholder="8084"
                disabled={isConnected}
                className="font-mono text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="username" className="text-sm text-muted-foreground">
                Usuario
              </Label>
              <Input
                id="username"
                value={config.username}
                onChange={(e) => setConfig({ ...config, username: e.target.value })}
                placeholder="Cristian"
                disabled={isConnected}
                className="font-mono text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password" className="text-sm text-muted-foreground">
                Contrasena
              </Label>
              <Input
                id="password"
                type="password"
                value={config.password}
                onChange={(e) => setConfig({ ...config, password: e.target.value })}
                placeholder="Noviembre0824@"
                disabled={isConnected}
                className="font-mono text-sm"
              />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="topic" className="text-sm text-muted-foreground">
                Tema MQTT
              </Label>
              <Input
                id="topic"
                value={config.topic ?? ''}
                onChange={(e) => setConfig({ ...config, topic: e.target.value })}
                placeholder="fleet/+/telemetry"
                disabled={isConnected}
                className="font-mono text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="clientId" className="text-sm text-muted-foreground">
                ID de cliente
              </Label>
              <Input
                id="clientId"
                value={config.clientId ?? ''}
                onChange={(e) => setConfig({ ...config, clientId: e.target.value })}
                placeholder="somnoalert-admin-web-01"
                disabled={isConnected}
                className="font-mono text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="wsPath" className="text-sm text-muted-foreground">
                Ruta WebSocket
              </Label>
              <Input
                id="wsPath"
                value={config.wsPath ?? '/mqtt'}
                onChange={(e) => setConfig({ ...config, wsPath: e.target.value })}
                placeholder="/mqtt"
                disabled={isConnected}
                className="font-mono text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="qos" className="text-sm text-muted-foreground">
                QoS
              </Label>
              <Input
                id="qos"
                type="number"
                min={0}
                max={2}
                value={config.qos ?? 1}
                onChange={(e) => setConfig({ ...config, qos: Number(e.target.value) || 0 })}
                disabled={isConnected}
                className="font-mono text-sm"
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-4 py-3">
              <div className="space-y-1">
                <p className="text-sm font-medium">TLS habilitado</p>
                <p className="text-xs text-muted-foreground">Usa `wss://` para EMQX Cloud.</p>
              </div>
              <Switch
                checked={config.tls ?? true}
                onCheckedChange={(checked) => setConfig({ ...config, tls: checked })}
                disabled={isConnected}
              />
            </div>
          </div>
          <Button
            type="submit"
            className={isConnected ? 'w-full bg-destructive hover:bg-destructive/90' : 'w-full gradient-primary hover:opacity-90'}
            disabled={!config.host.trim() || !config.topic?.trim()}
          >
            {isConnected ? (
              <>
                <PowerOff className="w-4 h-4 mr-2" />
                Desconectar
              </>
            ) : (
              <>
                <Power className="w-4 h-4 mr-2" />
                Conectar
              </>
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
