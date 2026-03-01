import { useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { BUILD_COSTS, canAfford } from '@/engine/types';
import { Button } from '@/components/ui/button';
import { TradeDialog } from './TradeDialog';
import { DevCardDialog } from './DevCardDialog';
import { DiscardDialog } from './DiscardDialog';

export function ActionTray() {
  const state = useGameStore(s => s.state);
  const mode = useGameStore(s => s.mode);
  const { rollDice, endTurn, enterBuildRoad, enterBuildSettlement, enterBuildCity, buyDevCard, cancelMode, selectStealTarget } = useGameStore();
  const [showTrade, setShowTrade] = useState(false);
  const [showDev, setShowDev] = useState(false);

  if (!state) return null;
  const p = state.players[state.currentPlayer];
  const isSetup = state.phase.startsWith('setup');
  const isMain = state.phase === 'main';

  return (
    <div className="space-y-3">
      <div className="bg-primary text-primary-foreground px-3 py-2 rounded-lg text-center">
        <div className="font-bold text-sm">{p.name}'s Turn</div>
        <div className="text-xs opacity-80">
          {isSetup && 'Setup — Place settlement & road'}
          {state.phase === 'roll' && 'Roll the dice!'}
          {state.phase === 'robber_discard' && 'Discard excess cards'}
          {state.phase === 'robber_move' && 'Move the bandit to a hex!'}
          {state.phase === 'robber_steal' && 'Choose who to steal from'}
          {isMain && (mode === 'road_building' ? `Place roads (${state.roadBuildingLeft} left)` : 'Trade, build, or end turn')}
          {state.phase === 'finished' && `🎉 ${state.players[state.winner!]?.name} wins!`}
        </div>
      </div>

      {state.dice && (
        <div className="flex justify-center gap-2">
          {state.dice.map((d, i) => (
            <div key={i} className="w-10 h-10 bg-card border-2 border-border rounded-lg flex items-center justify-center text-lg font-bold text-card-foreground">{d}</div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {state.phase === 'roll' && <Button onClick={rollDice} className="col-span-2">🎲 Roll Dice</Button>}

        {isMain && !['place_road', 'place_settlement', 'place_city', 'road_building', 'move_robber'].includes(mode) && (
          <>
            <Button variant="outline" size="sm" onClick={enterBuildRoad}
              disabled={!canAfford(p.resources, BUILD_COSTS.road) || p.roadsLeft === 0}>🛤 Road</Button>
            <Button variant="outline" size="sm" onClick={enterBuildSettlement}
              disabled={!canAfford(p.resources, BUILD_COSTS.settlement) || p.settlementsLeft === 0}>🏠 Settlement</Button>
            <Button variant="outline" size="sm" onClick={enterBuildCity}
              disabled={!canAfford(p.resources, BUILD_COSTS.city) || p.citiesLeft === 0}>🏰 City</Button>
            <Button variant="outline" size="sm" onClick={buyDevCard}
              disabled={!canAfford(p.resources, BUILD_COSTS.dev_card) || state.devCardDeck.length === 0}>🃏 Dev Card</Button>
            <Button variant="outline" size="sm" onClick={() => setShowTrade(true)}>🔄 Trade</Button>
            <Button variant="outline" size="sm" onClick={() => setShowDev(true)}
              disabled={p.devCards.filter(c => c !== 'victory_point').length === 0 || p.devCardPlayedThisTurn}>⚡ Play Card</Button>
            <Button onClick={endTurn} className="col-span-2" variant="secondary">✅ End Turn</Button>
          </>
        )}

        {['place_road', 'place_settlement', 'place_city'].includes(mode) && (
          <Button variant="ghost" size="sm" onClick={cancelMode} className="col-span-2">Cancel</Button>
        )}
      </div>

      {state.phase === 'robber_steal' && (
        <div className="space-y-1">
          <p className="text-sm text-center text-card-foreground">Steal from:</p>
          {state.stealTargets.map(id => (
            <Button key={id} onClick={() => selectStealTarget(id)} variant="outline" className="w-full" size="sm">
              {state.players[id].name}
            </Button>
          ))}
        </div>
      )}

      {state.phase === 'robber_discard' && state.pendingDiscards.map(id => (
        <DiscardDialog key={id} playerId={id} />
      ))}

      {showTrade && <TradeDialog onClose={() => setShowTrade(false)} />}
      {showDev && <DevCardDialog onClose={() => setShowDev(false)} />}
    </div>
  );
}
