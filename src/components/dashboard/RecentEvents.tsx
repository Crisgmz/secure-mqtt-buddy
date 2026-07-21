import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Bell, RefreshCw, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ListSkeleton } from './Skeletons';
import { paramLabel, LEVEL_LABELS } from '@/lib/labels';

interface EventRecord {
  id: string;
  event_type: string;
  severity_level: number | null;
  param_id: string | null;
  fatigue_score: number | null;
  payload: any;
  ts: string;
  session_id: string | null;
}

const getSeverityColor = (level: number | null) => {
  if (level === null) return 'bg-blue-500/10 text-blue-700 border-blue-200';
  if (level >= 3) return 'bg-red-500/10 text-red-700 border-red-200';
  if (level >= 2) return 'bg-orange-500/10 text-orange-700 border-orange-200';
  if (level >= 1) return 'bg-yellow-500/10 text-yellow-700 border-yellow-200';
  return 'bg-blue-500/10 text-blue-700 border-blue-200';
};

const formatTime = (timestamp: string) => {
  const now = new Date();
  const date = new Date(timestamp);
  const diff = now.getTime() - date.getTime();

  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return 'Justo ahora';
  if (minutes < 60) return `Hace ${minutes}m`;
  if (hours < 24) return `Hace ${hours}h`;
  return `Hace ${days}d`;
};

export const RecentEvents = () => {
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchEvents = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('events')
        .select('*')
        .order('ts', { ascending: false })
        .limit(10);

      if (!error && data) setEvents(data as EventRecord[]);
    } catch (error) {
      console.error('Error fetching events:', error);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchEvents();
    const interval = setInterval(fetchEvents, 15000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-foreground flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-primary" />
          Eventos Recientes
        </h2>
        <Button onClick={fetchEvents} variant="outline" size="sm" disabled={loading}>
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>

      <div className="space-y-2 max-h-96 overflow-y-auto">
        {loading ? (
          <ListSkeleton count={5} />
        ) : events.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            No hay eventos recientes
          </div>
        ) : (
          events.map((event) => (
            <div
              key={event.id}
              className="bg-card border border-border rounded-lg p-4 hover:bg-muted/50 transition-colors"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3 flex-1">
                  <Bell className="h-4 w-4 mt-1 text-primary flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <p className="font-medium text-foreground">
                        {paramLabel(event.event_type)}
                      </p>
                      <Badge
                        className={`${getSeverityColor(event.severity_level)} border`}
                        variant="outline"
                      >
                        {event.severity_level !== null ? (LEVEL_LABELS[event.severity_level] || `Nivel ${event.severity_level}`) : '—'}
                      </Badge>
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {event.fatigue_score != null && <span>Fatiga del momento: {event.fatigue_score}%</span>}
                    </div>
                  </div>
                </div>
                <div className="text-xs text-muted-foreground flex-shrink-0">
                  {formatTime(event.ts)}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
