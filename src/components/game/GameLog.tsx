import { useGameStore } from '@/stores/gameStore';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useEffect, useRef } from 'react';

export function GameLog() {
  const log = useGameStore(s => s.state?.log || []);
  const scrollRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const isNearBottom = useRef(true);

  // Track if user is near the bottom of the scroll area
  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const threshold = 40;
    isNearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < threshold;
  };

  useEffect(() => {
    if (isNearBottom.current) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [log.length]);

  return (
    <div>
      <h3 className="text-xs font-bold text-muted-foreground mb-1">Game Log</h3>
      <ScrollArea className="h-32 bg-card/50 rounded-lg border p-2">
        <div className="space-y-0.5" ref={scrollRef} onScroll={handleScroll}>
          {log.map((entry, i) => (
            <p key={i} className="text-xs text-muted-foreground">{entry}</p>
          ))}
          <div ref={endRef} />
        </div>
      </ScrollArea>
    </div>
  );
}
