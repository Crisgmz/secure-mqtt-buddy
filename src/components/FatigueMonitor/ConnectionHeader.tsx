import { Wifi, WifiOff, Settings } from 'lucide-react';
import { ConnectionStatus } from '@/hooks/useMqtt';
import { Button } from '@/components/ui/button';

interface ConnectionHeaderProps {
  status: ConnectionStatus;
  lastUpdate: Date | null;
  onSettingsClick: () => void;
}

export function ConnectionHeader({ status, lastUpdate, onSettingsClick }: ConnectionHeaderProps) {
  const isConnected = status === 'connected';
  
  return (
    <header className="flex items-center justify-between mb-6">
      <h1 className="text-2xl font-bold tracking-tight">Monitor de Fatiga del Conductor</h1>
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          {isConnected ? (
            <Wifi className="w-4 h-4 text-success" />
          ) : (
            <WifiOff className="w-4 h-4 text-destructive" />
          )}
          <span className={`text-sm ${isConnected ? 'text-success' : 'text-destructive'}`}>
            {isConnected ? 'Connected' : 'Disconnected'}
          </span>
        </div>
        <div className="text-xs text-muted-foreground">
          Last Update: {lastUpdate ? lastUpdate.toLocaleTimeString('es-ES') : '-'}
        </div>
        <Button variant="ghost" size="icon" onClick={onSettingsClick}>
          <Settings className="w-5 h-5" />
        </Button>
      </div>
    </header>
  );
}
