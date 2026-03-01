import { useState } from 'react';
import { BUILD_COSTS } from '@/engine/types';
import { useGameStore } from '@/stores/gameStore';

const RESOURCE_ICONS: Record<string, string> = {
  wood: '🪵', brick: '🧱', wheat: '🌾', sheep: '🐑', ore: '⛏️',
};

const BUILD_LABELS: Record<string, { emoji: string; label: string }> = {
  road: { emoji: '🛤', label: 'Road' },
  settlement: { emoji: '🏠', label: 'Settlement' },
  city: { emoji: '🏰', label: 'City' },
  dev_card: { emoji: '🃏', label: 'Dev Card' },
};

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
        className="w-9 h-9 rounded-lg bg-card/90 backdrop-blur-sm border border-border flex items-center justify-center text-lg shadow-md hover:bg-card transition-colors"
        title="Build costs"
      >
        📋
      </button>

      {open && (
        <div
          className="mt-2 rounded-lg bg-card/95 backdrop-blur-sm p-3 shadow-lg w-52 border-2"
          style={{ borderColor: playerColor }}
        >
          <h3 className="font-bold text-sm text-card-foreground mb-2">Build Costs</h3>
          <div className="space-y-2">
            {Object.entries(BUILD_COSTS).map(([key, cost]) => {
              const info = BUILD_LABELS[key];
              if (!info) return null;
              return (
                <div key={key} className="flex items-center gap-2">
                  <span className="text-sm w-24 text-card-foreground">
                    {info.emoji} {info.label}
                  </span>
                  <div className="flex gap-1">
                    {Object.entries(cost).map(([res, count]) => (
                      <span key={res} className="text-xs" title={res}>
                        {RESOURCE_ICONS[res]}×{count}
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
