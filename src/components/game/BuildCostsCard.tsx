import { useState } from 'react';
import { BUILD_COSTS } from '@/engine/types';
import { useGameStore } from '@/stores/gameStore';

const RESOURCE_ICONS: Record<string, { icon: string; label: string }> = {
  wood: { icon: '🪵', label: 'Wood' },
  brick: { icon: '🧱', label: 'Brick' },
  wheat: { icon: '🌾', label: 'Wheat' },
  sheep: { icon: '🐑', label: 'Sheep' },
  ore: { icon: '⛏️', label: 'Ore' },
};

const BUILD_ITEMS = [
  { key: 'road', emoji: '🛤️', label: 'Road' },
  { key: 'settlement', emoji: '🏠', label: 'Settlement' },
  { key: 'city', emoji: '🏰', label: 'City' },
  { key: 'dev_card', emoji: '🃏', label: 'Dev Card' },
];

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
          className="mt-2 rounded-xl bg-card/95 backdrop-blur-md shadow-xl w-64 overflow-hidden"
          style={{ borderWidth: 2, borderStyle: 'solid', borderColor: playerColor, boxShadow: `0 4px 20px -4px ${playerColor}44` }}
        >
          {/* Header */}
          <div
            className="px-3 py-2 text-center"
            style={{ background: `linear-gradient(135deg, ${playerColor}22, ${playerColor}11)` }}
          >
            <h3 className="font-bold text-sm text-card-foreground tracking-wide uppercase">Build Costs</h3>
          </div>

          {/* Items */}
          <div className="p-2 space-y-1">
            {BUILD_ITEMS.map(({ key, emoji, label }) => {
              const cost = BUILD_COSTS[key];
              if (!cost) return null;
              return (
                <div
                  key={key}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 bg-muted/40 hover:bg-muted/70 transition-colors"
                >
                  <span className="text-base">{emoji}</span>
                  <span className="text-xs font-semibold text-card-foreground flex-1">{label}</span>
                  <div className="flex gap-1.5">
                    {Object.entries(cost).map(([res, count]) => (
                      <span
                        key={res}
                        className="inline-flex items-center gap-0.5 bg-card rounded-md px-1.5 py-0.5 text-xs border border-border/60"
                        title={RESOURCE_ICONS[res]?.label}
                      >
                        <span className="text-sm leading-none">{RESOURCE_ICONS[res]?.icon}</span>
                        <span className="font-bold text-card-foreground">{count}</span>
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
