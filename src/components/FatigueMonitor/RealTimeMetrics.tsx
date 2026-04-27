interface RealTimeMetricsProps {
  ear: number;
  mar: number;
  perclos: number;
  blinksPerMin: number;
  pitch: number;
  yaw: number;
  roll: number;
}

interface MetricItemProps {
  label: string;
  value: string;
  color?: string;
}

function MetricItem({ label, value, color = 'text-primary' }: MetricItemProps) {
  return (
    <div>
      <span className="text-xs text-muted-foreground uppercase tracking-wider">{label}</span>
      <p className={`text-xl font-bold font-mono ${color}`}>{value}</p>
    </div>
  );
}

export function RealTimeMetrics({ ear, mar, perclos, blinksPerMin, pitch, yaw, roll }: RealTimeMetricsProps) {
  const perclosColor = perclos >= 35 ? 'text-destructive' : perclos >= 25 ? 'text-warning' : 'text-success';
  
  return (
    <div className="bg-card rounded-xl p-4 border border-border">
      <h3 className="text-lg font-semibold mb-4">Métricas en Tiempo Real</h3>
      <div className="grid grid-cols-3 gap-4">
        <MetricItem label="EAR" value={ear.toFixed(3)} />
        <MetricItem label="MAR" value={mar.toFixed(3)} />
        <MetricItem label="PERCLOS" value={`${perclos.toFixed(1)}%`} color={perclosColor} />
        <MetricItem label="Parpadeos/min" value={blinksPerMin.toFixed(1)} />
        <MetricItem label="Pitch" value={pitch.toFixed(1)} />
        <MetricItem label="Yaw/Roll" value={`${yaw.toFixed(1)} / ${roll.toFixed(1)}`} />
      </div>
    </div>
  );
}
