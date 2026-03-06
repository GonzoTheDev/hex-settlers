import { useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { ALL_RESOURCES, ResourceType } from '@/engine/types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const RI: Record<string, string> = { wood: '🌲', wheat: '🌾', sheep: '🐑', brick: '🧱', ore: '⛏️' };

export function PlayerTradeDialog({ onClose }: { onClose: () => void }) {
  const state = useGameStore(s => s.state);
  const networkMode = useGameStore(s => s.networkMode);
  const localPlayerId = useGameStore(s => s.localPlayerId);
  const proposeTrade = useGameStore(s => s.proposeTrade);

  const [offer, setOffer] = useState<Record<ResourceType, number>>({ wood: 0, wheat: 0, sheep: 0, brick: 0, ore: 0 });
  const [want, setWant] = useState<Record<ResourceType, number>>({ wood: 0, wheat: 0, sheep: 0, brick: 0, ore: 0 });

  if (!state) return null;
  const pid = networkMode === 'local' ? state.currentPlayer : localPlayerId;
  const me = state.players[pid];

  const hasOffer = ALL_RESOURCES.some(r => offer[r] > 0);
  const hasWant = ALL_RESOURCES.some(r => want[r] > 0);
  const canAffordOffer = ALL_RESOURCES.every(r => me.resources[r] >= offer[r]);

  const handlePropose = () => {
    if (hasOffer && hasWant && canAffordOffer) {
      proposeTrade(offer, want);
      onClose();
    }
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Propose Trade to Players</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div>
            <p className="text-sm font-medium mb-2 text-card-foreground">I give:</p>
            <div className="flex gap-1">
              {ALL_RESOURCES.map(r => (
                <div key={r} className="flex flex-col items-center gap-1">
                  <span className="text-sm">{RI[r]}</span>
                  <div className="flex items-center gap-0.5">
                    <button onClick={() => setOffer(o => ({ ...o, [r]: Math.max(0, o[r] - 1) }))}
                      className="w-5 h-5 rounded border border-border text-xs flex items-center justify-center hover:bg-secondary">-</button>
                    <span className={`text-xs font-mono w-4 text-center ${offer[r] > me.resources[r] ? 'text-destructive' : 'text-card-foreground'}`}>{offer[r]}</span>
                    <button onClick={() => setOffer(o => ({ ...o, [r]: Math.min(me.resources[r], o[r] + 1) }))}
                      className="w-5 h-5 rounded border border-border text-xs flex items-center justify-center hover:bg-secondary">+</button>
                  </div>
                  <span className="text-[10px] text-muted-foreground">({me.resources[r]})</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <p className="text-sm font-medium mb-2 text-card-foreground">I want:</p>
            <div className="flex gap-1">
              {ALL_RESOURCES.map(r => (
                <div key={r} className="flex flex-col items-center gap-1">
                  <span className="text-sm">{RI[r]}</span>
                  <div className="flex items-center gap-0.5">
                    <button onClick={() => setWant(w => ({ ...w, [r]: Math.max(0, w[r] - 1) }))}
                      className="w-5 h-5 rounded border border-border text-xs flex items-center justify-center hover:bg-secondary">-</button>
                    <span className="text-xs font-mono w-4 text-center text-card-foreground">{want[r]}</span>
                    <button onClick={() => setWant(w => ({ ...w, [r]: w[r] + 1 }))}
                      className="w-5 h-5 rounded border border-border text-xs flex items-center justify-center hover:bg-secondary">+</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <Button onClick={handlePropose} disabled={!hasOffer || !hasWant || !canAffordOffer} className="w-full">
            📢 Propose Trade
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
