import { useState, useEffect, useRef } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { playTick, playTimeUp } from '@/lib/sounds';

export function TurnTimer() {
  const state = useGameStore(s => s.state);
  const endTurn = useGameStore(s => s.endTurn);
  const networkMode = useGameStore(s => s.networkMode);
  const localPlayerId = useGameStore(s => s.localPlayerId);
  const [remaining, setRemaining] = useState<number | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastTickedSecond = useRef<number | null>(null);
  const playedTimeUp = useRef(false);

  const isMyTurn = !state ? false : (networkMode === 'local' || state.currentPlayer === localPlayerId);
  // Only the host (or local mode) should auto-end turns on timer expiry — never clients.
  // The host does it for ANY player's turn, not just their own.
  const canAutoEnd = networkMode === 'local' || networkMode === 'host';

  useEffect(() => {
    // Reset sound trackers on new turn
    lastTickedSecond.current = null;
    playedTimeUp.current = false;
  }, [state?.turnStartedAt]);

  useEffect(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (!state?.turnTimerSeconds || !state.turnStartedAt || state.phase === 'finished') {
      setRemaining(null);
      return;
    }

    // Pause timer during robber_discard or any non-actionable phase
    const pausedPhases = ['robber_discard', 'robber_move', 'robber_desert_reward', 'steal_target',
      'setup_settlement', 'setup_road', 'map_vote', 'number_vote', 'finished'];
    const isPhasePaused = pausedPhases.includes(state.phase);

    if (state.turnTimerPausedAt || isPhasePaused) {
      const pauseTime = state.turnTimerPausedAt || Date.now();
      const elapsed = (pauseTime - state.turnStartedAt) / 1000;
      const left = Math.max(0, state.turnTimerSeconds - elapsed);
      setRemaining(Math.ceil(left));
      return;
    }

    const tick = () => {
      const elapsed = (Date.now() - state.turnStartedAt!) / 1000;
      const left = Math.max(0, state.turnTimerSeconds! - elapsed);
      const ceiled = Math.ceil(left);
      setRemaining(ceiled);

      // Play countdown ticks for last 5 seconds (only for current player)
      if (isMyTurn && ceiled <= 5 && ceiled > 0 && ceiled !== lastTickedSecond.current) {
        lastTickedSecond.current = ceiled;
        playTick();
      }

      if (left <= 0) {
        if (intervalRef.current) clearInterval(intervalRef.current);
        if (isMyTurn && !playedTimeUp.current) {
          playedTimeUp.current = true;
          playTimeUp();
        }
        // Only host/local auto-ends turns — and for ANY player, not just their own
        if (canAutoEnd && (state.phase === 'main' || state.phase === 'roll')) {
          if (!playedTimeUp.current) {
            playedTimeUp.current = true;
          }
          endTurn();
        }
      }
    };

    tick();
    intervalRef.current = setInterval(tick, 500);
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [state?.turnStartedAt, state?.turnTimerSeconds, state?.phase, state?.currentPlayer, state?.turnTimerPausedAt, networkMode, localPlayerId, endTurn, isMyTurn, canAutoEnd]);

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
