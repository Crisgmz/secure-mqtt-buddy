import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { Database, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { paramLabel, formatParamValue, formatDateTime, shortSession, LEVEL_LABELS } from '@/lib/labels';

type EventRecord = Tables<'events'>;

const getSeverityStyle = (level: number | null) => {
  if (level === null) return 'bg-muted text-muted-foreground';
  if (level >= 3) return 'bg-metric-danger/10 text-metric-danger';
  if (level >= 2) return 'bg-metric-warning/10 text-metric-warning';
  if (level >= 1) return 'bg-metric-info/10 text-metric-info';
  return 'bg-muted text-muted-foreground';
};

// El aporte del evento al puntaje de fatiga viene en payload.fatiguescoredelta
const fatigueDelta = (payload: EventRecord['payload']): number | null => {
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    const delta = (payload as Record<string, unknown>).fatiguescoredelta;
    if (typeof delta === 'number') return delta;
  }
  return null;
};

const Events = () => {
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchEvents = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('events')
      .select('*')
      .order('ts', { ascending: false })
      .limit(100);

    if (!error && data) setEvents(data as EventRecord[]);
    setLoading(false);
  };

  useEffect(() => { fetchEvents(); }, []);

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Database className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold text-foreground">Eventos</h1>
        </div>
        <Button onClick={fetchEvents} variant="outline" size="sm" className="gap-2">
          <RefreshCw className="h-4 w-4" /> Actualizar
        </Button>
      </div>

      <p className="text-sm text-muted-foreground mb-4">
        Cada evento es un indicador de fatiga detectado por la cámara (ojos, boca o postura de
        la cabeza) y cuánto sumó al puntaje de fatiga del conductor.
      </p>

      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/50">
                <th className="text-left p-4 font-medium text-muted-foreground">Fecha</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Sesión</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Indicador Detectado</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Severidad</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Valor Medido</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Aporte a Fatiga</th>
                <th className="text-left p-4 font-medium text-muted-foreground">Fatiga del Momento</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">Cargando...</td></tr>
              ) : events.length === 0 ? (
                <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">
                  No hay eventos registrados aún.
                </td></tr>
              ) : events.map(e => {
                const delta = fatigueDelta(e.payload);
                return (
                  <tr key={e.id} className="border-b border-border hover:bg-muted/30 transition-colors">
                    <td className="p-4 whitespace-nowrap">{formatDateTime(e.ts)}</td>
                    <td className="p-4 font-mono text-xs">{shortSession(e.session_id)}</td>
                    <td className="p-4 font-medium">{paramLabel(e.event_type)}</td>
                    <td className="p-4">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${getSeverityStyle(e.severity_level)}`}>
                        {e.severity_level !== null ? (LEVEL_LABELS[e.severity_level] || `Nivel ${e.severity_level}`) : '—'}
                      </span>
                    </td>
                    <td className="p-4">{formatParamValue(e.param_id, e.param_value)}</td>
                    <td className="p-4">
                      {delta !== null && delta > 0 ? (
                        <span className="text-metric-warning font-medium">+{delta} pts</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="p-4 font-mono">{e.fatigue_score ?? '—'}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default Events;
