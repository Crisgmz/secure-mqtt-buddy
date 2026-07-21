import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface KPICardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  trend?: number; // Positive = up, negative = down
  trendLabel?: string;
  icon?: React.ReactNode;
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info';
  layout?: 'vertical' | 'horizontal';
}

const getVariantColor = (variant: string) => {
  switch (variant) {
    case 'success':
      return 'bg-green-500/10 border-green-200';
    case 'warning':
      return 'bg-yellow-500/10 border-yellow-200';
    case 'danger':
      return 'bg-red-500/10 border-red-200';
    case 'info':
      return 'bg-blue-500/10 border-blue-200';
    default:
      return 'bg-muted/50 border-border';
  }
};

const getTrendColor = (trend?: number) => {
  if (!trend) return 'text-muted-foreground';
  return trend > 0 ? 'text-metric-danger' : 'text-metric-success';
};

const getTrendIcon = (trend?: number) => {
  if (!trend) return <Minus className="h-4 w-4" />;
  return trend > 0 ? (
    <TrendingUp className="h-4 w-4" />
  ) : (
    <TrendingDown className="h-4 w-4" />
  );
};

export const KPICard = ({
  title,
  value,
  subtitle,
  trend,
  trendLabel,
  icon,
  variant = 'default',
  layout = 'vertical',
}: KPICardProps) => {
  if (layout === 'horizontal') {
    return (
      <Card className={`${getVariantColor(variant)} p-4 border`}>
        <div className="flex items-center justify-between gap-4">
          <div className="flex-1">
            <p className="text-xs text-muted-foreground mb-1 font-medium">
              {title}
            </p>
            <div className="flex items-baseline gap-2">
              <p className="text-2xl font-bold text-foreground">{value}</p>
              {trend !== undefined && (
                <div className={`flex items-center gap-1 text-sm ${getTrendColor(trend)}`}>
                  {getTrendIcon(trend)}
                  <span>{Math.abs(trend)}%</span>
                </div>
              )}
            </div>
            {subtitle && (
              <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>
            )}
          </div>
          {icon && <div className="text-primary text-2xl">{icon}</div>}
        </div>
      </Card>
    );
  }

  return (
    <Card className={`${getVariantColor(variant)} p-6 border space-y-3`}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-muted-foreground font-medium">{title}</p>
        </div>
        {icon && <div className="text-primary text-lg">{icon}</div>}
      </div>

      <div className="space-y-2">
        <p className="text-3xl font-bold text-foreground">{value}</p>

        {trend !== undefined && (
          <div className={`flex items-center gap-1.5 text-sm ${getTrendColor(trend)}`}>
            {getTrendIcon(trend)}
            <span className="font-medium">
              {Math.abs(trend)}% {trend > 0 ? 'aumento' : 'disminución'}
            </span>
            {trendLabel && (
              <span className="text-muted-foreground ml-1">vs {trendLabel}</span>
            )}
          </div>
        )}

        {subtitle && (
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        )}
      </div>
    </Card>
  );
};

export const KPIGrid = ({ children }: { children: React.ReactNode }) => (
  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
    {children}
  </div>
);
