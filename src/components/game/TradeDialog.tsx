import { useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { ALL_RESOURCES, ResourceType } from '@/engine/types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const RI: Record<string, string> = { wood: '🪵', wheat: '🌾', sheep: '🐑', brick: '🧱', ore: '⛏️' };

export function TradeDialog({ onClose }: { onClose: () => void }) {
  const state = useGameStore(s => s.state);
  const bankTrade = useGameStore(s => s.bankTrade);
  const [give, setGive] = useState<ResourceType | null>(null);
  const [recv, setRecv] = useState<ResourceType | null>(null);

  if (!state) return null;
  const p = state.players[state.currentPlayer];
  const ratio = (r: ResourceType) => p.ports.includes(r) ? 2 : p.ports.includes('generic') ? 3 : 4;

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Bank Trade</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div>
            <p className="text-sm font-medium mb-2 text-card-foreground">Give:</p>
            <div className="flex gap-2">
              {ALL_RESOURCES.map(r => (
                <button key={r} onClick={() => setGive(r)} disabled={p.resources[r] < ratio(r)}
                  className={`flex flex-col items-center p-2 rounded border text-xs transition-colors ${give === r ? 'border-primary bg-primary/10' : 'border-border'} ${p.resources[r] < ratio(r) ? 'opacity-40' : ''}`}>
                  <span>{RI[r]}</span><span className="text-card-foreground">{ratio(r)}:1</span>
                  <span className="text-muted-foreground">({p.resources[r]})</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-sm font-medium mb-2 text-card-foreground">Receive:</p>
            <div className="flex gap-2">
              {ALL_RESOURCES.map(r => (
                <button key={r} onClick={() => setRecv(r)} disabled={r === give}
                  className={`flex flex-col items-center p-2 rounded border text-xs transition-colors ${recv === r ? 'border-primary bg-primary/10' : 'border-border'}`}>
                  <span>{RI[r]}</span><span className="text-card-foreground">{r}</span>
                </button>
              ))}
            </div>
          </div>
          <Button onClick={() => { if (give && recv) { bankTrade(give, recv); onClose(); } }} disabled={!give || !recv || give === recv} className="w-full">Trade</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
