import { useMqtt } from '@/hooks/useMqtt';
import { ConnectionStatus } from '@/components/ConnectionStatus';
import { ConnectionForm } from '@/components/ConnectionForm';
import { TopicManager } from '@/components/TopicManager';
import { MessageLog } from '@/components/MessageLog';
import { Radio } from 'lucide-react';

const Index = () => {
  const {
    status,
    messages,
    subscribedTopics,
    error,
    connect,
    disconnect,
    subscribe,
    unsubscribe,
    clearMessages,
  } = useMqtt();

  const defaultConfig = {
    host: 'hbc0fc94.ala.us-east-1.emqxsl.com',
    port: 8084,
    username: 'Cristian',
    password: 'Noviembre0824@',
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Background glow effect */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-0 left-1/4 w-96 h-96 bg-primary/5 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-accent/5 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 container mx-auto px-4 py-8 max-w-6xl">
        {/* Header */}
        <header className="mb-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg gradient-primary">
                <Radio className="w-6 h-6 text-primary-foreground" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight">
                  MQTT Subscriber
                </h1>
                <p className="text-sm text-muted-foreground">
                  Monitor de mensajes en tiempo real
                </p>
              </div>
            </div>
            <ConnectionStatus status={status} />
          </div>
          
          {error && (
            <div className="mt-4 p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-sm">
              <strong>Error:</strong> {error}
            </div>
          )}
        </header>

        {/* Main content */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left column - Connection & Topics */}
          <div className="lg:col-span-1 space-y-6">
            <ConnectionForm
              status={status}
              onConnect={connect}
              onDisconnect={disconnect}
              defaultConfig={defaultConfig}
            />
            <TopicManager
              subscribedTopics={subscribedTopics}
              onSubscribe={subscribe}
              onUnsubscribe={unsubscribe}
              disabled={status !== 'connected'}
            />
          </div>

          {/* Right column - Messages */}
          <div className="lg:col-span-2">
            <MessageLog messages={messages} onClear={clearMessages} />
          </div>
        </div>

        {/* Footer */}
        <footer className="mt-12 text-center text-sm text-muted-foreground">
          <p>
            Conectado via WebSocket (WSS) • Puerto 8084
          </p>
        </footer>
      </div>
    </div>
  );
};

export default Index;
