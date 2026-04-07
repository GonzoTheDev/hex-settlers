import { useGameStore } from '@/stores/gameStore';
import { Button } from '@/components/ui/button';

export function CancelVoteBanner() {
  const state = useGameStore(s => s.state);
  const networkMode = useGameStore(s => s.networkMode);
  const localPlayerId = useGameStore(s => s.localPlayerId);
  const voteCancelGame = useGameStore(s => s.voteCancelGame);

  if (!state?.cancelVote?.active) return null;

  const cv = state.cancelVote;
  const activePlayers = state.players.filter(p => !p.resigned);
  const totalVoters = activePlayers.length;
  const needed = Math.ceil(totalVoters * 0.6);
  const yesCount = Object.values(cv.votes).filter(v => v).length;
  const noCount = Object.values(cv.votes).filter(v => !v).length;
  const initiatorName = state.players[cv.initiator]?.name ?? '?';

  const myId = networkMode === 'local' ? state.currentPlayer : localPlayerId;
  const hasVoted = myId in cv.votes;

  return (
    <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3 space-y-2">
      <p className="text-sm text-center font-medium text-destructive">
        🗳️ {initiatorName} started a vote to cancel this game
      </p>
      <p className="text-xs text-center text-muted-foreground">
        {yesCount}/{needed} votes needed • {noCount} against
      </p>
      {!hasVoted && !state.players[myId]?.resigned && (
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
