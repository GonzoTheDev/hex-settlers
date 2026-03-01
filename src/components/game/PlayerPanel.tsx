import { useGameStore } from '@/stores/gameStore';
import { ALL_RESOURCES, PLAYER_COLORS } from '@/engine/types';
import { getVictoryPoints } from '@/engine/game';
import { cn } from '@/lib/utils';

const RES_ICON: Record<string, string> = { wood: '🪵', wheat: '🌾', sheep: '🐑', brick: '🧱', ore: '⛏️' };

export function PlayerPanel() {
  const state = useGameStore(s => s.state);
  if (!state) return null;

  return (
    <div className="space-y-2">
      {state.players.map(p => {
        const active = p.id === state.currentPlayer;
        const vp = getVictoryPoints(state, p.id);
        return (
          <div key={p.id} className={cn("rounded-lg border p-3 transition-all", active ? "ring-2 ring-accent bg-card shadow-md" : "bg-card/50")}>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <div className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: p.color }} />
                <span className="font-bold text-sm text-card-foreground">{p.name}</span>
                {active && <span className="text-xs text-accent font-semibold">◀</span>}
              </div>
              <span className="font-bold text-card-foreground">{vp} VP</span>
            </div>
            <div className="grid grid-cols-5 gap-1 text-xs">
              {ALL_RESOURCES.map(r => (
                <div key={r} className="text-center bg-secondary/50 rounded px-1 py-0.5">
                  <div>{RES_ICON[r]}</div>
                  <div className="font-mono font-bold text-secondary-foreground">{p.resources[r]}</div>
                </div>
              ))}
            </div>
            <div className="flex gap-1 mt-1.5 flex-wrap text-xs text-muted-foreground">
              {p.hasLongestRoad && <span className="bg-accent/20 text-accent-foreground px-1 rounded">🛤 Longest</span>}
              {p.hasLargestArmy && <span className="bg-accent/20 text-accent-foreground px-1 rounded">⚔️ Largest</span>}
              <span>🃏{p.devCards.length}</span>
              <span>⚔️{p.knightsPlayed}</span>
              <span>🛤{p.longestRoadLength}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
