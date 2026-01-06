import { LucideIcon } from 'lucide-react';

interface MetricCardProps {
  icon: LucideIcon;
  value: number;
  label: string;
  color: string;
}

export function MetricCard({ icon: Icon, value, label, color }: MetricCardProps) {
  return (
    <div className="bg-card rounded-xl p-6 border border-border flex flex-col items-center justify-center min-h-[140px]">
      <Icon className={`w-8 h-8 mb-2 ${color}`} />
      <span className={`text-3xl font-bold font-mono ${color}`}>{value}</span>
      <span className="text-sm text-muted-foreground mt-1">{label}</span>
    </div>
  );
}
