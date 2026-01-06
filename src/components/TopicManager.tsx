import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Radio, Plus, X } from 'lucide-react';

interface TopicManagerProps {
  subscribedTopics: string[];
  onSubscribe: (topic: string) => void;
  onUnsubscribe: (topic: string) => void;
  disabled?: boolean;
}

export function TopicManager({
  subscribedTopics,
  onSubscribe,
  onUnsubscribe,
  disabled,
}: TopicManagerProps) {
  const [newTopic, setNewTopic] = useState('');

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (newTopic.trim()) {
      onSubscribe(newTopic.trim());
      setNewTopic('');
    }
  };

  return (
    <Card className="gradient-card border-border/50">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2 text-lg font-semibold">
          <Radio className="w-5 h-5 text-primary" />
          Topics Suscritos
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={handleSubscribe} className="flex gap-2">
          <Input
            value={newTopic}
            onChange={(e) => setNewTopic(e.target.value)}
            placeholder="sensor/temperature/#"
            disabled={disabled}
            className="font-mono text-sm flex-1"
          />
          <Button
            type="submit"
            disabled={disabled || !newTopic.trim()}
            className="gradient-primary hover:opacity-90"
          >
            <Plus className="w-4 h-4" />
          </Button>
        </form>

        <div className="flex flex-wrap gap-2 min-h-[40px]">
          {subscribedTopics.length === 0 ? (
            <p className="text-sm text-muted-foreground italic">
              No hay topics suscritos
            </p>
          ) : (
            subscribedTopics.map((topic) => (
              <Badge
                key={topic}
                variant="secondary"
                className="font-mono text-xs py-1 px-3 flex items-center gap-2 bg-secondary/80 hover:bg-secondary"
              >
                {topic}
                <button
                  onClick={() => onUnsubscribe(topic)}
                  className="hover:text-destructive transition-colors"
                  disabled={disabled}
                >
                  <X className="w-3 h-3" />
                </button>
              </Badge>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}
