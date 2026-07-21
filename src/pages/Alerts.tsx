import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { AlertTriangle, RefreshCw, CheckCircle2, HelpCircle, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  emergencyLabel, EMERGENCY_CONDITIONS, EMERGENCY_LABELS,
  levelLabel, resolutionLabel, formatDateTime, formatTime, formatSeconds, shortSession,
} from '@/lib/labels';

type EmergencyAlert = Tables<'emergency_alerts'>;

interface TriggerParams {
  reasons?: string[];
  fatigue_score?: number;
  level?: number;
}

const parseTriggerParams = (raw: EmergencyAlert['trigger_params']): TriggerParams => {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as TriggerParams;
  return {};
};

const Alerts = () => {
  const [alerts, setAlerts] = useState<EmergencyAlert[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchAlerts = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('emergency_alerts')
      .select('*')
      .order('ts', { ascending: false })
      .limit(100);

    if (!error && data) setAlerts(data as EmergencyAlert[]);
    setLoading(false);
  };

  useEffect(() => { fetchAlerts(); }, []);

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <AlertTriangle className="h-6 w-6 text-metric-danger" />
          <h1 className="text-2xl font-bold text-foreground">Alertas de Emergencia</h1>
        </div>
        <Button onClick={fetchAlerts} variant="outline" size="sm" className="gap-2">
          <RefreshCw className="h-4 w-4" /> Actualizar
        </Button>
      </div>

      {loading ? (
        <p className="text-center text-muted-foreground py-8">Cargando...</p>
      ) : alerts.length === 0 ? (
        <div className="bg-card rounded-xl border border-border p-8 text-center text-muted-foreground">
          No hay alertas registradas aún.
        </div>
      ) : (
        <div className="space-y-4">
          {alerts.map(a => {
            const params = parseTriggerParams(a.trigger_params);
            const reasons = Array.isArray(params.reasons) ? params.reasons : [];
            const validated = reasons.includes(a.emergency_type);
            const extraReasons = reasons.filter(r => r !== a.emergency_type);
            return (
              <div key={a.id} className="rounded-xl border border-metric-danger/30 bg-metric-danger/5 p-5">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <AlertTriangle className="h-5 w-5 text-metric-danger" />
                    <span className="font-bold text-metric-danger">
                      {emergencyLabel(a.emergency_type)}
                    </span>
                    <span className="text-xs font-mono opacity-70">Sesión {shortSession(a.session_id)}</span>
                  </div>
                  <span className="text-sm text-muted-foreground">{formatDateTime(a.ts)}</span>
                </div>

                {/* Validación por cumplimiento de condiciones */}
                <div className="rounded-lg bg-background/60 border border-border p-3 mb-3">
                  <div className="flex items-center gap-2 mb-2">
                    {validated ? (
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-metric-success/10 text-metric-success">
                        <ShieldCheck className="h-3.5 w-3.5" /> Alerta validada — condición cumplida al disparo
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-muted text-muted-foreground">
                        <HelpCircle className="h-3.5 w-3.5" /> Sin registro de condiciones al disparo
                      </span>
                    )}
                  </div>
                  <div className="space-y-1 text-sm">
                    <div className="flex items-start gap-2">
                      {validated
                        ? <CheckCircle2 className="h-4 w-4 text-metric-success mt-0.5 flex-shrink-0" />
                        : <HelpCircle className="h-4 w-4 text-muted-foreground mt-0.5 flex-shrink-0" />}
                      <span className="text-foreground">
                        {EMERGENCY_CONDITIONS[a.emergency_type] || 'Condición no documentada para este tipo'}
                      </span>
                    </div>
                    {extraReasons.map(r => (
                      <div key={r} className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-metric-success mt-0.5 flex-shrink-0" />
                        <span className="text-muted-foreground">
                          También se cumplió: {EMERGENCY_CONDITIONS[r] || EMERGENCY_LABELS[r] || r.replace(/_/g, ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div>
                    <span className="text-muted-foreground">Fatiga al disparo:</span>{' '}
                    <span className="font-bold">
                      {params.fatigue_score != null ? `${params.fatigue_score}%` : '—'}
                      {params.level != null ? ` (${levelLabel(params.level)})` : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Duración:</span>{' '}
                    <span>{formatSeconds(a.duration_seconds)}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Resuelta:</span>{' '}
                    <span>{a.resolved_at ? `Sí, a las ${formatTime(a.resolved_at)}` : 'Pendiente'}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Resolución:</span>{' '}
                    <span>{resolutionLabel(a.resolution_type)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default Alerts;
