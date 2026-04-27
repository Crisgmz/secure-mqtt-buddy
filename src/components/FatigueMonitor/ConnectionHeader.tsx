import { Wifi, WifiOff, Settings, Loader2 } from 'lucide-react';
import { ConnectionStatus } from '@/hooks/useMqtt';
import { Button } from '@/components/ui/button';

interface ConnectionHeaderProps {
  status: ConnectionStatus;
  lastUpdate: Date | null;
  onSettingsClick: () => void;
  onConnectClick: () => void;
}

export function ConnectionHeader({ status, lastUpdate, onSettingsClick, onConnectClick }: ConnectionHeaderProps) {
  const isConnected = status === 'connected';
  const isConnecting = status === 'connecting';
  
  return (
    <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
      <h1 className="text-2xl font-bold tracking-tight">Monitor de Fatiga del Conductor</h1>
      <div className="flex items-center gap-3">
        <Button 
          onClick={onConnectClick}
          disabled={isConnecting}
          variant={isConnected ? "destructive" : "default"}
          className="min-w-[120px]"
        >
          {isConnecting ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Conectando...
            </>
          ) : isConnected ? (
            <>
              <WifiOff className="w-4 h-4 mr-2" />
              Desconectar
            </>
          ) : (
            <>
              <Wifi className="w-4 h-4 mr-2" />
              Conectar
            </>
          )}
        </Button>
        <div className="flex items-center gap-2">
          {isConnected ? (
            <span className="flex items-center gap-1 text-xs text-success">
              <span className="w-2 h-2 rounded-full bg-success animate-pulse" />
              Conectado
            </span>
          ) : (
            <span className="flex items-center gap-1 text-xs text-destructive">
              <span className="w-2 h-2 rounded-full bg-destructive" />
              Desconectado
            </span>
          )}
        </div>
        <div className="text-xs text-muted-foreground hidden sm:block">
          Ultima actualizacion: {lastUpdate ? lastUpdate.toLocaleTimeString('es-ES') : '-'}
        </div>
        <Button variant="ghost" size="icon" onClick={onSettingsClick}>
          <Settings className="w-5 h-5" />
        </Button>
      </div>
    </header>
  );
}
