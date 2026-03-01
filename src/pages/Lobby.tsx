import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGameStore } from '@/stores/gameStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PLAYER_COLORS } from '@/engine/types';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const Lobby = () => {
  const [names, setNames] = useState(['Player 1', 'Player 2', 'Player 3', 'Player 4']);
  const [count, setCount] = useState(3);
  const [hostName, setHostName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState('');
  const [connecting, setConnecting] = useState(false);

  const store = useGameStore();
  const navigate = useNavigate();

  useEffect(() => {
    if (store.state && store.networkMode !== 'local') {
      navigate('/game');
    }
  }, [store.state, store.networkMode, navigate]);

  const handleLocalStart = () => {
    const n = names.slice(0, count).filter(n => n.trim());
    if (n.length < 2) return;
    store.startGame(n);
    navigate('/game');
  };

  const handleCreate = async () => {
    if (!hostName.trim()) return;
    setConnecting(true);
    try { await store.createRoom(hostName.trim()); }
    finally { setConnecting(false); }
  };

  const handleJoin = async () => {
    if (!joinCode.trim() || !joinName.trim()) return;
    setConnecting(true);
    try { await store.joinRoom(joinCode.trim().toUpperCase(), joinName.trim()); }
    finally { setConnecting(false); }
  };

  const handleNetworkStart = () => {
    store.startNetworkGame();
    navigate('/game');
  };

  // Lobby view (waiting room)
  if (store.roomCode && !store.state) {
    return (
      <main
        className="min-h-screen flex items-center justify-center p-4 relative"
        style={{ backgroundImage: 'url(/images/hero-bg.png)', backgroundSize: 'cover', backgroundPosition: 'center' }}
      >
        <div className="absolute inset-0 bg-black/50" />
        <div className="max-w-md w-full space-y-6 relative z-10">
          <header className="text-center">
            <h1 className="text-4xl font-black text-white drop-shadow-lg mb-2">⬡ Hex Settlers</h1>
            <p className="text-white/70">Online Lobby</p>
          </header>

          <section className="bg-card/95 backdrop-blur-sm rounded-xl border p-6 space-y-4 shadow-lg text-center">
            <div>
              <p className="text-sm text-muted-foreground mb-1">Room Code</p>
              <p className="text-4xl font-mono font-black tracking-[0.3em] text-accent">{store.roomCode}</p>
              <p className="text-xs text-muted-foreground mt-1">Share this code with other players</p>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-card-foreground">Players ({store.lobbyPlayers.length}/4)</p>
              {store.lobbyPlayers.map((p, i) => (
                <div key={i} className="flex items-center gap-2 bg-secondary/50 rounded-lg p-2.5">
                  <div className="w-4 h-4 rounded-full" style={{ backgroundColor: p.color }} />
                  <span className="text-sm font-medium text-card-foreground">{p.name}</span>
                  {i === 0 && <span className="text-xs text-muted-foreground ml-auto">👑 Host</span>}
                </div>
              ))}
              {store.lobbyPlayers.length < 4 && (
                <div className="border-2 border-dashed border-border rounded-lg p-2.5 text-sm text-muted-foreground">
                  Waiting for players…
                </div>
              )}
            </div>

            {store.networkMode === 'host' && (
              <Button onClick={handleNetworkStart} className="w-full" size="lg" disabled={store.lobbyPlayers.length < 2}>
                🎲 Start Game ({store.lobbyPlayers.length} players)
              </Button>
            )}

            {store.networkMode === 'client' && (
              <p className="text-sm text-muted-foreground animate-pulse">Waiting for host to start the game…</p>
            )}

            <Button variant="ghost" size="sm" onClick={store.leaveRoom} className="text-card-foreground">Leave Lobby</Button>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main
      className="min-h-screen flex items-center justify-center p-4 relative"
      style={{ backgroundImage: 'url(/images/hero-bg.png)', backgroundSize: 'cover', backgroundPosition: 'center' }}
    >
      <div className="absolute inset-0 bg-black/50" />
      <div className="max-w-md w-full space-y-8 relative z-10">
        <header className="text-center">
          <h1 className="text-5xl font-black tracking-tight text-white drop-shadow-lg mb-2">⬡ Hex Settlers</h1>
          <p className="text-white/70">A strategy board game of trade &amp; expansion</p>
        </header>

        <Tabs defaultValue="local" className="bg-card/95 backdrop-blur-sm rounded-xl border shadow-lg overflow-hidden">
          <TabsList className="w-full grid grid-cols-3 rounded-none">
            <TabsTrigger value="local">🎮 Local</TabsTrigger>
            <TabsTrigger value="create">🌐 Create</TabsTrigger>
            <TabsTrigger value="join">🔗 Join</TabsTrigger>
          </TabsList>

          <TabsContent value="local" className="p-6 space-y-4">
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
            <Button onClick={handleLocalStart} className="w-full" size="lg">🎲 Start Local Game</Button>
            <p className="text-xs text-center text-muted-foreground">All players share this screen</p>
          </TabsContent>

          <TabsContent value="create" className="p-6 space-y-4">
            <p className="text-sm text-muted-foreground">Create an online room and share the code with friends.</p>
            <Input value={hostName} onChange={e => setHostName(e.target.value)} placeholder="Your name" />
            <Button onClick={handleCreate} className="w-full" size="lg" disabled={!hostName.trim() || connecting}>
              {connecting ? 'Connecting…' : '🌐 Create Room'}
            </Button>
          </TabsContent>

          <TabsContent value="join" className="p-6 space-y-4">
            <p className="text-sm text-muted-foreground">Enter the room code shared by the host.</p>
            <Input value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase())}
              placeholder="ROOM CODE" maxLength={6} className="text-center font-mono text-xl tracking-[0.3em]" />
            <Input value={joinName} onChange={e => setJoinName(e.target.value)} placeholder="Your name" />
            <Button onClick={handleJoin} className="w-full" size="lg" disabled={!joinCode.trim() || !joinName.trim() || connecting}>
              {connecting ? 'Connecting…' : '🔗 Join Room'}
            </Button>
          </TabsContent>
        </Tabs>
      </div>
    </main>
  );
};

export default Lobby;
