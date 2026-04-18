import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { BarChart3, Trophy, Swords, Route, Home, Building2, Dice5, ArrowRightLeft, ShieldAlert, Scroll, Eye } from 'lucide-react';
import { GameSession } from '@/network/session';
import { isCompressed, type CompressedGameState } from '@/network/stateCompression';
import { ALL_RESOURCES } from '@/engine/types';
import type { GameState } from '@/engine/types';
import * as Engine from '@/engine/game';

const RES_ICON: Record<string, string> = {
  wood: '🌲', wheat: '🌾', sheep: '🐑', brick: '🧱', ore: '⛰️',
};

interface Props {
  roomCode: string;
  hostName: string;
  gameId: string;
  status: string;
  adminPassword: string;
}

/**
 * Admin live/final game stats viewer.
 * - For active games: joins the realtime channel as a passive listener.
 * - For finished games: fetches the persisted final compressed state from the DB
 *   (falls back to live channel if DB has no snapshot, e.g. older games).
 * Stats only need players, stats, vertices.building, edges.road, pieceLimits —
 * none of which require the static board topology, so compressed state is enough.
 */
export function LiveGameStatsDialog({ roomCode, hostName, gameId, status, adminPassword }: Props) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<GameState | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadedFromDb, setLoadedFromDb] = useState(false);

  const isFinished = status === 'finished';

  useEffect(() => {
    if (!open) return;
    let session: GameSession | null = null;
    let cancelled = false;

    (async () => {
      // 1. For finished games, try DB snapshot first.
      if (isFinished) {
        try {
          const res = await fetch(
            `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin?action=get_final_state&game_id=${gameId}`,
            { headers: { 'x-admin-password': adminPassword, 'apikey': import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY } },
          );
          const data = await res.json();
          if (cancelled) return;
          if (data?.final_state) {
            setState(data.final_state as GameState);
            setLoadedFromDb(true);
            return; // Don't bother joining the channel
          }
        } catch (e) {
          console.warn('get_final_state failed:', e);
        }
      }

      // 2. Otherwise (active game, or finished game with no DB snapshot), join channel.
      try {
        session = new GameSession(roomCode, (type, data) => {
          if (type !== 'state_update') return;
          const raw = data as GameState | CompressedGameState;
          const next = (isCompressed(raw) ? raw : raw) as unknown as GameState;
          setState(next);
        });
        await session.connect();
        if (cancelled) {
          session.disconnect();
          return;
        }
        setConnected(true);
      } catch (e) {
        setError((e as Error).message ?? 'Failed to connect');
      }
    })();

    return () => {
      cancelled = true;
      session?.disconnect();
      setConnected(false);
      setState(null);
      setError(null);
      setLoadedFromDb(false);
    };
  }, [open, roomCode, gameId, isFinished, adminPassword]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setOpen(true)}>
        <Eye className="h-4 w-4" /> {isFinished ? 'Final Stats' : 'Live Stats'}
      </Button>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <BarChart3 className="h-5 w-5" /> {isFinished ? 'Final Stats' : 'Live Stats'} — {roomCode}
            <span className="text-xs font-normal text-muted-foreground">host: {hostName}</span>
            {loadedFromDb && (
              <span className="ml-auto text-[10px] uppercase tracking-wide text-muted-foreground">📦 saved snapshot</span>
            )}
          </DialogTitle>
        </DialogHeader>

        {error && <div className="text-sm text-destructive">⚠️ {error}</div>}
        {!error && !state && (
          <div className="text-sm text-muted-foreground italic">
            {isFinished
              ? 'No saved snapshot for this game, and no players are still connected to broadcast it.'
              : (connected ? 'Connected — waiting for state broadcast from host…' : 'Connecting…')}
          </div>
        )}
        {state && <StatsView state={state} />}
      </DialogContent>
    </Dialog>
  );
}

function StatsView({ state }: { state: GameState }) {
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
  const sumRes = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);

  const limits = state.pieceLimits ?? { settlements: 5, cities: 4, roads: 15 };
  const tieScore = (p: typeof players[0]): number => {
    const buildings = ((limits.settlements - p.settlementsLeft) * 1) + ((limits.cities - p.citiesLeft) * 2) + (limits.roads - p.roadsLeft);
    const totalResCollected = hasStats
      ? sumRes(state.stats[p.id].resourcesReceived)
      : sumRes(p.resources);
    return buildings * 10000 + totalResCollected;
  };

  const sortedPlayers = [...players].sort((a, b) => {
    if (state.winner === a.id) return -1;
    if (state.winner === b.id) return 1;
    if (a.resigned !== b.resigned) return a.resigned ? 1 : -1;
    const vpDiff = Engine.getVictoryPoints(state, b.id) - Engine.getVictoryPoints(state, a.id);
    if (vpDiff !== 0) return vpDiff;
    return tieScore(b) - tieScore(a);
  });

  return (
    <div className="space-y-3">
      <div className="text-xs text-muted-foreground">
        Phase: <span className="font-mono text-foreground">{state.phase}</span>
        {' · '}Turn: <span className="font-mono text-foreground">{state.turnNumber}</span>
        {state.winner !== null && (
          <span className="ml-2 text-yellow-500 font-bold">🏆 Winner: P{state.winner + 1}</span>
        )}
      </div>

      {sortedPlayers.map(p => {
        const vp = Engine.getVictoryPoints(state, p.id);
        const isWinner = state.winner === p.id;
        const stats = hasStats ? state.stats[p.id] : null;
        const vpCards = p.devCards.filter(c => c === 'victory_point').length;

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
          <div key={p.id} className={`rounded-lg border p-3 space-y-3 ${isWinner ? 'border-yellow-500/60 bg-yellow-500/5 ring-1 ring-yellow-500/20' : 'border-border'}`}>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
              <span className="font-bold text-foreground">{p.name}</span>
              {isWinner && <Trophy className="h-4 w-4 text-yellow-500" />}
              {p.resigned && <span className="text-xs text-destructive">(resigned)</span>}
              <span className="ml-auto font-bold text-foreground">{vp} VP</span>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              <span className="bg-secondary/50 rounded px-2 py-0.5 text-foreground">
                <Home className="h-3 w-3 inline mr-0.5" /> {settlements} settlements
              </span>
              <span className="bg-secondary/50 rounded px-2 py-0.5 text-foreground">
                <Building2 className="h-3 w-3 inline mr-0.5" /> {cities} cities
              </span>
              <span className="bg-secondary/50 rounded px-2 py-0.5 text-foreground">
                <Route className="h-3 w-3 inline mr-0.5" /> {roads} roads
              </span>
              {vpCards > 0 && (
                <span className="bg-purple-500/15 text-purple-300 rounded px-2 py-0.5">
                  🃏 {vpCards} VP card{vpCards > 1 ? 's' : ''}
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

            <div className="bg-secondary/20 rounded-md p-2">
              <div className="text-[11px] font-medium text-muted-foreground mb-1.5">Final Hand</div>
              <div className="flex gap-3">
                {ALL_RESOURCES.map(r => (
                  <div key={r} className="flex flex-col items-center">
                    <span className="text-sm">{RES_ICON[r]}</span>
                    <span className="text-xs font-bold text-foreground">{p.resources[r]}</span>
                  </div>
                ))}
              </div>
            </div>

            {stats ? (
              <div className="space-y-2">
                <div className="bg-secondary/20 rounded-md p-2">
                  <div className="text-[11px] font-medium text-muted-foreground mb-1.5">
                    Resources Collected ({sumRes(stats.resourcesReceived)} total)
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

                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                  <div className="flex items-center gap-1.5 text-muted-foreground"><Route className="h-3 w-3" /> Roads Built</div>
                  <div className="text-foreground font-medium">{stats.roadsBuilt}</div>

                  <div className="flex items-center gap-1.5 text-muted-foreground"><Dice5 className="h-3 w-3" /> Dice Rolls</div>
                  <div className="text-foreground font-medium">
                    {stats.diceRolls.length} — fav: {mostCommonRoll(stats.diceRolls)}
                  </div>

                  {sumRes(stats.resourcesTraded) > 0 && (
                    <>
                      <div className="flex items-center gap-1.5 text-muted-foreground"><ArrowRightLeft className="h-3 w-3" /> Traded Away</div>
                      <div className="text-foreground font-medium">{sumRes(stats.resourcesTraded)} resources</div>
                    </>
                  )}

                  {sumRes(stats.resourcesDiscarded) > 0 && (
                    <>
                      <div className="flex items-center gap-1.5 text-muted-foreground"><ShieldAlert className="h-3 w-3" /> Discarded</div>
                      <div className="text-foreground font-medium">{sumRes(stats.resourcesDiscarded)} resources</div>
                    </>
                  )}

                  {(stats.resourcesStolen > 0 || stats.resourcesStolenFrom > 0) && (
                    <>
                      <div className="flex items-center gap-1.5 text-muted-foreground">🦹 Bandit</div>
                      <div className="text-foreground font-medium">
                        Stole {stats.resourcesStolen}× · Lost {stats.resourcesStolenFrom}×
                      </div>
                    </>
                  )}

                  {stats.devCardsBought > 0 && (
                    <>
                      <div className="flex items-center gap-1.5 text-muted-foreground"><Scroll className="h-3 w-3" /> Dev Cards</div>
                      <div className="text-foreground font-medium">
                        {stats.devCardsBought} bought · {stats.knightsPlayed} knights
                        {stats.monopolyGains > 0 && ` · ${stats.monopolyGains} monopoly gains`}
                      </div>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-xs text-muted-foreground italic">Stats not available.</div>
            )}
          </div>
        );
      })}
    </div>
  );
}
