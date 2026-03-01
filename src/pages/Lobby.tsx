import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGameStore } from '@/stores/gameStore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PLAYER_COLORS } from '@/engine/types';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const AVAILABLE_COLORS = [
  '#dc2626', '#2563eb', '#16a34a', '#ea580c',
  '#7c3aed', '#db2777', '#0891b2', '#854d0e',
  '#4f46e5', '#059669',
];

const TIMER_OPTIONS = [
  { label: 'Off', value: null },
  { label: '30s', value: 30 },
  { label: '1m', value: 60 },
  { label: '2m', value: 120 },
  { label: '3m', value: 180 },
  { label: '5m', value: 300 },
];

function ColorPicker({ selected, taken, onChange }: { selected: string; taken: string[]; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {AVAILABLE_COLORS.map(c => {
        const isTaken = taken.includes(c) && c !== selected;
        return (
          <button
            key={c}
            onClick={() => !isTaken && onChange(c)}
            disabled={isTaken}
            className={`w-6 h-6 rounded-full border-2 transition-all ${c === selected ? 'border-foreground scale-110' : 'border-transparent'} ${isTaken ? 'opacity-25 cursor-not-allowed' : 'hover:scale-110 cursor-pointer'}`}
            style={{ backgroundColor: c }}
            title={isTaken ? 'Taken' : undefined}
          />
        );
      })}
    </div>
  );
}

const Lobby = () => {
  const [names, setNames] = useState(['Player 1', 'Player 2', 'Player 3', 'Player 4']);
  const [localColors, setLocalColors] = useState([...PLAYER_COLORS]);
  const [count, setCount] = useState(3);
  const [hostName, setHostName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [localTimer, setLocalTimer] = useState<number | null>(null);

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
    store.startGame(n, localColors.slice(0, count), localTimer);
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

  const takenLocalColors = localColors.slice(0, count);
  const takenLobbyColors = store.lobbyPlayers.map(p => p.color);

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
              {store.lobbyPlayers.map((p, i) => {
                const isMe = store.networkMode === 'host' ? i === 0 : p.clientId === store.clientId;
                return (
                  <div key={i} className="bg-secondary/50 rounded-lg p-2.5 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 rounded-full flex-shrink-0" style={{ backgroundColor: p.color }} />
                      <span className="text-sm font-medium text-card-foreground">{p.name}</span>
                      {i === 0 && <span className="text-xs text-muted-foreground ml-auto">👑 Host</span>}
                    </div>
                    {isMe && (
                      <ColorPicker
                        selected={p.color}
                        taken={takenLobbyColors}
                        onChange={(c) => {
                          if (store.networkMode === 'host') {
                            store.setLobbyPlayerColor(i, c);
                          } else {
                            store.session?.send('lobby_color_change', { playerIndex: i, color: c });
                          }
                        }}
                      />
                    )}
                  </div>
                );
              })}
              {store.lobbyPlayers.length < 4 && (
                <div className="border-2 border-dashed border-border rounded-lg p-2.5 text-sm text-muted-foreground">
                  Waiting for players…
                </div>
              )}
            </div>

            {store.networkMode === 'host' && (
              <div className="space-y-2">
                <label className="text-sm font-medium text-card-foreground block">⏱ Turn Timer</label>
                <div className="flex flex-wrap gap-1.5 justify-center">
                  {TIMER_OPTIONS.map(opt => (
                    <Button
                      key={opt.label}
                      variant={store.turnTimerSeconds === opt.value ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => {
                        store.setLobbyTimerSeconds(opt.value);
                        store.session?.send('lobby_timer', { seconds: opt.value });
                      }}
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            {store.networkMode === 'client' && store.turnTimerSeconds && (
              <p className="text-xs text-muted-foreground">⏱ Turn timer: {store.turnTimerSeconds >= 60 ? `${store.turnTimerSeconds / 60}m` : `${store.turnTimerSeconds}s`}</p>
            )}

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
            <div className="space-y-3">
              {Array.from({ length: count }).map((_, i) => (
                <div key={i} className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <div className="w-4 h-4 rounded-full flex-shrink-0" style={{ backgroundColor: localColors[i] }} />
                    <Input value={names[i]} onChange={e => { const ns = [...names]; ns[i] = e.target.value; setNames(ns); }}
                      placeholder={`Player ${i + 1}`} />
                  </div>
                  <ColorPicker
                    selected={localColors[i]}
                    taken={takenLocalColors}
                    onChange={(c) => { const nc = [...localColors]; nc[i] = c; setLocalColors(nc); }}
                  />
                </div>
              ))}
            </div>

            <div>
              <label className="text-sm font-medium text-card-foreground block mb-1.5">⏱ Turn Timer</label>
              <div className="flex flex-wrap gap-1.5">
                {TIMER_OPTIONS.map(opt => (
                  <Button key={opt.label} variant={localTimer === opt.value ? 'default' : 'outline'} size="sm" onClick={() => setLocalTimer(opt.value)}>
                    {opt.label}
                  </Button>
                ))}
              </div>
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
