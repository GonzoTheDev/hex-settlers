import { HexBoard } from '@/components/game/HexBoard';
import { PlayerPanel } from '@/components/game/PlayerPanel';
import { ActionTray } from '@/components/game/ActionTray';
import { GameLog } from '@/components/game/GameLog';
import { BuildCostsCard } from '@/components/game/BuildCostsCard';
import { MapVoteBanner } from '@/components/game/MapVoteBanner';
import { useGameStore } from '@/stores/gameStore';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';

const Game = () => {
  const state = useGameStore(s => s.state);
  const roomCode = useGameStore(s => s.roomCode);
  const networkMode = useGameStore(s => s.networkMode);
  const localPlayerId = useGameStore(s => s.localPlayerId);
  const leaveRoom = useGameStore(s => s.leaveRoom);
  const resign = useGameStore(s => s.resign);
  const navigate = useNavigate();

  if (!state) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center space-y-4">
          <p className="text-muted-foreground">No game in progress</p>
          <Button onClick={() => navigate('/')}>Go to Lobby</Button>
        </div>
      </div>
    );
  }

  const handleLeave = () => {
    if (networkMode !== 'local') leaveRoom();
    navigate('/');
  };

  const myPlayer = networkMode === 'local' ? state.players[state.currentPlayer] : state.players[localPlayerId];
  const showResign = state.phase !== 'finished' && !myPlayer?.resigned;
  const isMapVote = state.phase === 'map_vote';

  return (
    <div className="h-screen flex flex-col lg:flex-row bg-background overflow-hidden">
      <div className="flex-1 min-h-0 relative">
        <BuildCostsCard />
        <HexBoard />
      </div>
      <div className="lg:w-80 w-full lg:h-screen overflow-y-auto border-l border-border bg-card/30 p-3 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-lg text-foreground">⬡ Hex Settlers</h2>
          <div className="flex items-center gap-1">
            {showResign && (
              <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => {
                if (confirm('Are you sure you want to resign?')) resign();
              }}>🏳️ Resign</Button>
            )}
            <Button variant="ghost" size="sm" onClick={handleLeave}>← Leave</Button>
          </div>
        </div>

        {roomCode && (
          <div className="bg-accent/10 border border-accent/30 rounded-lg px-3 py-1.5 text-center">
            <span className="text-xs text-muted-foreground">Room: </span>
            <span className="font-mono font-bold tracking-widest text-accent">{roomCode}</span>
          </div>
        )}

        {isMapVote ? (
          <MapVoteBanner />
        ) : (
          <ActionTray />
        )}
        <PlayerPanel />
        <GameLog />
      </div>
    </div>
  );
};

export default Game;
