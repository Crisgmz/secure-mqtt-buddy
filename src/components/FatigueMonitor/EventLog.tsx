interface LogEntry {
  id: string;
  time: Date;
  message: string;
  type: 'info' | 'warning' | 'danger';
}

interface EventLogProps {
  entries: LogEntry[];
}

const typeColors: Record<string, string> = {
  info: 'text-primary',
  warning: 'text-warning',
  danger: 'text-destructive',
};

export function EventLog({ entries }: EventLogProps) {
  return (
    <div className="bg-card rounded-xl p-4 border border-border">
      <h3 className="text-lg font-semibold mb-3">Registro de eventos</h3>
      <div className="space-y-2 max-h-32 overflow-y-auto">
        {entries.length === 0 ? (
          <p className="text-center text-muted-foreground py-4">No hay eventos recientes</p>
        ) : (
          entries.slice(0, 10).map((entry) => (
            <div key={entry.id} className="flex items-start gap-2 text-sm">
              <span className="text-muted-foreground font-mono text-xs">
                {entry.time.toLocaleTimeString('es-ES')}
              </span>
              <span className={typeColors[entry.type]}>{entry.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export type { LogEntry };
