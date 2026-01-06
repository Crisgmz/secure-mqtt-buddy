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

interface FatigueData {
  fatigueLevel: number;
  ear: number;
  mar: number;
  perclos: number;
  blinksPerMin: number;
  pitch: number;
  yaw: number;
  roll: number;
  totalBlinks: number;
  yawns: number;
  microsleeps: number;
  headbobs: number;
}

const Index = () => {
  const {
    status,
    messages,
    subscribedTopics,
    error,
    connect,
    disconnect,
    subscribe,
  } = useMqtt();

  const [showSettings, setShowSettings] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [timelineEvents, setTimelineEvents] = useState<TimelineEvent[]>([]);
  const [logEntries, setLogEntries] = useState<LogEntry[]>([]);
  
  const [data, setData] = useState<FatigueData>({
    fatigueLevel: 0,
    ear: 0,
    mar: 0,
    perclos: 0,
    blinksPerMin: 0,
    pitch: 0,
    yaw: 0,
    roll: 0,
    totalBlinks: 0,
    yawns: 0,
    microsleeps: 0,
    headbobs: 0,
  });

  const defaultConfig = {
    host: 'hbc0fc94.ala.us-east-1.emqxsl.com',
    port: 8084,
    username: 'Cristian',
    password: 'Noviembre0824@',
  };

  // Process incoming MQTT messages
  useEffect(() => {
    if (messages.length === 0) return;
    
    const latestMessage = messages[0];
    setLastUpdate(latestMessage.timestamp);
    
    try {
      const payload = JSON.parse(latestMessage.payload);
      
      // Update data based on topic or payload structure
      setData(prev => {
        const newData = { ...prev };
        
        if (payload.fatigue_level !== undefined) newData.fatigueLevel = payload.fatigue_level;
        if (payload.ear !== undefined) newData.ear = payload.ear;
        if (payload.mar !== undefined) newData.mar = payload.mar;
        if (payload.perclos !== undefined) newData.perclos = payload.perclos;
        if (payload.blinks_per_min !== undefined) newData.blinksPerMin = payload.blinks_per_min;
        if (payload.pitch !== undefined) newData.pitch = payload.pitch;
        if (payload.yaw !== undefined) newData.yaw = payload.yaw;
        if (payload.roll !== undefined) newData.roll = payload.roll;
        if (payload.total_blinks !== undefined) newData.totalBlinks = payload.total_blinks;
        if (payload.yawns !== undefined) newData.yawns = payload.yawns;
        if (payload.microsleeps !== undefined) newData.microsleeps = payload.microsleeps;
        if (payload.headbobs !== undefined) newData.headbobs = payload.headbobs;
        
        return newData;
      });
      
      // Add events to timeline
      if (payload.event) {
        const eventType = payload.event as 'blink' | 'yawn' | 'microsleep' | 'headbob';
        setTimelineEvents(prev => [...prev, { time: new Date(), type: eventType }].slice(-50));
        
        // Add to log
        const logType: 'info' | 'warning' | 'danger' = eventType === 'microsleep' ? 'danger' : eventType === 'yawn' ? 'warning' : 'info';
        setLogEntries(prev => [{
          id: `${Date.now()}`,
          time: new Date(),
          message: `Evento detectado: ${eventType}`,
          type: logType,
        }, ...prev].slice(0, 50));
      }
    } catch {
      // Handle non-JSON messages
      console.log('Non-JSON message:', latestMessage.payload);
    }
  }, [messages]);

  // Auto-connect and subscribe on mount
  useEffect(() => {
    if (status === 'disconnected') {
      connect(defaultConfig);
    }
  }, []);

  useEffect(() => {
    if (status === 'connected' && subscribedTopics.length === 0) {
      subscribe('fatigue/#');
    }
  }, [status, subscribedTopics, subscribe]);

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
