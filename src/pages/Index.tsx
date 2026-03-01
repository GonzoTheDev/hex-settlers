import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGameStore } from '@/stores/gameStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PLAYER_COLORS } from '@/engine/types';

const Index = () => {
  const [names, setNames] = useState(['Player 1', 'Player 2', 'Player 3', 'Player 4']);
  const [count, setCount] = useState(3);
  const startGame = useGameStore(s => s.startGame);
  const navigate = useNavigate();

  const handleStart = () => {
    const n = names.slice(0, count).filter(n => n.trim());
    if (n.length < 2) return;
    startGame(n);
    navigate('/game');
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="max-w-md w-full space-y-8">
        <header className="text-center">
          <h1 className="text-5xl font-black tracking-tight text-foreground mb-2">⬡ Hex Settlers</h1>
          <p className="text-muted-foreground">A strategy board game of trade & expansion</p>
        </header>

        <section className="bg-card rounded-xl border p-6 space-y-5 shadow-lg">
          <div>
            <label className="text-sm font-medium text-card-foreground block mb-1.5">Number of Players</label>
            <div className="flex gap-2">
              {[2, 3, 4].map(n => (
                <Button key={n} variant={count === n ? 'default' : 'outline'} size="sm" onClick={() => setCount(n)}>
                  {n} Players
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            {Array.from({ length: count }).map((_, i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="w-4 h-4 rounded-full flex-shrink-0" style={{ backgroundColor: PLAYER_COLORS[i] }} />
                <Input value={names[i]} onChange={e => { const ns = [...names]; ns[i] = e.target.value; setNames(ns); }}
                  placeholder={`Player ${i + 1}`} />
              </div>
            ))}
          </div>

          <Button onClick={handleStart} className="w-full" size="lg">🎲 Start Game</Button>
        </section>

        <p className="text-center text-xs text-muted-foreground">
          Hot-seat mode — all players share this screen.<br />
          Build settlements, roads & cities. First to 10 VP wins!
        </p>
      </div>
    </main>
  );
};

export default Index;
