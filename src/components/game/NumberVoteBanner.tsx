import { useGameStore } from '@/stores/gameStore';
import { Button } from '@/components/ui/button';

export function NumberVoteBanner() {
  const state = useGameStore(s => s.state);
  const voteNumbers = useGameStore(s => s.voteNumbers);
  const networkMode = useGameStore(s => s.networkMode);
  const localPlayerId = useGameStore(s => s.localPlayerId);
  const aiPlayers = useGameStore(s => s.aiPlayers);

  if (!state || state.phase !== 'number_vote') return null;

  const aiIds = new Set(Object.keys(aiPlayers).map(Number));
  const humanPlayers = state.players.filter(p => !aiIds.has(p.id));
  const totalPlayers = humanPlayers.length;
  const votedCount = humanPlayers.filter(p => state.numberVotes[p.id] !== undefined).length;

  const nextVoter = networkMode === 'local'
    ? state.players.find(p => state.numberVotes[p.id] === undefined)
    : null;

  const hasVoted = networkMode === 'local'
    ? false
    : state.numberVotes[localPlayerId] !== undefined;

  const currentVoterName = networkMode === 'local' && nextVoter
    ? nextVoter.name
    : null;

  return (
    <div className="bg-accent/10 border border-accent/30 rounded-xl p-4 space-y-3 text-center">
      <h3 className="text-lg font-bold text-card-foreground">🔢 Number Vote</h3>
      <p className="text-sm text-muted-foreground">
        Numbers are now revealed! Vote to keep them or re-roll new numbers.
      </p>

      <div className="flex flex-wrap gap-2 justify-center text-xs">
        {state.players.map(p => {
          const vote = state.numberVotes[p.id];
          return (
            <div key={p.id} className="flex items-center gap-1 bg-secondary/50 rounded-full px-2.5 py-1">
              <div className="w-3 h-3 rounded-full" style={{ backgroundColor: p.color }} />
              <span className="text-card-foreground">{p.name}</span>
              {vote ? (
                <span>{vote === 'keep' ? '✅' : '🔄'}</span>
              ) : (
                <span className="text-muted-foreground">⏳</span>
              )}
            </div>
          );
        })}
      </div>

      <p className="text-xs text-muted-foreground">{votedCount}/{totalPlayers} votes cast</p>

      {currentVoterName && !hasVoted && (
        <p className="text-sm font-medium text-card-foreground">{currentVoterName}'s turn to vote:</p>
      )}

      {!hasVoted && (networkMode !== 'local' || nextVoter) && (
        <div className="flex gap-3 justify-center">
          <Button onClick={() => voteNumbers('keep')} variant="default" size="sm">
            ✅ Keep Numbers
          </Button>
          <Button onClick={() => voteNumbers('reroll')} variant="outline" size="sm">
            🔄 Re-roll
          </Button>
        </div>
      )}

      {hasVoted && networkMode !== 'local' && (
        <p className="text-sm text-muted-foreground animate-pulse">Waiting for other players to vote…</p>
      )}
    </div>
  );
}
