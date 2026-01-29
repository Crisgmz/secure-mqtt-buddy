import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
    topic: defaultConfig?.topic || '',
  });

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
          Configuración de Conexión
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
                placeholder="broker.emqx.io"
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
                placeholder="username"
                disabled={isConnected}
                className="font-mono text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password" className="text-sm text-muted-foreground">
                ContraseÃ±a
              </Label>
              <Input
                id="password"
                type="password"
                value={config.password}
                onChange={(e) => setConfig({ ...config, password: e.target.value })}
                placeholder="â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢"
                disabled={isConnected}
                className="font-mono text-sm"
              />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="topic" className="text-sm text-muted-foreground">
                Topic
              </Label>
              <Input
                id="topic"
                value={config.topic ?? ''}
                onChange={(e) => setConfig({ ...config, topic: e.target.value })}
                placeholder="fatigue/#"
                disabled={isConnected}
                className="font-mono text-sm"
              />
            </div>
          </div>
          <Button
            type="submit"
            className={isConnected ? 'w-full bg-destructive hover:bg-destructive/90' : 'w-full gradient-primary hover:opacity-90'}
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
