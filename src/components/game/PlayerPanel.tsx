import { useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { ALL_RESOURCES, DevCardType } from '@/engine/types';
import { getVictoryPoints, getPublicVictoryPoints } from '@/engine/game';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

const RES_ICON: Record<string, string> = { wood: '🌲', wheat: '🌾', sheep: '🐑', brick: '🧱', ore: '⛏️' };

const DEV_CARD_INFO: Record<DevCardType, { name: string; icon: string; desc: string }> = {
  knight: { name: 'Knight', icon: '⚔️', desc: 'Move the robber to any hex and steal a resource from an adjacent player.' },
  road_building: { name: 'Road Building', icon: '🛤', desc: 'Place 2 roads for free anywhere you can legally build.' },
  year_of_plenty: { name: 'Year of Plenty', icon: '🎁', desc: 'Take any 2 resources from the bank for free.' },
  monopoly: { name: 'Monopoly', icon: '💰', desc: 'Name a resource — every other player must give you all of that resource.' },
  victory_point: { name: 'Victory Point', icon: '⭐', desc: 'Worth 1 victory point. Kept secret until you win!' },
  demolish: { name: 'Demolish', icon: '💥', desc: 'Destroy 1 of your own cities, 1 settlement, or 2 roads. Pieces return to your pool to be rebuilt elsewhere.' },
};

export function PlayerPanel() {
  const state = useGameStore(s => s.state);
  const networkMode = useGameStore(s => s.networkMode);
  const localPlayerId = useGameStore(s => s.localPlayerId);
  if (!state) return null;

  const isLocal = networkMode === 'local';

  return (
    <div className="space-y-2">
      {(state.turnOrder.length > 0 ? state.turnOrder.map(id => state.players[id]) : state.players).map(p => {
        const active = p.id === state.currentPlayer;
        const isMe = isLocal || p.id === localPlayerId;
        const vp = isMe ? getVictoryPoints(state, p.id) : getPublicVictoryPoints(state, p.id);
        const totalCards = ALL_RESOURCES.reduce((s, r) => s + p.resources[r], 0);

        return (
          <div key={p.id} className={cn("rounded-lg border p-3 transition-all", p.resigned ? "opacity-40 grayscale" : "", active && !p.resigned ? "ring-2 ring-accent bg-card shadow-md" : "bg-card/50")}>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded-full" style={{ backgroundColor: p.color }} />
                <span className="font-bold text-sm text-card-foreground">{p.name}</span>
                {isMe && !isLocal && <span className="text-xs text-muted-foreground">(you)</span>}
                {active && <span className="text-sm text-accent font-semibold">◀</span>}
              </div>
              <span className="font-bold text-lg text-card-foreground">{vp} VP</span>
            </div>

            {isMe ? (
              <>
                <div className="grid grid-cols-5 gap-1 sm:gap-1.5 text-sm">
                  {ALL_RESOURCES.map(r => (
                    <div key={r} className="text-center bg-secondary/50 rounded px-1 sm:px-1.5 py-0.5 sm:py-1">
                      <div className="text-lg sm:text-2xl leading-tight">{RES_ICON[r]}</div>
                      <div className="font-mono font-bold text-secondary-foreground text-base sm:text-xl">{p.resources[r]}</div>
                    </div>
                  ))}
                </div>
                {p.devCards.length > 0 && (
                  <div className="mt-2">
                    <p className="text-xs text-muted-foreground mb-1">Dev Cards:</p>
                    <div className="flex gap-1.5 flex-wrap">
                      {p.devCards.map((card, i) => (
                        <DevCardChip key={`${card}-${i}`} card={card} />
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="flex gap-3 text-sm text-muted-foreground">
                <span className="text-lg">🃏</span> <span>{totalCards} cards</span>
                <span className="text-lg">📜</span> <span>{p.devCards.length} dev</span>
              </div>
            )}

            {/* Awards */}
            {(p.hasLongestRoad || p.hasLargestArmy) && (
              <div className="mt-2 space-y-0.5">
                {p.hasLongestRoad && <span className="block text-xs bg-accent/20 text-accent-foreground px-1.5 py-0.5 rounded">🛤 Longest Road</span>}
                {p.hasLargestArmy && <span className="block text-xs bg-accent/20 text-accent-foreground px-1.5 py-0.5 rounded">⚔️ Largest Army</span>}
              </div>
            )}

            {/* Stats row */}
            <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
              <span>⚔️ {p.knightsPlayed} knights</span>
              <span>📏 {p.longestRoadLength} roads</span>
            </div>

            {/* Pieces row */}
            <div className="flex items-center gap-2 mt-1.5">
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="flex items-center gap-1 bg-secondary/40 rounded px-2 py-1 cursor-default">
                    <span className="text-lg">🛣️</span>
                    <span className="font-mono font-bold text-sm text-secondary-foreground">{p.roadsLeft}</span>
                  </div>
                </TooltipTrigger>
                <TooltipContent>Roads left</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="flex items-center gap-1 bg-secondary/40 rounded px-2 py-1 cursor-default">
                    <span className="text-lg">🏠</span>
                    <span className="font-mono font-bold text-sm text-secondary-foreground">{p.settlementsLeft}</span>
                  </div>
                </TooltipTrigger>
                <TooltipContent>Settlements left</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <div className="flex items-center gap-1 bg-secondary/40 rounded px-2 py-1 cursor-default">
                    <span className="text-lg">🏰</span>
                    <span className="font-mono font-bold text-sm text-secondary-foreground">{p.citiesLeft}</span>
                  </div>
                </TooltipTrigger>
                <TooltipContent>Cities left</TooltipContent>
              </Tooltip>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function DevCardChip({ card }: { card: DevCardType }) {
  const info = DEV_CARD_INFO[card];
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className="bg-secondary/70 hover:bg-secondary border border-border rounded px-2 py-1.5 text-xl cursor-pointer transition-colors">
          {info.icon}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-3" side="top">
        <div className="space-y-1">
          <div className="font-bold text-sm">{info.icon} {info.name}</div>
          <p className="text-xs text-muted-foreground">{info.desc}</p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
