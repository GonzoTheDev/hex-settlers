import { useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { DevCardType, ALL_RESOURCES, ResourceType } from '@/engine/types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const NAMES: Record<DevCardType, string> = {
  knight: '⚔️ Knight', road_building: '🛤 Road Building',
  year_of_plenty: '🎁 Year of Plenty', monopoly: '💰 Monopoly', victory_point: '⭐ VP',
  demolish: '💥 Demolish',
};

export function DevCardDialog({ onClose }: { onClose: () => void }) {
  const state = useGameStore(s => s.state);
  const playDevCard = useGameStore(s => s.playDevCard);
  const [sel, setSel] = useState<DevCardType | null>(null);
  const [r1, setR1] = useState<ResourceType>('wood');
  const [r2, setR2] = useState<ResourceType>('wood');
  const [mRes, setMRes] = useState<ResourceType>('wood');
  const [demolishTarget, setDemolishTarget] = useState<'city' | 'settlement' | 'road'>('city');

  if (!state) return null;
  const player = state.players[state.currentPlayer];
  const allCards = player.devCards.filter(c => c !== 'victory_point');
  // Exclude cards bought this turn
  const bought = [...player.devCardsBoughtThisTurn];
  const playable = allCards.filter(c => {
    const bi = bought.indexOf(c);
    if (bi !== -1) { bought.splice(bi, 1); return false; }
    return true;
  });
  const unique = [...new Set(playable)];

  const handlePlay = () => {
    if (!sel) return;
    if (sel === 'year_of_plenty') playDevCard(sel, { r1, r2 });
    else if (sel === 'monopoly') playDevCard(sel, { resource: mRes });
    else if (sel === 'demolish') playDevCard(sel, { target: demolishTarget });
    else playDevCard(sel);
    onClose();
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Play Development Card</DialogTitle></DialogHeader>
        <div className="space-y-3">
          {unique.map(card => (
            <button key={card} onClick={() => setSel(card)}
              className={`w-full text-left p-2 rounded border text-sm ${sel === card ? 'border-primary bg-primary/10' : 'border-border'}`}>
              {NAMES[card]} (×{playable.filter(c => c === card).length})
            </button>
          ))}
          {sel === 'year_of_plenty' && (
            <div className="flex gap-2">
              <select value={r1} onChange={e => setR1(e.target.value as ResourceType)} className="border rounded p-1 text-sm flex-1 bg-background text-foreground">
                {ALL_RESOURCES.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
              <select value={r2} onChange={e => setR2(e.target.value as ResourceType)} className="border rounded p-1 text-sm flex-1 bg-background text-foreground">
                {ALL_RESOURCES.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
          )}
          {sel === 'monopoly' && (
            <select value={mRes} onChange={e => setMRes(e.target.value as ResourceType)} className="border rounded p-1 text-sm w-full bg-background text-foreground">
              {ALL_RESOURCES.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          )}
          {sel === 'demolish' && (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">Choose what to demolish from your own pieces. They return to your pool to rebuild elsewhere.</p>
              <div className="grid grid-cols-3 gap-1.5">
                {(['city', 'settlement', 'road'] as const).map(t => (
                  <button key={t} onClick={() => setDemolishTarget(t)}
                    className={`p-2 rounded border text-xs capitalize ${demolishTarget === t ? 'border-primary bg-primary/10' : 'border-border'}`}>
                    {t === 'road' ? '2 Roads' : `1 ${t}`}
                  </button>
                ))}
              </div>
            </div>
          )}
          <Button onClick={handlePlay} disabled={!sel} className="w-full">Play Card</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
