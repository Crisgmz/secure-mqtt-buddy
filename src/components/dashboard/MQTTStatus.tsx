import { useEffect, useState } from 'react';
import { Wifi, WifiOff, Cloud, Activity } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

interface MQTTStatusProps {
  isConnected?: boolean;
  /** Momento (Date.now()) en que se conecto; el uptime se calcula desde aqui. */
  connectedSince?: number | null;
  lastMessage?: string;
  broker?: string;
}

export const MQTTStatus = ({
  isConnected = false,
  connectedSince = null,
  lastMessage,
  broker = 'EMQX Cloud',
}: MQTTStatusProps) => {
  const [uptime, setUptime] = useState('0s');
  const [messageCount] = useState(0);

  useEffect(() => {
    if (!isConnected || !connectedSince) {
      setUptime('0s');
      return;
    }

    const tick = () => {
      const seconds = Math.max(0, Math.floor((Date.now() - connectedSince) / 1000));
      if (seconds < 60) setUptime(`${seconds}s`);
      else if (seconds < 3600) setUptime(`${Math.floor(seconds / 60)}m`);
      else setUptime(`${Math.floor(seconds / 3600)}h`);
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [isConnected, connectedSince]);

  return (
    <div className="bg-card border border-border rounded-lg p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold text-foreground flex items-center gap-2">
          <Cloud className="h-4 w-4 text-primary" />
          Estado MQTT
        </h3>
        <Badge
          className={`gap-2 ${
            isConnected
              ? 'bg-green-500/10 text-green-700 border-green-200'
              : 'bg-red-500/10 text-red-700 border-red-200'
          } border`}
        >
          {isConnected ? (
            <>
              <Wifi className="h-3 w-3" />
              Conectado
            </>
          ) : (
            <>
              <WifiOff className="h-3 w-3" />
              Desconectado
            </>
          )}
        </Badge>
      </div>

      <div className="grid grid-cols-3 gap-3 text-sm">
        <div>
          <p className="text-xs text-muted-foreground mb-1">Broker</p>
          <p className="font-mono text-sm text-foreground truncate">{broker}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground mb-1">Conectado</p>
          <p className="font-mono text-sm text-foreground">{uptime}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground mb-1">Mensajes</p>
          <p className="font-mono text-sm text-foreground">{messageCount}</p>
        </div>
      </div>

      {isConnected && (
        <div className="flex items-center gap-2 text-xs text-metric-success">
          <Activity className="h-3 w-3 animate-pulse" />
          Recibiendo datos en tiempo real
        </div>
      )}

      {lastMessage && (
        <div className="text-xs text-muted-foreground">
          Última telemetría: {new Date(lastMessage).toLocaleString('es-DO')}
        </div>
      )}
    </div>
  );
};
