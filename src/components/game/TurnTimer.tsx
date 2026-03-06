import { useState, useEffect, useRef } from 'react';
import { useGameStore } from '@/stores/gameStore';

export function TurnTimer() {
  const state = useGameStore(s => s.state);
  const endTurn = useGameStore(s => s.endTurn);
  const networkMode = useGameStore(s => s.networkMode);
  const localPlayerId = useGameStore(s => s.localPlayerId);
  const [remaining, setRemaining] = useState<number | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (!state?.turnTimerSeconds || !state.turnStartedAt || state.phase === 'finished') {
      setRemaining(null);
      return;
    }

    const tick = () => {
      const elapsed = (Date.now() - state.turnStartedAt!) / 1000;
      const left = Math.max(0, state.turnTimerSeconds! - elapsed);
      setRemaining(Math.ceil(left));

      if (left <= 0) {
        if (intervalRef.current) clearInterval(intervalRef.current);
        // Auto end turn only if it's our turn and we're in main phase
        const isMyTurn = networkMode === 'local' || state.currentPlayer === localPlayerId;
        if (isMyTurn && (state.phase === 'main' || state.phase === 'roll')) {
          endTurn();
        }
      }
    };

    tick();
    intervalRef.current = setInterval(tick, 500);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [state?.turnStartedAt, state?.turnTimerSeconds, state?.phase, state?.currentPlayer, networkMode, localPlayerId, endTurn]);

  if (remaining === null || !state?.turnTimerSeconds) return null;

  const pct = remaining / state.turnTimerSeconds;
  const isLow = remaining <= 15;
  const isCritical = remaining <= 5;

  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  const display = mins > 0 ? `${mins}:${secs.toString().padStart(2, '0')}` : `${secs}s`;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">⏱ Turn Timer</span>
        <span className={`font-mono font-bold ${isCritical ? 'text-destructive animate-pulse' : isLow ? 'text-accent' : 'text-card-foreground'}`}>
          {display}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-muted overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${isCritical ? 'bg-destructive' : isLow ? 'bg-accent' : 'bg-primary'}`}
          style={{ width: `${pct * 100}%` }}
        />
      </div>
    </div>
  );
}
