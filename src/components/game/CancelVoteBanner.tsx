import { useState, useEffect } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { Button } from '@/components/ui/button';

const CANCEL_VOTE_TIMEOUT = 30; // seconds

export function CancelVoteBanner() {
  const state = useGameStore(s => s.state);
  const networkMode = useGameStore(s => s.networkMode);
  const localPlayerId = useGameStore(s => s.localPlayerId);
  const voteCancelGame = useGameStore(s => s.voteCancelGame);
  const [remaining, setRemaining] = useState(CANCEL_VOTE_TIMEOUT);

  const cv = state?.cancelVote;

  useEffect(() => {
    if (!cv?.active || !cv.startedAt) { setRemaining(CANCEL_VOTE_TIMEOUT); return; }
    const tick = () => {
      const elapsed = (Date.now() - cv.startedAt) / 1000;
      setRemaining(Math.max(0, Math.ceil(CANCEL_VOTE_TIMEOUT - elapsed)));
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [cv?.active, cv?.startedAt]);

  // Auto-expire: host/local expires the vote when time runs out
  useEffect(() => {
    if (!cv?.active || remaining > 0) return;
    if (networkMode === 'client') return; // only host expires
    // Force a "no" vote to trigger failure evaluation
    // We set the vote to inactive via the store
    const s = useGameStore.getState().state;
    if (!s?.cancelVote?.active) return;
    const ns = { ...s, cancelVote: { ...s.cancelVote, active: false }, log: [...s.log, '🗳️ Cancel vote expired — game continues.'] };
    useGameStore.setState({ state: ns as any });
  }, [remaining, cv?.active, networkMode]);

  if (!cv?.active) return null;

  const activePlayers = state!.players.filter(p => !p.resigned);
  const totalVoters = activePlayers.length;
  const needed = Math.ceil(totalVoters * 0.6);
  const yesCount = Object.values(cv.votes).filter(v => v).length;
  const noCount = Object.values(cv.votes).filter(v => !v).length;
  const initiatorName = state!.players[cv.initiator]?.name ?? '?';

  const myId = networkMode === 'local' ? state!.currentPlayer : localPlayerId;
  const hasVoted = myId in cv.votes;

  return (
    <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3 space-y-2">
      <p className="text-sm text-center font-medium text-destructive">
        🗳️ {initiatorName} started a vote to cancel this game
      </p>
      <p className="text-xs text-center text-muted-foreground">
        {yesCount}/{needed} votes needed • {noCount} against • ⏱️ {remaining}s
      </p>
      {!hasVoted && !state!.players[myId]?.resigned && (
        <div className="flex gap-2 justify-center">
          <Button size="sm" variant="destructive" onClick={() => voteCancelGame(true)}>
            ✅ Cancel Game
          </Button>
          <Button size="sm" variant="outline" onClick={() => voteCancelGame(false)}>
            ❌ Keep Playing
          </Button>
        </div>
      )}
      {hasVoted && (
        <p className="text-xs text-center text-muted-foreground">
          You voted {cv.votes[myId] ? 'to cancel' : 'to keep playing'}
        </p>
      )}
    </div>
  );
}
