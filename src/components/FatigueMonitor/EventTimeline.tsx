import { useMemo } from 'react';

interface TimelineEvent {
  time: Date;
  type: 'blink' | 'yawn' | 'microsleep' | 'headbob';
}

interface EventTimelineProps {
  events: TimelineEvent[];
}

const eventColors: Record<string, string> = {
  blink: '#22c55e',
  yawn: '#eab308',
  microsleep: '#ef4444',
  headbob: '#3b82f6',
};

export function EventTimeline({ events }: EventTimelineProps) {
  const timeLabels = useMemo(() => {
    const now = new Date();
    const labels = [];
    for (let i = 4; i >= 0; i--) {
      const time = new Date(now.getTime() - i * 1000);
      labels.push(time.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    }
    return labels;
  }, [events]);

  const recentEvents = useMemo(() => {
    const now = Date.now();
    return events.filter(e => now - e.time.getTime() < 5000);
  }, [events]);

  return (
    <div className="bg-card rounded-xl p-4 border border-border">
      <h3 className="text-lg font-semibold mb-4">Historial de Eventos</h3>
      <div className="relative h-16">
        {/* Time axis */}
        <div className="absolute bottom-0 left-0 right-0 flex justify-between text-xs text-muted-foreground">
          {timeLabels.map((label, i) => (
            <span key={i}>{label}</span>
          ))}
        </div>
        
        {/* Event dots */}
        <div className="absolute inset-x-0 top-4 h-8">
          <svg className="w-full h-full">
            {/* Dashed lines for each event type */}
            {Object.entries(eventColors).map(([type, color], idx) => (
              <line
                key={type}
                x1="0"
                y1={8 + idx * 6}
                x2="100%"
                y2={8 + idx * 6}
                stroke={color}
                strokeWidth="2"
                strokeDasharray="4 4"
                opacity="0.5"
              />
            ))}
            
            {/* Event markers */}
            {recentEvents.map((event, i) => {
              const now = Date.now();
              const eventTime = event.time.getTime();
              const position = ((5000 - (now - eventTime)) / 5000) * 100;
              const typeIndex = Object.keys(eventColors).indexOf(event.type);
              
              return (
                <circle
                  key={i}
                  cx={`${position}%`}
                  cy={8 + typeIndex * 6}
                  r="4"
                  fill={eventColors[event.type]}
                />
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
}

export type { TimelineEvent };
