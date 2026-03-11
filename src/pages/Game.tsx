import { useState, useEffect } from 'react';
import { HexBoard } from '@/components/game/HexBoard';
import { PlayerPanel } from '@/components/game/PlayerPanel';
import { ActionTray } from '@/components/game/ActionTray';
import { GameLog } from '@/components/game/GameLog';
import { BuildCostsCard } from '@/components/game/BuildCostsCard';
import { MapVoteBanner } from '@/components/game/MapVoteBanner';
import { NumberVoteBanner } from '@/components/game/NumberVoteBanner';
import { useGameStore } from '@/stores/gameStore';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useIsMobile } from '@/hooks/use-mobile';
import { Button } from '@/components/ui/button';

const Game = () => {
  const state = useGameStore(s => s.state);
  const roomCode = useGameStore(s => s.roomCode);
  const networkMode = useGameStore(s => s.networkMode);
  const localPlayerId = useGameStore(s => s.localPlayerId);
  const isSpectator = useGameStore(s => s.isSpectator);
  const leaveRoom = useGameStore(s => s.leaveRoom);
  const resign = useGameStore(s => s.resign);
  const spectateRoom = useGameStore(s => s.spectateRoom);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isMobile = useIsMobile();
  const [mobilePanel, setMobilePanel] = useState<'actions' | 'players' | 'log' | null>('actions');

  // Handle spectate query param
  useEffect(() => {
    const spectateCode = searchParams.get('spectate');
    if (spectateCode && !state && !roomCode) {
      spectateRoom(spectateCode);
    }
  }, [searchParams, state, roomCode, spectateRoom]);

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

  const myPlayer = isSpectator ? null : (networkMode === 'local' ? state.players[state.currentPlayer] : state.players[localPlayerId]);
  const showResign = !isSpectator && state.phase !== 'finished' && !myPlayer?.resigned;
  const isMapVote = state.phase === 'map_vote';
  const isNumberVote = state.phase === 'number_vote';

  const sidebarContent = (
    <>
      {!isMobile && (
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
      )}

      {isSpectator && (
        <div className="bg-muted border border-border rounded-lg px-3 py-1.5 text-center">
          <span className="text-xs font-medium text-muted-foreground">👁️ Spectating</span>
        </div>
      )}

      {roomCode && !isSpectator && (
        <div className="bg-accent/10 border border-accent/30 rounded-lg px-3 py-1.5 text-center">
          <span className="text-xs text-muted-foreground">Room: </span>
          <span className="font-mono font-bold tracking-widest text-accent">{roomCode}</span>
        </div>
      )}

      {!isSpectator && (isMapVote ? (
        <MapVoteBanner />
      ) : isNumberVote ? (
        <NumberVoteBanner />
      ) : (
        <ActionTray />
      ))}
      <PlayerPanel />
    </>
  );

  if (isMobile) {
    return (
      <div className="h-[100dvh] flex flex-col bg-background overflow-hidden">
        {/* Top bar */}
        <div className="flex items-center justify-between px-3 py-1.5 border-b border-border bg-card/50 shrink-0">
          <h2 className="font-bold text-sm text-foreground">⬡ Hex Settlers</h2>
          <div className="flex items-center gap-1">
            {showResign && (
              <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive text-xs h-7 px-2" onClick={() => {
                if (confirm('Are you sure you want to resign?')) resign();
              }}>🏳️</Button>
            )}
            <Button variant="ghost" size="sm" className="text-xs h-7 px-2" onClick={handleLeave}>← Leave</Button>
          </div>
        </div>

        {/* Board area */}
        <div className="flex-1 min-h-0 relative">
          <BuildCostsCard />
          <HexBoard />
        </div>

        {/* Bottom tab bar */}
        <div className="shrink-0 border-t border-border bg-card/80 backdrop-blur-sm">
          {/* Tab buttons */}
          <div className="flex border-b border-border/50">
            {(['actions', 'players', 'log'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setMobilePanel(prev => prev === tab ? null : tab)}
                className={`flex-1 py-2 text-xs font-medium transition-colors ${
                  mobilePanel === tab
                    ? 'text-primary border-b-2 border-primary bg-primary/5'
                    : 'text-muted-foreground'
                }`}
              >
                {tab === 'actions' ? '⚡ Actions' : tab === 'players' ? '👥 Players' : '📜 Log'}
              </button>
            ))}
          </div>

          {/* Panel content */}
          {mobilePanel && (
            <div className="max-h-[40dvh] overflow-y-auto p-2 space-y-2">
              {mobilePanel === 'actions' && (
                <>
                  {roomCode && (
                    <div className="bg-accent/10 border border-accent/30 rounded-lg px-3 py-1 text-center">
                      <span className="text-xs text-muted-foreground">Room: </span>
                      <span className="font-mono font-bold tracking-widest text-accent text-sm">{roomCode}</span>
                    </div>
                  )}
                  {isMapVote ? <MapVoteBanner /> : isNumberVote ? <NumberVoteBanner /> : <ActionTray />}
                </>
              )}
              {mobilePanel === 'players' && <PlayerPanel />}
              {mobilePanel === 'log' && <GameLog />}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Desktop layout
  return (
    <div className="h-screen flex flex-row bg-background overflow-hidden">
      <div className="flex-1 min-h-0 relative">
        <BuildCostsCard />
        <HexBoard />
        <div className="absolute bottom-3 left-3 w-72 max-h-48 overflow-y-auto bg-card/90 backdrop-blur-sm border border-border rounded-xl shadow-lg p-2">
          <GameLog />
        </div>
      </div>
      <div className="w-80 h-screen overflow-y-auto border-l border-border bg-card/30 p-3 space-y-3">
        {sidebarContent}
      </div>
    </div>
  );
};

export default Game;
