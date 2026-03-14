import { useEffect, useState, useRef } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { ALL_RESOURCES } from '@/engine/types';
import { Button } from '@/components/ui/button';
import { playTradeOffer } from '@/lib/sounds';

const RI: Record<string, string> = { wood: '🌲', wheat: '🌾', sheep: '🐑', brick: '🧱', ore: '⛏️' };

const TRADE_TIMEOUT = 10;

export function TradeOfferBanner() {
  const state = useGameStore(s => s.state);
  const tradeOffer = useGameStore(s => s.tradeOffer);
  const networkMode = useGameStore(s => s.networkMode);
  const localPlayerId = useGameStore(s => s.localPlayerId);
  const acceptTrade = useGameStore(s => s.acceptTrade);
  const rejectTrade = useGameStore(s => s.rejectTrade);
  const [secondsLeft, setSecondsLeft] = useState(TRADE_TIMEOUT);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!tradeOffer) {
      setSecondsLeft(TRADE_TIMEOUT);
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }
    setSecondsLeft(TRADE_TIMEOUT);
    // Only play sound if this player is NOT the proposer
    const pid = networkMode === 'local' ? state?.currentPlayer : localPlayerId;
    if (tradeOffer.fromPlayer !== pid) {
      playTradeOffer();
    }
    timerRef.current = setInterval(() => {
      setSecondsLeft(prev => {
        if (prev <= 1) {
          clearInterval(timerRef.current!);
          rejectTrade();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [tradeOffer, rejectTrade]);

  if (!state || !tradeOffer) return null;

  const proposer = state.players[tradeOffer.fromPlayer];
  const pid = networkMode === 'local' ? state.currentPlayer : localPlayerId;
  const isProposer = tradeOffer.fromPlayer === pid;

  if (isProposer) {
    return (
      <div className="bg-accent/10 border border-accent/30 rounded-lg p-3">
        <p className="text-xs text-center text-muted-foreground">⏳ Waiting for someone to accept your trade… ({secondsLeft}s)</p>
        <Button variant="ghost" size="sm" onClick={rejectTrade} className="w-full mt-1">Cancel</Button>
      </div>
    );
  }

  const offerItems = ALL_RESOURCES.filter(r => tradeOffer.offer[r] > 0);
  const wantItems = ALL_RESOURCES.filter(r => tradeOffer.want[r] > 0);

  const me = state.players[pid];
  const canAccept = ALL_RESOURCES.every(r => me.resources[r] >= tradeOffer.want[r]);

  const progress = (secondsLeft / TRADE_TIMEOUT) * 100;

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
      <div className="w-full h-1.5 bg-secondary/30 rounded-full overflow-hidden">
        <div
          className="h-full bg-accent transition-all duration-1000 ease-linear rounded-full"
          style={{ width: `${progress}%` }}
        />
      </div>
      <p className="text-[10px] text-center text-muted-foreground">Expires in {secondsLeft}s</p>
      <Button size="sm" onClick={() => acceptTrade(pid)} disabled={!canAccept} className="w-full">
        ✅ Accept
      </Button>
      {!canAccept && <p className="text-[10px] text-destructive text-center">Not enough resources</p>}
    </div>
  );
}
