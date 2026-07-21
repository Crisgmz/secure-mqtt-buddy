import { useEffect, useState } from 'react';
import { Wifi, WifiOff, Cloud, Activity, Settings } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { MQTTConfigPanel, MQTTConfig } from './MQTTConfigPanel';

interface MQTTStatusProps {
  isConnected?: boolean;
  lastMessage?: string;
  broker?: string;
  onConfigChange?: (config: MQTTConfig) => void;
}

export const MQTTStatus = ({
  isConnected = false,
  lastMessage,
  broker = 'EMQX Cloud',
  onConfigChange,
}: MQTTStatusProps) => {
  const [uptime, setUptime] = useState('0s');
  const [messageCount, setMessageCount] = useState(0);

  useEffect(() => {
    let interval: NodeJS.Timeout;

    if (isConnected) {
      interval = setInterval(() => {
        setUptime((prev) => {
          const match = prev.match(/(\d+)([smh])/);
          if (!match) return 'connected';

          let [, num, unit] = match;
          let seconds = parseInt(num);

          if (unit === 'm') seconds *= 60;
          if (unit === 'h') seconds *= 3600;

          seconds++;

          if (seconds < 60) return `${seconds}s`;
          if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
          return `${Math.floor(seconds / 3600)}h`;
        });
      }, 1000);
    }

    return () => clearInterval(interval);
  }, [isConnected]);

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

      <div className="pt-2 border-t border-border">
        <MQTTConfigPanel
          isConnected={isConnected}
          onConnect={onConfigChange}
        />
      </div>
    </div>
  );
};
