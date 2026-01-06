import { AlertTriangle } from 'lucide-react';

interface PerclosAlertProps {
  perclos: number;
  show: boolean;
}

export function PerclosAlert({ perclos, show }: PerclosAlertProps) {
  if (!show) return null;
  
  return (
    <div className="bg-destructive/20 border border-destructive rounded-lg px-4 py-2 flex items-center gap-2 animate-pulse">
      <AlertTriangle className="w-5 h-5 text-destructive" />
      <span className="text-destructive font-medium">
        PERCLOS crítico: {perclos.toFixed(1)}% tiempo con ojos cerrados
      </span>
    </div>
  );
}
