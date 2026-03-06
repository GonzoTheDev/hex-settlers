import { useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { ALL_RESOURCES, ResourceType, totalResources } from '@/engine/types';
import { Button } from '@/components/ui/button';

const RI: Record<string, string> = { wood: '🌲', wheat: '🌾', sheep: '🐑', brick: '🧱', ore: '⛏️' };

export function DiscardDialog({ playerId }: { playerId: number }) {
  const state = useGameStore(s => s.state);
  const submitDiscard = useGameStore(s => s.submitDiscard);
  const [d, setD] = useState<Record<ResourceType, number>>({ wood: 0, wheat: 0, sheep: 0, brick: 0, ore: 0 });

  if (!state) return null;
  const p = state.players[playerId];
  const needed = Math.floor(totalResources(p.resources) / 2);
  const selected = Object.values(d).reduce((a, b) => a + b, 0);

  return (
    <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-3 space-y-2">
      <p className="text-sm font-bold text-destructive">{p.name}: Discard {needed} cards</p>
      <div className="grid grid-cols-5 gap-1">
        {ALL_RESOURCES.map(r => (
          <div key={r} className="text-center">
            <div className="text-sm">{RI[r]}</div>
            <div className="text-xs text-card-foreground">{p.resources[r]}</div>
            <div className="flex items-center justify-center gap-0.5">
              <button className="w-5 h-5 bg-secondary rounded text-xs text-secondary-foreground"
                onClick={() => setD(prev => ({ ...prev, [r]: Math.max(0, prev[r] - 1) }))}>-</button>
              <span className="text-xs font-bold text-card-foreground w-3 text-center">{d[r]}</span>
              <button className="w-5 h-5 bg-secondary rounded text-xs text-secondary-foreground"
                onClick={() => setD(prev => ({ ...prev, [r]: Math.min(p.resources[r], prev[r] + 1) }))}
                disabled={d[r] >= p.resources[r] || selected >= needed}>+</button>
            </div>
          </div>
        ))}
      </div>
      <Button size="sm" className="w-full" disabled={selected !== needed}
        onClick={() => submitDiscard(playerId, d)}>Discard ({selected}/{needed})</Button>
    </div>
  );
}
