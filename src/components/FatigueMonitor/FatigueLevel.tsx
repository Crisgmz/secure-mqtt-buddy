import { Progress } from '@/components/ui/progress';

interface FatigueLevelProps {
  level: number;
}

const getStatus = (level: number) => {
  if (level < 20) return { label: 'NIVEL 0 - NORMAL', color: 'bg-success' };
  if (level < 40) return { label: 'NIVEL 1 - FATIGA', color: 'bg-warning' };
  if (level < 60) return { label: 'NIVEL 2 - SOMNOLENCIA', color: 'bg-warning' };
  if (level < 80) return { label: 'NIVEL 3 - CRITICO', color: 'bg-destructive' };
  return { label: 'NIVEL 4 - EMERGENCIA', color: 'bg-destructive' };
};

export function FatigueLevel({ level }: FatigueLevelProps) {
  const status = getStatus(level);
  
  return (
    <div className="bg-card rounded-xl p-4 border border-border">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-lg font-semibold">Nivel de Fatiga</h3>
        <span className="text-2xl font-bold font-mono">{level.toFixed(1)}%</span>
      </div>
      <div className="relative h-8 rounded-lg overflow-hidden bg-secondary">
        <div 
          className={`absolute inset-y-0 left-0 ${status.color} transition-all duration-500`}
          style={{ width: `${Math.min(level, 100)}%` }}
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-sm font-bold text-foreground drop-shadow-md">
            {status.label}
          </span>
        </div>
      </div>
    </div>
  );
}
