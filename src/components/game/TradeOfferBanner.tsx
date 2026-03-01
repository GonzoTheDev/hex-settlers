import { useGameStore } from '@/stores/gameStore';
import { ALL_RESOURCES } from '@/engine/types';
import { Button } from '@/components/ui/button';

const RI: Record<string, string> = { wood: '🪵', wheat: '🌾', sheep: '🐑', brick: '🧱', ore: '⛏️' };

export function TradeOfferBanner() {
  const state = useGameStore(s => s.state);
  const tradeOffer = useGameStore(s => s.tradeOffer);
  const networkMode = useGameStore(s => s.networkMode);
  const localPlayerId = useGameStore(s => s.localPlayerId);
  const acceptTrade = useGameStore(s => s.acceptTrade);
  const rejectTrade = useGameStore(s => s.rejectTrade);

  if (!state || !tradeOffer) return null;

  const proposer = state.players[tradeOffer.fromPlayer];
  const pid = networkMode === 'local' ? state.currentPlayer : localPlayerId;
  const isProposer = tradeOffer.fromPlayer === pid;

  // In local mode, show to all non-proposer players; in network mode, only show if you're not the proposer
  if (isProposer) {
    return (
      <div className="bg-accent/10 border border-accent/30 rounded-lg p-3">
        <p className="text-xs text-center text-muted-foreground">⏳ Waiting for someone to accept your trade…</p>
        <Button variant="ghost" size="sm" onClick={rejectTrade} className="w-full mt-1">Cancel</Button>
      </div>
    );
  }

  const offerItems = ALL_RESOURCES.filter(r => tradeOffer.offer[r] > 0);
  const wantItems = ALL_RESOURCES.filter(r => tradeOffer.want[r] > 0);

  // Check if this player can afford the trade
  const me = state.players[pid];
  const canAccept = ALL_RESOURCES.every(r => me.resources[r] >= tradeOffer.want[r]);

  return (
    <div className="bg-accent/10 border border-accent/30 rounded-lg p-3 space-y-2">
      <p className="text-xs font-medium text-card-foreground text-center">
        📢 {proposer.name} offers a trade!
      </p>
      <div className="flex items-center justify-center gap-2 text-xs">
        <div className="flex gap-1">
          {offerItems.map(r => (
            <span key={r} className="bg-secondary/50 rounded px-1 py-0.5">
              {RI[r]}×{tradeOffer.offer[r]}
            </span>
          ))}
        </div>
        <span className="text-muted-foreground">→</span>
        <div className="flex gap-1">
          {wantItems.map(r => (
            <span key={r} className="bg-secondary/50 rounded px-1 py-0.5">
              {RI[r]}×{tradeOffer.want[r]}
            </span>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => acceptTrade(pid)} disabled={!canAccept} className="flex-1">
          ✅ Accept
        </Button>
        <Button size="sm" variant="outline" onClick={rejectTrade} className="flex-1">
          ❌ Decline
        </Button>
      </div>
      {!canAccept && <p className="text-[10px] text-destructive text-center">Not enough resources</p>}
    </div>
  );
}
