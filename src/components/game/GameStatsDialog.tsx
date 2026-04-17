import { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { BarChart3, Trophy, Swords, Route, Home, Building2, Dice5, ArrowRightLeft, ShieldAlert, Scroll, TrendingUp, TrendingDown } from 'lucide-react';
import { useGameStore } from '@/stores/gameStore';
import { ALL_RESOURCES, type ResourceType } from '@/engine/types';
import * as Engine from '@/engine/game';

const RES_ICON: Record<string, string> = {
  wood: '🌲', wheat: '🌾', sheep: '🐑', brick: '🧱', ore: '⛰️',
};

export function GameStatsDialog() {
  const state = useGameStore(s => s.state);
  const eloChanges = useGameStore(s => s.eloChanges);
  const playerAuthIds = useGameStore(s => s.playerAuthIds);
  const isRanked = useGameStore(s => s.isRanked);
  const [open, setOpen] = useState(false);

  if (!state || state.phase !== 'finished') return null;

  const hasStats = state.stats && state.stats.length > 0;
  const players = state.players;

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

  const getEloChange = (playerId: number): number | null => {
    if (!eloChanges) return null;
    const authId = playerAuthIds[playerId];
    if (!authId) return null;
    return eloChanges[authId] ?? null;
  };

  const placementPoints = (placement: number): number => {
    if (placement === 1) return 10;
    if (placement === 2) return 6;
    if (placement === 3) return 3;
    return 1;
  };

  // Tiebreaker: buildings placed first, then total resources collected
  const limits = state.pieceLimits ?? { settlements: 5, cities: 4, roads: 15 };
  const tieScore = (p: typeof players[0]): number => {
    const buildings = ((limits.settlements - p.settlementsLeft) * 1) + ((limits.cities - p.citiesLeft) * 2) + (limits.roads - p.roadsLeft);
    const totalResCollected = hasStats
      ? (Object.values(state.stats[p.id].resourcesReceived) as number[]).reduce((s, v) => s + v, 0)
      : (Object.values(p.resources) as number[]).reduce((s, v) => s + v, 0);
    return buildings * 10000 + totalResCollected;
  };

  // Sort players: winner first, active by VP desc + tiebreakers, resigned last
  const sortedPlayers = [...players].sort((a, b) => {
    if (state.winner === a.id) return -1;
    if (state.winner === b.id) return 1;
    if (a.resigned !== b.resigned) return a.resigned ? 1 : -1;
    if (a.resigned && b.resigned) return (b.resignedAt ?? 0) - (a.resignedAt ?? 0);
    const vpDiff = Engine.getVictoryPoints(state, b.id) - Engine.getVictoryPoints(state, a.id);
    if (vpDiff !== 0) return vpDiff;
    return tieScore(b) - tieScore(a);
  });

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

        <div className="space-y-3">
          {sortedPlayers.map((p, idx) => {
            const vp = Engine.getVictoryPoints(state, p.id);
            const isWinner = state.winner === p.id;
            const stats = hasStats ? state.stats[p.id] : null;
            const vpCards = p.devCards.filter(c => c === 'victory_point').length;
            const eloDelta = getEloChange(p.id);

            // Compute shared placement: same rank if same VP + same tieScore + same resigned status
            let placement = idx + 1;
            if (idx > 0) {
              const prev = sortedPlayers[idx - 1];
              const prevVp = Engine.getVictoryPoints(state, prev.id);
              if (vp === prevVp && p.resigned === prev.resigned && tieScore(p) === tieScore(prev)) {
                // Find the placement assigned to previous player by walking back
                let prevPlacement = idx; // idx is 0-based, prev is at idx-1 → placement idx
                for (let j = idx - 1; j >= 0; j--) {
                  const pp = sortedPlayers[j];
                  const ppVp = Engine.getVictoryPoints(state, pp.id);
                  if (ppVp === vp && pp.resigned === p.resigned && tieScore(pp) === tieScore(p)) {
                    prevPlacement = j + 1;
                  } else break;
                }
                placement = prevPlacement;
              }
            }
            const points = isRanked && state.winner !== null ? placementPoints(placement) : null;

            // Count buildings
            let settlements = 0, cities = 0;
            for (const v of Object.values(state.vertices)) {
              if (v.building?.player === p.id) {
                if (v.building.type === 'city') cities++;
                else settlements++;
              }
            }
            let roads = 0;
            for (const e of Object.values(state.edges)) {
              if (e.road?.player === p.id) roads++;
            }

            return (
              <div
                key={p.id}
                className={`rounded-lg border p-3 space-y-3 ${isWinner ? 'border-yellow-500/60 bg-yellow-500/5 ring-1 ring-yellow-500/20' : 'border-border'}`}
              >
                {/* Header */}
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-muted-foreground">#{placement}</span>
                  <div className="w-4 h-4 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                  <span className="font-bold text-foreground">{p.name}</span>
                  {isWinner && <Trophy className="h-4 w-4 text-yellow-500" />}
                  {p.resigned && <span className="text-xs text-destructive">(resigned)</span>}
                  <span className="ml-auto font-bold text-foreground">{vp} VP</span>
                  {points !== null && (
                    <span className="text-xs font-bold text-amber-400">+{points} pts</span>
                  )}
                  {eloDelta !== null && (
                    <span className={`flex items-center gap-0.5 text-xs font-bold ${eloDelta >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                      {eloDelta >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                      {eloDelta >= 0 ? '+' : ''}{eloDelta} elo
                    </span>
                  )}
                </div>

                {/* VP Breakdown */}
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="bg-secondary/50 rounded px-2 py-0.5 text-foreground">
                    <Home className="h-3 w-3 inline mr-0.5" /> {settlements} settlements
                  </span>
                  <span className="bg-secondary/50 rounded px-2 py-0.5 text-foreground">
                    <Building2 className="h-3 w-3 inline mr-0.5" /> {cities} cities
                  </span>
                  {vpCards > 0 && (
                    <span className="bg-purple-500/15 text-purple-300 rounded px-2 py-0.5">
                      🃏 {vpCards} secret VP card{vpCards > 1 ? 's' : ''}
                    </span>
                  )}
                  {p.hasLongestRoad && (
                    <span className="bg-blue-500/15 text-blue-300 rounded px-2 py-0.5">
                      <Route className="h-3 w-3 inline mr-0.5" /> Longest Road ({p.longestRoadLength})
                    </span>
                  )}
                  {p.hasLargestArmy && (
                    <span className="bg-red-500/15 text-red-300 rounded px-2 py-0.5">
                      <Swords className="h-3 w-3 inline mr-0.5" /> Largest Army ({p.knightsPlayed})
                    </span>
                  )}
                </div>

                {stats ? (
                  <div className="space-y-2">
                    {/* Resources received grid */}
                    <div className="bg-secondary/20 rounded-md p-2">
                      <div className="text-[11px] font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                        Resources Collected ({totalReceived(p.id)} total)
                      </div>
                      <div className="flex gap-3">
                        {ALL_RESOURCES.map(r => (
                          <div key={r} className="flex flex-col items-center">
                            <span className="text-sm">{RES_ICON[r]}</span>
                            <span className="text-xs font-bold text-foreground">{stats.resourcesReceived[r]}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Compact stats grid */}
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <Route className="h-3 w-3" /> Roads Built
                      </div>
                      <div className="text-foreground font-medium">{stats.roadsBuilt}</div>

                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <Dice5 className="h-3 w-3" /> Dice Rolls
                      </div>
                      <div className="text-foreground font-medium">
                        {stats.diceRolls.length} — fav: {mostCommonRoll(stats.diceRolls)}
                      </div>

                      {totalTraded(p.id) > 0 && (
                        <>
                          <div className="flex items-center gap-1.5 text-muted-foreground">
                            <ArrowRightLeft className="h-3 w-3" /> Traded Away
                          </div>
                          <div className="text-foreground font-medium">
                            {totalTraded(p.id)} resources
                          </div>
                        </>
                      )}

                      {totalDiscarded(p.id) > 0 && (
                        <>
                          <div className="flex items-center gap-1.5 text-muted-foreground">
                            <ShieldAlert className="h-3 w-3" /> Discarded
                          </div>
                          <div className="text-foreground font-medium">
                            {totalDiscarded(p.id)} resources
                          </div>
                        </>
                      )}

                      {(stats.resourcesStolen > 0 || stats.resourcesStolenFrom > 0) && (
                        <>
                          <div className="flex items-center gap-1.5 text-muted-foreground">
                            🦹 Robber
                          </div>
                          <div className="text-foreground font-medium">
                            Stole {stats.resourcesStolen}× · Lost {stats.resourcesStolenFrom}×
                          </div>
                        </>
                      )}

                      {stats.devCardsBought > 0 && (
                        <>
                          <div className="flex items-center gap-1.5 text-muted-foreground">
                            <Scroll className="h-3 w-3" /> Dev Cards
                          </div>
                          <div className="text-foreground font-medium">
                            {stats.devCardsBought} bought · {stats.knightsPlayed} knights
                            {stats.monopolyGains > 0 && ` · ${stats.monopolyGains} monopoly gains`}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-muted-foreground italic">Stats not available</div>
                )}
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
