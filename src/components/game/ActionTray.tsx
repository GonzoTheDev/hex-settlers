import { useState, useEffect, useRef } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { BUILD_COSTS, canAfford, ALL_RESOURCES } from '@/engine/types';
import { Button } from '@/components/ui/button';
import { TradeDialog } from './TradeDialog';
import { PlayerTradeDialog } from './PlayerTradeDialog';
import { DevCardDialog } from './DevCardDialog';
import { DiscardDialog } from './DiscardDialog';
import { TradeOfferBanner } from './TradeOfferBanner';
import { CancelVoteBanner } from './CancelVoteBanner';
import { TurnTimer } from './TurnTimer';
import { GameStatsDialog } from './GameStatsDialog';
import { playBell, playDiceRoll, playBuild, playWin } from '@/lib/sounds';

const RES_ICON: Record<string, string> = { wood: '🌲', wheat: '🌾', sheep: '🐑', brick: '🧱', ore: '⛏️' };

export function ActionTray() {
  const state = useGameStore(s => s.state);
  const mode = useGameStore(s => s.mode);
  const networkMode = useGameStore(s => s.networkMode);
  const localPlayerId = useGameStore(s => s.localPlayerId);
  const { rollDice, endTurn, enterBuildRoad, enterBuildSettlement, enterBuildCity, buyDevCard, cancelMode, selectStealTarget, claimDesertReward, startCancelVote } = useGameStore();
  const [showBankTrade, setShowBankTrade] = useState(false);
  const [showPlayerTrade, setShowPlayerTrade] = useState(false);
  const [showDev, setShowDev] = useState(false);
  const prevTurn = useRef<number | null>(null);
  const prevPhase = useRef<string | null>(null);

  const currentPlayer = state?.currentPlayer ?? 0;
  const phase = state?.phase ?? '';
  const isMyTurn = !state ? false : (networkMode === 'local' || currentPlayer === localPlayerId);
  const isRanked = useGameStore(s => s.isRanked);
  useEffect(() => {
    if (!state) return;
    if (phase === 'finished' && prevPhase.current !== 'finished') {
      playWin();
    } else if (prevTurn.current !== null && currentPlayer !== prevTurn.current && isMyTurn) {
      playBell();
    }
    prevTurn.current = currentPlayer;
    prevPhase.current = phase;
  }, [currentPlayer, phase, isMyTurn, state]);

  if (!state) return null;

  const p = state.players[state.currentPlayer];
  const isSetup = state.phase.startsWith('setup');
  const isMain = state.phase === 'main';
  const myPlayer = networkMode === 'local' ? p : state.players[localPlayerId];

  return (
    <div className="space-y-3">
      <div className="bg-primary text-primary-foreground px-3 py-2 rounded-lg text-center">
        <div className="font-bold text-sm">{p.name}'s Turn</div>
        <div className="text-xs opacity-80">
          {isSetup && 'Setup — Place settlement & road'}
          {state.phase === 'roll' && (isMyTurn ? 'Roll the dice!' : `Waiting for ${p.name}…`)}
          {state.phase === 'robber_discard' && 'Discard excess cards'}
          {state.phase === 'robber_move' && (isMyTurn ? 'Drag a bandit to a new hex!' : `${p.name} is moving the bandit…`)}
          {state.phase === 'robber_steal' && (isMyTurn ? 'Choose who to steal from' : `${p.name} is stealing…`)}
          {state.phase === 'robber_desert_reward' && (isMyTurn ? '🏜️ Choose a free resource!' : `${p.name} is choosing a reward…`)}
          {isMain && (isMyTurn
            ? (mode === 'road_building' ? `Place roads (${state.roadBuildingLeft} left)` : 'Trade, build, or end turn')
            : `Waiting for ${p.name}…`)}
          {state.phase === 'finished' && `🎉 ${state.players[state.winner!]?.name} wins!`}
        </div>
      </div>

      {state.phase === 'finished' && (
        <div className="flex justify-center">
          <GameStatsDialog />
        </div>
      )}

      {state.phase !== 'finished' && isRanked && !state.cancelVote?.active && (() => {
        const myId = networkMode === 'local' ? state.currentPlayer : localPlayerId;
        const used = state.cancelVote?.initiationsUsed?.[myId] ?? 0;
        return used < 2 && !state.players[myId]?.resigned;
      })() && (
        <div className="flex justify-center">
          <Button variant="ghost" size="sm" className="text-xs text-muted-foreground" onClick={startCancelVote}>
            🗳️ Vote to Cancel Game
          </Button>
        </div>
      )}

      <TurnTimer />

      {state.dice && (
        <div className="flex justify-center gap-2">
          {state.dice.map((d, i) => (
            <div key={i} className="w-10 h-10 bg-card border-2 border-border rounded-lg flex items-center justify-center text-lg font-bold text-card-foreground">{d}</div>
          ))}
        </div>
      )}

      {/* Desert reward resource picker */}
      {state.phase === 'robber_desert_reward' && isMyTurn && (
        <div className="space-y-2">
          <p className="text-sm text-center text-card-foreground">🏜️ Bandit moved to desert! Pick a free resource:</p>
          <div className="grid grid-cols-5 gap-1">
            {ALL_RESOURCES.map(r => (
              <Button key={r} variant="outline" size="sm" onClick={() => claimDesertReward(r)} className="text-lg">
                {RES_ICON[r]}
              </Button>
            ))}
          </div>
        </div>
      )}

      {isMyTurn && (
        <div className="grid grid-cols-2 gap-2">
          {state.phase === 'roll' && <Button onClick={() => { playDiceRoll(); rollDice(); }} className="col-span-2">🎲 Roll Dice</Button>}

          {isMain && !['place_road', 'place_settlement', 'place_city', 'road_building', 'move_robber'].includes(mode) && (
            <>
              <Button variant="outline" size="sm" onClick={enterBuildRoad}
                disabled={!canAfford(myPlayer.resources, BUILD_COSTS.road) || myPlayer.roadsLeft === 0}>🛤 Road</Button>
              <Button variant="outline" size="sm" onClick={enterBuildSettlement}
                disabled={!canAfford(myPlayer.resources, BUILD_COSTS.settlement) || myPlayer.settlementsLeft === 0}
                title={`Settlements left: ${myPlayer.settlementsLeft}`}>🏠 Settlement</Button>
              <Button variant="outline" size="sm" onClick={enterBuildCity}
                disabled={!canAfford(myPlayer.resources, BUILD_COSTS.city) || myPlayer.citiesLeft === 0}>🏰 City</Button>
              <Button variant="outline" size="sm" onClick={buyDevCard}
                disabled={!canAfford(myPlayer.resources, BUILD_COSTS.dev_card)}>🃏 Dev Card</Button>
              <Button variant="outline" size="sm" onClick={() => setShowBankTrade(true)}>🏦 Bank</Button>
              <Button variant="outline" size="sm" onClick={() => setShowPlayerTrade(true)}>🤝 Trade</Button>
              <Button variant="outline" size="sm" onClick={() => setShowDev(true)}
                disabled={(() => {
                  const allCards = myPlayer.devCards.filter(c => c !== 'victory_point');
                  const bought = [...myPlayer.devCardsBoughtThisTurn];
                  const playable = allCards.filter(c => { const bi = bought.indexOf(c); if (bi !== -1) { bought.splice(bi, 1); return false; } return true; });
                  return playable.length === 0 || myPlayer.devCardPlayedThisTurn;
                })()}>⚡ Play Card</Button>
              <Button onClick={endTurn} className="col-span-2" variant="secondary">✅ End Turn</Button>
            </>
          )}

          {['place_road', 'place_settlement', 'place_city'].includes(mode) && (
            <Button variant="ghost" size="sm" onClick={cancelMode} className="col-span-2">Cancel</Button>
          )}
        </div>
      )}

      {state.phase === 'robber_steal' && isMyTurn && (
        <div className="space-y-1">
          <p className="text-sm text-center text-card-foreground">Steal from:</p>
          {state.stealTargets.map(id => (
            <Button key={id} onClick={() => selectStealTarget(id)} variant="outline" className="w-full" size="sm">
              {state.players[id].name}
            </Button>
          ))}
        </div>
      )}

      {state.phase === 'robber_discard' && state.pendingDiscards
        .filter(id => networkMode === 'local' || id === localPlayerId)
        .map(id => <DiscardDialog key={id} playerId={id} />)}

      <CancelVoteBanner />
      <TradeOfferBanner />

      {showBankTrade && <TradeDialog onClose={() => setShowBankTrade(false)} />}
      {showPlayerTrade && <PlayerTradeDialog onClose={() => setShowPlayerTrade(false)} />}
      {showDev && <DevCardDialog onClose={() => setShowDev(false)} />}
    </div>
  );
}
