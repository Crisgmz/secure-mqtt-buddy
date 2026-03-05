import { useState, useEffect, useCallback } from 'react';
import { useMqtt } from '@/hooks/useMqtt';
import { ConnectionHeader } from '@/components/FatigueMonitor/ConnectionHeader';
import { FatigueLevel } from '@/components/FatigueMonitor/FatigueLevel';
import { MetricCard } from '@/components/FatigueMonitor/MetricCard';
import { RealTimeMetrics } from '@/components/FatigueMonitor/RealTimeMetrics';
import { EventTimeline, TimelineEvent } from '@/components/FatigueMonitor/EventTimeline';
import { EventLog, LogEntry } from '@/components/FatigueMonitor/EventLog';
import { PerclosAlert } from '@/components/FatigueMonitor/PerclosAlert';
import { ConnectionForm } from '@/components/ConnectionForm';
import { Button } from '@/components/ui/button';
import { Eye, AlertTriangle, Clock, PersonStanding } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  dashboardStorageConfig,
  loadDashboardState,
  saveDashboardState,
  type FatigueData,
} from '@/lib/dashboardStorage';

const defaultConfig = {
  host: 'hbc0fc94.ala.us-east-1.emqxsl.com',
  port: 8084,
  username: 'Cristian',
  password: 'Noviembre0824@',
  topic: 'fatigue/#',
};

function getNumericField(payload: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = payload[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim() !== '') {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return undefined;
}

function normalizeEventType(value: unknown): TimelineEvent['type'] | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'blink' || normalized === 'yawn' || normalized === 'microsleep' || normalized === 'headbob') {
    return normalized;
  }
  return null;
}

function getLogType(payload: Record<string, unknown>): LogEntry['type'] {
  const fatigueLevel = getNumericField(payload, ['fatigue_level', 'fatigueLevel']) ?? 0;
  const perclos = getNumericField(payload, ['perclos']) ?? 0;

  if (fatigueLevel >= 80 || perclos >= 80) return 'danger';
  if (fatigueLevel >= 60 || perclos >= 60) return 'warning';
  return 'info';
}

const Index = () => {
  const {
    status,
    messages,
    error,
    connect,
    disconnect,
  } = useMqtt();

  const [showSettings, setShowSettings] = useState(false);
  const [initialState] = useState(() => loadDashboardState());
  const [lastUpdate, setLastUpdate] = useState<Date | null>(initialState.lastUpdate);
  const [timelineEvents, setTimelineEvents] = useState<TimelineEvent[]>(initialState.timelineEvents);
  const [logEntries, setLogEntries] = useState<LogEntry[]>(initialState.logEntries);
  const [data, setData] = useState<FatigueData>(initialState.data);

  // Process incoming MQTT messages
  useEffect(() => {
    if (messages.length === 0) return;
    
    const latestMessage = messages[0];
    setLastUpdate(latestMessage.timestamp);
    
    // Always add raw message to log
    setLogEntries(prev => [{
      id: latestMessage.id,
      time: latestMessage.timestamp,
      message: `[${latestMessage.topic}] ${latestMessage.payload}`,
      type: 'info' as const,
    }, ...prev].slice(0, dashboardStorageConfig.maxLogEntries));
    
    try {
      const payload = JSON.parse(latestMessage.payload) as Record<string, unknown>;
      if (typeof payload !== 'object' || payload === null) return;
      
      // Update data based on topic or payload structure
      setData(prev => {
        const newData = { ...prev };
        
        const fatigueLevel = getNumericField(payload, ['fatigue_level', 'fatigueLevel']);
        const ear = getNumericField(payload, ['ear']);
        const mar = getNumericField(payload, ['mar']);
        const perclos = getNumericField(payload, ['perclos']);
        const blinksPerMin = getNumericField(payload, ['blinks_per_min', 'blinksPerMin']);
        const pitch = getNumericField(payload, ['pitch']);
        const yaw = getNumericField(payload, ['yaw']);
        const roll = getNumericField(payload, ['roll']);
        const totalBlinks = getNumericField(payload, ['total_blinks', 'totalBlinks']);
        const yawns = getNumericField(payload, ['yawns']);
        const microsleeps = getNumericField(payload, ['microsleeps']);
        const headbobs = getNumericField(payload, ['headbobs']);

        if (fatigueLevel !== undefined) newData.fatigueLevel = fatigueLevel;
        if (ear !== undefined) newData.ear = ear;
        if (mar !== undefined) newData.mar = mar;
        if (perclos !== undefined) newData.perclos = perclos;
        if (blinksPerMin !== undefined) newData.blinksPerMin = blinksPerMin;
        if (pitch !== undefined) newData.pitch = pitch;
        if (yaw !== undefined) newData.yaw = yaw;
        if (roll !== undefined) newData.roll = roll;
        if (totalBlinks !== undefined) newData.totalBlinks = totalBlinks;
        if (yawns !== undefined) newData.yawns = yawns;
        if (microsleeps !== undefined) newData.microsleeps = microsleeps;
        if (headbobs !== undefined) newData.headbobs = headbobs;
        
        return newData;
      });

      setLogEntries(prev => {
        const updated = [...prev];
        if (updated.length > 0) {
          updated[0] = { ...updated[0], type: getLogType(payload) };
        }
        return updated;
      });
      
      // Add events to timeline
      const eventType = normalizeEventType(payload.event ?? payload.event_type ?? payload.eventType);
      if (eventType) {
        setTimelineEvents(prev =>
          [...prev, { time: latestMessage.timestamp, type: eventType }].slice(-dashboardStorageConfig.maxTimelineEvents),
        );
      }
    } catch {
      // Non-JSON message already logged above
    }
  }, [messages]);

  // Persist dashboard state so data saved in the browser database is always reflected after reload.
  useEffect(() => {
    saveDashboardState({
      data,
      timelineEvents,
      logEntries,
      lastUpdate,
    });
  }, [data, timelineEvents, logEntries, lastUpdate]);

  // Handle manual connection
  const handleConnectClick = useCallback(() => {
    if (status === 'connected') {
      disconnect();
    } else {
      connect(defaultConfig);
    }
  }, [status, connect, disconnect]);

  const handleResetCounters = useCallback(() => {
    setData(prev => ({
      ...prev,
      totalBlinks: 0,
      yawns: 0,
      microsleeps: 0,
      headbobs: 0,
    }));
    setTimelineEvents([]);
    setLogEntries([]);
  }, []);

  const handleConnect = (config: typeof defaultConfig) => {
    connect(config);
    setShowSettings(false);
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-6 max-w-7xl">
        <ConnectionHeader 
          status={status} 
          lastUpdate={lastUpdate}
          onSettingsClick={() => setShowSettings(true)}
          onConnectClick={handleConnectClick}
        />
        
        {error && (
          <div className="mb-4 p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-sm">
            <strong>Error:</strong> {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left Column */}
          <div className="space-y-6">
            <PerclosAlert perclos={data.perclos} show={data.perclos > 80} />
            <RealTimeMetrics 
              ear={data.ear}
              mar={data.mar}
              perclos={data.perclos}
              blinksPerMin={data.blinksPerMin}
              pitch={data.pitch}
              yaw={data.yaw}
              roll={data.roll}
            />
          </div>

          {/* Right Column */}
          <div className="space-y-6">
            <FatigueLevel level={data.fatigueLevel} />
            
            <div className="grid grid-cols-2 gap-4">
              <MetricCard 
                icon={Eye} 
                value={data.totalBlinks} 
                label="Total Blinks" 
                color="text-purple-400"
              />
              <MetricCard 
                icon={AlertTriangle} 
                value={data.yawns} 
                label="Bostezos" 
                color="text-warning"
              />
              <MetricCard 
                icon={Clock} 
                value={data.microsleeps} 
                label="Microsueños" 
                color="text-destructive"
              />
              <MetricCard 
                icon={PersonStanding} 
                value={data.headbobs} 
                label="Cabeceos" 
                color="text-blue-400"
              />
            </div>

            <EventTimeline events={timelineEvents} />
            
            <Button 
              className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-semibold py-6"
              onClick={handleResetCounters}
            >
              Reiniciar Contadores
            </Button>
            
            <EventLog entries={logEntries} />
          </div>
        </div>
      </div>

      <Dialog open={showSettings} onOpenChange={setShowSettings}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Configuración MQTT</DialogTitle>
          </DialogHeader>
          <ConnectionForm
            status={status}
            onConnect={handleConnect}
            onDisconnect={disconnect}
            defaultConfig={defaultConfig}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Index;
