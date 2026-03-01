import { useGameStore } from '@/stores/gameStore';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useEffect, useRef } from 'react';

export function GameLog() {
  const log = useGameStore(s => s.state?.log || []);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [log.length]);

  return (
    <div>
      <h3 className="text-xs font-bold text-muted-foreground mb-1">Game Log</h3>
      <ScrollArea className="h-32 bg-card/50 rounded-lg border p-2">
        <div className="space-y-0.5">
          {log.map((entry, i) => (
            <p key={i} className="text-xs text-muted-foreground">{entry}</p>
          ))}
          <div ref={endRef} />
        </div>
      </ScrollArea>
    </div>
  );
}
