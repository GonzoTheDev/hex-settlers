import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { BarChart3 } from 'lucide-react';
import { useGameStore } from '@/stores/gameStore';
import { ALL_RESOURCES, type ResourceType } from '@/engine/types';
import * as Engine from '@/engine/game';

const RES_ICON: Record<string, string> = {
  wood: '🌲', wheat: '🌾', sheep: '🐑', brick: '🧱', ore: '⛰️',
};

export function GameStatsDialog() {
  const state = useGameStore(s => s.state);
  const [open, setOpen] = useState(false);

  if (!state || state.phase !== 'finished') return null;

  // Handle older games that may not have stats
  const hasStats = state.stats && state.stats.length > 0;

  const players = state.players;

  // Compute most common dice roll per player
  const mostCommonRoll = (rolls: number[]) => {
    if (!rolls || rolls.length === 0) return '—';
    const counts: Record<number, number> = {};
    for (const r of rolls) counts[r] = (counts[r] || 0) + 1;
    const max = Math.max(...Object.values(counts));
    const roll = Object.entries(counts).find(([, c]) => c === max)?.[0];
    return roll ? `${roll} (×${max})` : '—';
  };

  const totalReceived = (pid: number) => {
    if (!hasStats) return 0;
    return Object.values(state.stats[pid].resourcesReceived).reduce((a, b) => a + b, 0);
  };

  const totalDiscarded = (pid: number) => {
    if (!hasStats) return 0;
    return Object.values(state.stats[pid].resourcesDiscarded).reduce((a, b) => a + b, 0);
  };

  const totalTraded = (pid: number) => {
    if (!hasStats) return 0;
    return Object.values(state.stats[pid].resourcesTraded).reduce((a, b) => a + b, 0);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5">
          <BarChart3 className="h-4 w-4" />
          Game Stats
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <BarChart3 className="h-5 w-5" /> Game Statistics
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {players.map(p => {
            const vp = Engine.getVictoryPoints(state, p.id);
            const isWinner = state.winner === p.id;
            const stats = hasStats ? state.stats[p.id] : null;

            return (
              <div
                key={p.id}
                className={`rounded-lg border p-3 space-y-2 ${isWinner ? 'border-yellow-500/50 bg-yellow-500/5' : 'border-border'}`}
              >
                {/* Player header */}
                <div className="flex items-center gap-2">
                  <div className="w-4 h-4 rounded-full" style={{ backgroundColor: p.color }} />
                  <span className="font-bold text-foreground">{p.name}</span>
                  {isWinner && <span className="text-yellow-500 text-sm">🏆 Winner</span>}
                  <span className="ml-auto text-sm text-muted-foreground">{vp} VP</span>
                </div>

                {stats ? (
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                    {/* Resources received */}
                    <div className="col-span-2 font-medium text-muted-foreground mt-1">Resources Received ({totalReceived(p.id)} total)</div>
                    <div className="col-span-2 flex gap-3 flex-wrap">
                      {ALL_RESOURCES.map(r => (
                        <span key={r} className="flex items-center gap-0.5">
                          {RES_ICON[r]} <span className="text-foreground">{stats.resourcesReceived[r]}</span>
                        </span>
                      ))}
                    </div>

                    {/* Resources traded away */}
                    {totalTraded(p.id) > 0 && (
                      <>
                        <div className="col-span-2 font-medium text-muted-foreground mt-1">Traded Away ({totalTraded(p.id)} total)</div>
                        <div className="col-span-2 flex gap-3 flex-wrap">
                          {ALL_RESOURCES.filter(r => stats.resourcesTraded[r] > 0).map(r => (
                            <span key={r} className="flex items-center gap-0.5">
                              {RES_ICON[r]} <span className="text-foreground">{stats.resourcesTraded[r]}</span>
                            </span>
                          ))}
                        </div>
                      </>
                    )}

                    {/* Resources discarded */}
                    {totalDiscarded(p.id) > 0 && (
                      <>
                        <div className="col-span-2 font-medium text-muted-foreground mt-1">Discarded to Robber ({totalDiscarded(p.id)} total)</div>
                        <div className="col-span-2 flex gap-3 flex-wrap">
                          {ALL_RESOURCES.filter(r => stats.resourcesDiscarded[r] > 0).map(r => (
                            <span key={r} className="flex items-center gap-0.5">
                              {RES_ICON[r]} <span className="text-foreground">{stats.resourcesDiscarded[r]}</span>
                            </span>
                          ))}
                        </div>
                      </>
                    )}

                    {/* Dice */}
                    <div className="text-muted-foreground">🎲 Dice Rolls</div>
                    <div className="text-foreground">{stats.diceRolls.length} rolls — most common: {mostCommonRoll(stats.diceRolls)}</div>

                    {/* Buildings */}
                    <div className="text-muted-foreground">🏗️ Built</div>
                    <div className="text-foreground">
                      {stats.roadsBuilt} roads, {stats.settlementsBuilt} settlements, {stats.citiesBuilt} cities
                    </div>

                    {/* Steals */}
                    {(stats.resourcesStolen > 0 || stats.resourcesStolenFrom > 0) && (
                      <>
                        <div className="text-muted-foreground">🦹 Robber</div>
                        <div className="text-foreground">
                          Stole {stats.resourcesStolen}× · Robbed {stats.resourcesStolenFrom}×
                        </div>
                      </>
                    )}

                    {/* Dev cards */}
                    {stats.devCardsBought > 0 && (
                      <>
                        <div className="text-muted-foreground">🃏 Dev Cards</div>
                        <div className="text-foreground">
                          {stats.devCardsBought} bought · {stats.knightsPlayed} knights
                          {stats.monopolyGains > 0 && ` · ${stats.monopolyGains} monopoly gains`}
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground italic">Stats not available for this game</div>
                )}
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
