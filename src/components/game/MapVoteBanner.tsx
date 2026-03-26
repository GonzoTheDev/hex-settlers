import { useGameStore } from '@/stores/gameStore';
import { Button } from '@/components/ui/button';

export function MapVoteBanner() {
  const state = useGameStore(s => s.state);
  const voteMap = useGameStore(s => s.voteMap);
  const networkMode = useGameStore(s => s.networkMode);
  const localPlayerId = useGameStore(s => s.localPlayerId);
  const aiPlayers = useGameStore(s => s.aiPlayers);

  if (!state || state.phase !== 'map_vote') return null;

  const aiIds = new Set(Object.keys(aiPlayers).map(Number));
  const humanPlayers = state.players.filter(p => !aiIds.has(p.id));
  const totalPlayers = humanPlayers.length;
  const votedCount = humanPlayers.filter(p => state.mapVotes[p.id] !== undefined).length;

  // Determine which player should vote next in local mode
  const nextVoter = networkMode === 'local'
    ? state.players.find(p => state.mapVotes[p.id] === undefined)
    : null;

  const hasVoted = networkMode === 'local'
    ? false // In local mode, always show buttons for the next voter
    : state.mapVotes[localPlayerId] !== undefined;

  const currentVoterName = networkMode === 'local' && nextVoter
    ? nextVoter.name
    : null;

  return (
    <div className="bg-accent/10 border border-accent/30 rounded-xl p-4 space-y-3 text-center">
      <h3 className="text-lg font-bold text-card-foreground">🗳️ Map Vote</h3>
      <p className="text-sm text-muted-foreground">
        Review the map and vote to keep it or re-roll a new one.
      </p>

      <div className="flex flex-wrap gap-2 justify-center text-xs">
        {state.players.map(p => {
          const vote = state.mapVotes[p.id];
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
          <Button onClick={() => voteMap('keep')} variant="default" size="sm">
            ✅ Keep Map
          </Button>
          <Button onClick={() => voteMap('reroll')} variant="outline" size="sm">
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
