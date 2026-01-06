import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { MessageSquare, Trash2 } from 'lucide-react';
import type { MqttMessage } from '@/hooks/useMqtt';
import { format } from 'date-fns';

interface MessageLogProps {
  messages: MqttMessage[];
  onClear: () => void;
}

export function MessageLog({ messages, onClear }: MessageLogProps) {
  const formatPayload = (payload: string): string => {
    try {
      const parsed = JSON.parse(payload);
      return JSON.stringify(parsed, null, 2);
    } catch {
      return payload;
    }
  };

  const isJson = (str: string): boolean => {
    try {
      JSON.parse(str);
      return true;
    } catch {
      return false;
    }
  };

  return (
    <Card className="gradient-card border-border/50 flex flex-col h-full">
      <CardHeader className="pb-4 flex-shrink-0">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-lg font-semibold">
            <MessageSquare className="w-5 h-5 text-primary" />
            Mensajes
            {messages.length > 0 && (
              <Badge variant="secondary" className="ml-2 font-mono">
                {messages.length}
              </Badge>
            )}
          </CardTitle>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClear}
            disabled={messages.length === 0}
            className="text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex-1 min-h-0">
        <ScrollArea className="h-[400px] pr-4">
          {messages.length === 0 ? (
            <div className="flex items-center justify-center h-full text-muted-foreground">
              <p className="text-sm italic">Esperando mensajes...</p>
            </div>
          ) : (
            <div className="space-y-3">
              {messages.map((message) => (
                <div
                  key={message.id}
                  className="animate-fade-in p-3 rounded-lg bg-secondary/50 border border-border/30 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge
                      variant="outline"
                      className="font-mono text-xs text-primary border-primary/30"
                    >
                      {message.topic}
                    </Badge>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="font-mono">QoS {message.qos}</span>
                      <span>•</span>
                      <span className="font-mono">
                        {format(message.timestamp, 'HH:mm:ss.SSS')}
                      </span>
                    </div>
                  </div>
                  <pre
                    className={`font-mono text-sm overflow-x-auto p-2 rounded bg-background/50 ${
                      isJson(message.payload) ? 'whitespace-pre-wrap' : ''
                    }`}
                  >
                    {formatPayload(message.payload)}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
