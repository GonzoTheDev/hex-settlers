import { useState } from 'react';
import { BUILD_COSTS } from '@/engine/types';
import { useGameStore } from '@/stores/gameStore';

const RES: Record<string, { icon: string; label: string }> = {
  wood: { icon: '🪵', label: 'Wood' },
  brick: { icon: '🧱', label: 'Brick' },
  wheat: { icon: '🌾', label: 'Wheat' },
  sheep: { icon: '🐑', label: 'Sheep' },
  ore: { icon: '⛏️', label: 'Ore' },
};

const ITEMS = [
  { key: 'road', emoji: '🛤️', label: 'Road' },
  { key: 'settlement', emoji: '🏠', label: 'Settlement' },
  { key: 'city', emoji: '🏰', label: 'City' },
  { key: 'dev_card', emoji: '🃏', label: 'Dev Card' },
];

const ALL_RES = ['wood', 'brick', 'wheat', 'sheep', 'ore'] as const;

export function BuildCostsCard() {
  const [open, setOpen] = useState(false);
  const state = useGameStore(s => s.state);
  const networkMode = useGameStore(s => s.networkMode);
  const localPlayerId = useGameStore(s => s.localPlayerId);

  if (!state) return null;

  const playerColor = networkMode === 'local'
    ? state.players[state.currentPlayer].color
    : state.players[localPlayerId]?.color ?? state.players[0].color;

  return (
    <div className="absolute top-3 left-3 z-20">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-10 h-10 rounded-xl bg-card/90 backdrop-blur-sm border border-border flex items-center justify-center text-lg shadow-md hover:scale-105 active:scale-95 transition-all"
        title="Build costs"
      >
        {open ? '✕' : '📋'}
      </button>

      {open && (
        <div
          className="mt-2 rounded-xl bg-card/95 backdrop-blur-md shadow-xl overflow-hidden"
          style={{ borderWidth: 2, borderStyle: 'solid', borderColor: playerColor, boxShadow: `0 4px 20px -4px ${playerColor}44` }}
        >
          <div
            className="px-3 py-2 text-center"
            style={{ background: `linear-gradient(135deg, ${playerColor}22, ${playerColor}11)` }}
          >
            <h3 className="font-bold text-sm text-card-foreground tracking-wide uppercase">Build Costs</h3>
          </div>

          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border/60">
                <th className="py-1.5 px-2 text-left text-muted-foreground font-medium"></th>
                {ALL_RES.map(r => (
                  <th key={r} className="py-1.5 px-1.5 text-center" title={RES[r].label}>
                    <span className="text-sm">{RES[r].icon}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ITEMS.map(({ key, emoji, label }, i) => {
                const cost = BUILD_COSTS[key] || {};
                return (
                  <tr key={key} className={i % 2 === 0 ? 'bg-muted/30' : ''}>
                    <td className="py-1.5 px-2 font-semibold text-card-foreground whitespace-nowrap">
                      {emoji} {label}
                    </td>
                    {ALL_RES.map(r => (
                      <td key={r} className="py-1.5 px-1.5 text-center font-bold text-card-foreground">
                        {cost[r] ? cost[r] : <span className="text-muted-foreground/40">–</span>}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
