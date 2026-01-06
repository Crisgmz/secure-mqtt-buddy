import { Wifi, WifiOff, Loader2, AlertCircle } from 'lucide-react';
import type { ConnectionStatus as StatusType } from '@/hooks/useMqtt';
import { cn } from '@/lib/utils';

interface ConnectionStatusProps {
  status: StatusType;
  className?: string;
}

const statusConfig = {
  disconnected: {
    icon: WifiOff,
    label: 'Desconectado',
    color: 'text-muted-foreground',
    bgColor: 'bg-muted',
  },
  connecting: {
    icon: Loader2,
    label: 'Conectando...',
    color: 'text-warning',
    bgColor: 'bg-warning/20',
  },
  connected: {
    icon: Wifi,
    label: 'Conectado',
    color: 'text-success',
    bgColor: 'bg-success/20',
  },
  error: {
    icon: AlertCircle,
    label: 'Error',
    color: 'text-destructive',
    bgColor: 'bg-destructive/20',
  },
};

export function ConnectionStatus({ status, className }: ConnectionStatusProps) {
  const config = statusConfig[status];
  const Icon = config.icon;

  return (
    <div
      className={cn(
        'inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium transition-all duration-300',
        config.bgColor,
        config.color,
        status === 'connected' && 'animate-pulse-glow',
        className
      )}
    >
      <Icon
        className={cn(
          'w-4 h-4',
          status === 'connecting' && 'animate-spin'
        )}
      />
      <span>{config.label}</span>
    </div>
  );
}
