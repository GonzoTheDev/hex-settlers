import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useGameStore } from '@/stores/gameStore';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PLAYER_COLORS } from '@/engine/types';
import type { MapSize, AiDifficulty } from '@/engine/types';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';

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

const VP_OPTIONS = [6, 8, 10, 12, 15, 20, 25, 30, 35, 40];

const MAP_SIZE_OPTIONS: { label: string; value: MapSize; desc: string }[] = [
  { label: '🏝️ Small', value: 'small', desc: '7 hexes' },
  { label: '🗺️ Standard', value: 'standard', desc: '19 hexes' },
  { label: '🌍 Large', value: 'large', desc: '37 hexes' },
  { label: '🌏 Huge', value: 'huge', desc: '61 hexes' },
  { label: '🪐 Enormous', value: 'enormous', desc: '91 hexes' },
  { label: '🌌 Epic', value: 'epic', desc: '127 hexes' },
  { label: '🛸 Mega', value: 'mega', desc: '217 hexes • 8 settlements/cities, 20 roads' },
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

interface PublicLobby {
  id: string;
  room_code: string;
  host_name: string;
  lobby_name: string | null;
  player_count: number;
  map_size: string | null;
  is_ranked: boolean;
}

function AuthCorner() {
  const navigate = useNavigate();
  const { user, profile, loading: authLoading } = useAuth();

  return (
    <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
      {!authLoading && (
        user ? (
          <button
            onClick={() => navigate('/profile')}
            className="flex items-center gap-2 bg-black/40 hover:bg-black/60 backdrop-blur-sm rounded-full pl-3 pr-4 py-1.5 transition-colors cursor-pointer"
          >
            <Avatar className="w-7 h-7 border border-white/30">
              <AvatarImage src={profile?.avatar_url ?? undefined} />
              <AvatarFallback className="text-xs bg-primary text-primary-foreground">
                {profile?.username?.charAt(0)?.toUpperCase() ?? '?'}
              </AvatarFallback>
            </Avatar>
            <span className="text-white text-sm font-medium">{profile?.username ?? 'Profile'}</span>
          </button>
        ) : (
          <button
            onClick={() => navigate('/auth')}
            className="bg-black/40 hover:bg-black/60 backdrop-blur-sm text-white text-sm font-medium rounded-full px-4 py-1.5 transition-colors cursor-pointer"
          >
            Sign In
          </button>
        )
      )}
    </div>
  );
}

function PublicLobbyBrowser({ onJoin }: { onJoin: (code: string, name: string) => void }) {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const [lobbies, setLobbies] = useState<PublicLobby[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchLobbies = async (showLoading = false) => {
    if (showLoading) setLoading(true);
    const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const { data } = await supabase
      .from('game_sessions')
      .select('id, room_code, host_name, lobby_name, player_count, map_size, is_ranked')
      .eq('status', 'lobby')
      .eq('is_public', true)
      .gte('created_at', thirtyMinAgo)
      .order('created_at', { ascending: false })
      .limit(20);
    setLobbies((data as PublicLobby[]) ?? []);
    setLoading(false);
  };

  useEffect(() => {
    fetchLobbies(true);
    const interval = setInterval(() => fetchLobbies(false), 10000);
    return () => clearInterval(interval);
  }, []);

  if (!user) {
    return (
      <div className="text-center py-6 space-y-3">
        <p className="text-muted-foreground">Sign in to browse and join public lobbies</p>
        <p className="text-xs text-muted-foreground">Guest players can join private games using a room code</p>
        <Button onClick={() => navigate('/auth')} size="sm">Sign In</Button>
      </div>
    );
  }

  if (loading) {
    return <p className="text-center text-muted-foreground py-6">Loading public lobbies…</p>;
  }

  if (lobbies.length === 0) {
    return (
      <div className="text-center py-6 space-y-2">
        <p className="text-muted-foreground">No public lobbies available</p>
        <p className="text-xs text-muted-foreground">Create one or check back later!</p>
        <Button variant="ghost" size="sm" onClick={() => fetchLobbies(true)}>🔄 Refresh</Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">{lobbies.length} public {lobbies.length === 1 ? 'lobby' : 'lobbies'}</p>
        <Button variant="ghost" size="sm" onClick={() => fetchLobbies(true)} className="text-xs h-7">🔄 Refresh</Button>
      </div>
      {lobbies.map(lobby => (
        <div key={lobby.id} className="bg-secondary/50 rounded-lg p-3 flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-sm text-card-foreground truncate">
              {lobby.lobby_name || `${lobby.host_name}'s Lobby`}
              {lobby.is_ranked && <span className="ml-1.5 text-xs text-accent font-medium">⚔️ Ranked</span>}
            </p>
            <p className="text-xs text-muted-foreground">
              {lobby.player_count}/8 players
              {lobby.map_size && ` · ${MAP_SIZE_OPTIONS.find(o => o.value === lobby.map_size)?.label ?? lobby.map_size}`}
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => onJoin(lobby.room_code, profile?.username || '')}
          >
            Join
          </Button>
        </div>
      ))}
    </div>
  );
}

function AiPlayerAdder() {
  const store = useGameStore();
  const [showPicker, setShowPicker] = useState(false);
  const difficulties: { label: string; value: AiDifficulty; emoji: string }[] = [
    { label: 'Easy', value: 'easy', emoji: '🟢' },
    { label: 'Medium', value: 'medium', emoji: '🟡' },
    { label: 'Hard', value: 'hard', emoji: '🔴' },
  ];

  if (!showPicker) {
    return (
      <Button variant="outline" size="sm" className="w-full" onClick={() => setShowPicker(true)}>
        🤖 Add AI Player
      </Button>
    );
  }

  return (
    <div className="flex gap-1.5">
      {difficulties.map(d => (
        <Button
          key={d.value}
          variant="outline"
          size="sm"
          className="flex-1 text-xs"
          onClick={() => {
            store.addAiPlayer(d.value);
            setShowPicker(false);
          }}
        >
          {d.emoji} {d.label}
        </Button>
      ))}
      <Button variant="ghost" size="sm" className="text-xs px-2" onClick={() => setShowPicker(false)}>
        ✕
      </Button>
    </div>
  );
}

const Lobby = () => {
  const [searchParams] = useSearchParams();
  const initialCode = searchParams.get('code') || '';
  
  const { user, profile, loading: authLoading } = useAuth();

  const [hostName, setHostName] = useState('');
  const [lobbyName, setLobbyName] = useState('');
  const [joinCode, setJoinCode] = useState(initialCode.toUpperCase());
  const [joinName, setJoinName] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [isRanked, setIsRanked] = useState(false);
  const [connecting, setConnecting] = useState(false);

  const store = useGameStore();
  const navigate = useNavigate();

  // Auto-fill guest name from profile
  useEffect(() => {
    if (profile?.username) {
      setJoinName(prev => prev || profile.username);
    }
  }, [profile]);

  // Show lobby errors as toasts
  useEffect(() => {
    if (store.lobbyError) {
      toast.error(store.lobbyError);
      setConnecting(false);
    }
  }, [store.lobbyError]);

  useEffect(() => {
    if (store.state) {
      navigate('/game');
    }
  }, [store.state, navigate]);

  // Auto-switch to join tab if code in URL
  const defaultTab = initialCode ? 'join' : 'create';

  const handleCreate = async () => {
    const name = user ? profile?.username || '' : hostName.trim();
    if (!name) return;
    setConnecting(true);
    try {
      const displayLobbyName = lobbyName.trim() || `${name}'s Lobby`;
      await store.createRoom(name, { isPublic, isRanked, lobbyName: displayLobbyName });
      if (user?.id) {
        store.setPlayerAuthId(0, user.id);
      }
    } finally {
      setConnecting(false);
    }
  };

  const handleJoin = async (code?: string, name?: string) => {
    const c = code || joinCode.trim();
    const n = name || (user ? profile?.username || '' : joinName.trim());
    if (!c || !n) return;
    setConnecting(true);
    try { await store.joinRoom(c.toUpperCase(), n, user?.id); }
    catch { setConnecting(false); }
  };

  const handleNetworkStart = () => {
    store.startNetworkGame();
    navigate('/game');
  };

  const takenLobbyColors = store.lobbyPlayers.map(p => p.color);

  const lobbyLink = store.roomCode
    ? `${window.location.origin}/lobby?code=${store.roomCode}`
    : '';

  const copyLobbyLink = () => {
    navigator.clipboard.writeText(lobbyLink);
    toast.success('Lobby link copied!');
  };

  // Lobby view (waiting room)
  if (store.roomCode && !store.state) {
    return (
      <main
        className="min-h-screen flex items-center justify-center p-4 relative"
        style={{ backgroundImage: 'url(/images/hero-bg.png)', backgroundSize: 'cover', backgroundPosition: 'center' }}
      >
        <div className="absolute inset-0 bg-black/50" />
        <AuthCorner />
        <div className="max-w-md w-full space-y-6 relative z-10">
          <header className="text-center">
            <h1 className="text-4xl font-black text-white drop-shadow-lg mb-2">⬡ Hex Settlers</h1>
            <p className="text-white/70">Online Lobby</p>
          </header>

          <section className="bg-card/95 backdrop-blur-sm rounded-xl border p-6 space-y-4 shadow-lg text-center">
            <div>
              <p className="text-sm text-muted-foreground mb-1">Room Code</p>
              <p className="text-4xl font-mono font-black tracking-[0.3em] text-accent">{store.roomCode}</p>
              <p className="text-xs text-muted-foreground mt-1">Share this code or link with other players</p>
              <Button variant="outline" size="sm" className="mt-2" onClick={copyLobbyLink}>
                📋 Copy Invite Link
              </Button>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-card-foreground">Players ({store.lobbyPlayers.length}/8)</p>
              {store.lobbyPlayers.map((p, i) => {
                const isMe = store.networkMode === 'host' ? i === 0 : p.clientId === store.clientId;
                const isAi = !!(p as any).isAi;
                const aiDiff = (p as any).aiDifficulty as AiDifficulty | undefined;
                const isHost = store.networkMode === 'host';
                return (
                  <div key={i} className="bg-secondary/50 rounded-lg p-2.5 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <div className="w-4 h-4 rounded-full flex-shrink-0" style={{ backgroundColor: p.color }} />
                      {isAi && isHost ? (
                        <input
                          className="text-sm font-medium text-card-foreground bg-transparent border-b border-transparent hover:border-muted-foreground/30 focus:border-accent focus:outline-none w-28"
                          defaultValue={p.name}
                          onBlur={(e) => store.setAiPlayerName(i, e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                        />
                      ) : (
                        <span className="text-sm font-medium text-card-foreground">
                          {isAi && '🤖 '}{p.name}
                        </span>
                      )}
                      {isAi && aiDiff && (
                        <span className={`text-xs px-1.5 py-0.5 rounded ${
                          aiDiff === 'easy' ? 'bg-green-500/20 text-green-300' :
                          aiDiff === 'medium' ? 'bg-yellow-500/20 text-yellow-300' :
                          'bg-red-500/20 text-red-300'
                        }`}>
                          {aiDiff.charAt(0).toUpperCase() + aiDiff.slice(1)}
                        </span>
                      )}
                      {i === 0 && <span className="text-xs text-muted-foreground ml-auto">👑 Host</span>}
                      {isAi && isHost && (
                        <button
                          onClick={() => store.removeAiPlayer(i)}
                          className="ml-auto text-xs text-destructive hover:text-destructive/80 cursor-pointer"
                          title="Remove AI player"
                        >
                          ✕
                        </button>
                      )}
                      {!isAi && isHost && i !== 0 && (
                        <button
                          onClick={() => {
                            if (confirm(`Kick ${p.name} from the lobby?`)) store.kickPlayer(i);
                          }}
                          className="ml-auto text-xs text-destructive hover:text-destructive/80 cursor-pointer"
                          title="Kick player"
                        >
                          ✕ Kick
                        </button>
                      )}
                    </div>
                    {(isMe || (isAi && isHost)) && (
                      <ColorPicker
                        selected={p.color}
                        taken={takenLobbyColors}
                        onChange={(c) => store.setLobbyPlayerColor(i, c)}
                      />
                    )}
                  </div>
                );
              })}
              {store.lobbyPlayers.length < 8 && (
                <div className="border-2 border-dashed border-border rounded-lg p-2.5 text-sm text-muted-foreground">
                  Waiting for players…
                </div>
              )}
              {store.networkMode === 'host' && store.lobbyPlayers.length < 8 && !store.isRanked && (
                <AiPlayerAdder />
              )}
            </div>

            {store.networkMode === 'host' && (
              <>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-card-foreground block">🗺️ Map Size</label>
                  <div className="flex flex-wrap gap-1.5 justify-center">
                    {MAP_SIZE_OPTIONS.map(opt => (
                      <Button
                        key={opt.value}
                        variant={store.mapSize === opt.value ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => {
                          store.setMapSize(opt.value);
                          store.session?.send('lobby_map_size', { mapSize: opt.value });
                        }}
                        title={opt.desc}
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>
                </div>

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

                <div className="space-y-2">
                  <label className="text-sm font-medium text-card-foreground block">🏆 Victory Points</label>
                  <div className="flex flex-wrap gap-1.5 justify-center">
                    {VP_OPTIONS.map(vp => (
                      <Button
                        key={vp}
                        variant={store.vpTarget === vp ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => {
                          store.setVpTarget(vp);
                          store.session?.send('lobby_vp_target', { vpTarget: vp });
                        }}
                      >
                        {vp}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium text-card-foreground block">🧱 Pieces per Player (3-100)</label>
                  <div className="grid grid-cols-3 gap-2">
                    {([
                      { key: 'settlements', label: '🏠 Settlements' },
                      { key: 'cities', label: '🏛️ Cities' },
                      { key: 'roads', label: '🛣️ Roads' },
                    ] as const).map(({ key, label }) => (
                      <div key={key} className="space-y-1">
                        <label className="text-xs text-muted-foreground block text-center">{label}</label>
                        <Input
                          type="number"
                          min={3}
                          max={100}
                          value={store.pieceLimits[key]}
                          onChange={(e) => {
                            const raw = parseInt(e.target.value, 10);
                            if (Number.isNaN(raw)) return;
                            const clamped = Math.max(3, Math.min(100, raw));
                            const next = { ...store.pieceLimits, [key]: clamped };
                            store.setPieceLimits(next);
                            store.session?.send('lobby_piece_limits', { pieceLimits: next });
                          }}
                          className="text-center"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between px-2">
                  <label className="text-sm font-medium text-card-foreground">🙈 Hide Numbers During Setup</label>
                  <Switch
                    checked={store.hideNumbers}
                    onCheckedChange={(checked) => {
                      store.setHideNumbers(checked);
                      store.session?.send('lobby_hide_numbers', { hideNumbers: checked });
                    }}
                  />
                </div>

                <div className="flex items-center justify-between px-2">
                  <label className="text-sm font-medium text-card-foreground">🎲 6-7 Mode</label>
                  <Switch
                    checked={store.sixSevenMode}
                    onCheckedChange={(checked) => {
                      store.setSixSevenMode(checked);
                      store.session?.send('lobby_six_seven', { sixSevenMode: checked });
                    }}
                  />
                </div>
              </>
            )}

            {store.networkMode === 'client' && (
              <div className="space-y-1 text-xs text-muted-foreground">
                {store.mapSize && <p>🗺️ Map: {MAP_SIZE_OPTIONS.find(o => o.value === store.mapSize)?.label ?? store.mapSize}</p>}
                {store.turnTimerSeconds && <p>⏱ Turn timer: {store.turnTimerSeconds >= 60 ? `${store.turnTimerSeconds / 60}m` : `${store.turnTimerSeconds}s`}</p>}
                <p>🏆 Victory: {store.vpTarget} VP</p>
                <p>🧱 Pieces: {store.pieceLimits.settlements} settlements, {store.pieceLimits.cities} cities, {store.pieceLimits.roads} roads</p>
                {store.hideNumbers && <p>🙈 Numbers hidden during setup</p>}
                {store.sixSevenMode && <p>🎲 6-7 Mode enabled</p>}
              </div>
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
      <AuthCorner />
      <div className="max-w-md w-full space-y-8 relative z-10">
        <header className="text-center">
          <h1 className="text-5xl font-black tracking-tight text-white drop-shadow-lg mb-2">⬡ Hex Settlers</h1>
          <p className="text-white/70">A strategy board game of trade &amp; expansion</p>
        </header>

        <Tabs defaultValue={defaultTab} className="bg-card/95 backdrop-blur-sm rounded-xl border shadow-lg overflow-hidden">
          <TabsList className="w-full grid grid-cols-3 rounded-none">
            <TabsTrigger value="create">🌐 Create</TabsTrigger>
            <TabsTrigger value="join">🔗 Join</TabsTrigger>
            <TabsTrigger value="browse">🔍 Browse</TabsTrigger>
          </TabsList>

          <TabsContent value="create" className="p-6 space-y-4">
            <p className="text-sm text-muted-foreground">Create an online room and share the code with friends.</p>
            
            {user ? (
              <div className="bg-secondary/50 rounded-lg p-3">
                <p className="text-xs text-muted-foreground">Playing as</p>
                <p className="text-sm font-semibold text-card-foreground">{profile?.username}</p>
              </div>
            ) : (
              <Input value={hostName} onChange={e => setHostName(e.target.value)} placeholder="Your name" />
            )}

            {user && (
              <Input value={lobbyName} onChange={e => setLobbyName(e.target.value)} placeholder={`${profile?.username}'s Lobby`} />
            )}
            
            <div className="flex items-center justify-between bg-secondary/50 rounded-lg p-3">
              <div>
                <p className="text-sm font-medium text-card-foreground">🌍 Public Lobby</p>
                <p className="text-xs text-muted-foreground">Visible in the lobby browser</p>
              </div>
              <Switch checked={isPublic} onCheckedChange={setIsPublic} />
            </div>

            {user && (
              <div className="flex items-center justify-between bg-secondary/50 rounded-lg p-3">
                <div>
                  <p className="text-sm font-medium text-card-foreground">⚔️ Ranked</p>
                  <p className="text-xs text-muted-foreground">Affects Elo rating (sign-in required)</p>
                </div>
                <Switch checked={isRanked} onCheckedChange={setIsRanked} />
              </div>
            )}

            <Button onClick={handleCreate} className="w-full" size="lg" disabled={(!user && !hostName.trim()) || connecting}>
              {connecting ? 'Connecting…' : '🌐 Create Room'}
            </Button>
          </TabsContent>

          <TabsContent value="join" className="p-6 space-y-4">
            <p className="text-sm text-muted-foreground">Enter the room code shared by the host.</p>
            <Input value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase())}
              placeholder="ROOM CODE" maxLength={6} className="text-center font-mono text-xl tracking-[0.3em]" />
            {user ? (
              <div className="bg-secondary/50 rounded-lg p-3">
                <p className="text-xs text-muted-foreground">Playing as</p>
                <p className="text-sm font-semibold text-card-foreground">{profile?.username}</p>
              </div>
            ) : (
              <Input value={joinName} onChange={e => setJoinName(e.target.value)} placeholder="Your name" />
            )}
            <Button onClick={() => handleJoin()} className="w-full" size="lg" disabled={!joinCode.trim() || (!user && !joinName.trim()) || connecting}>
              {connecting ? 'Connecting…' : '🔗 Join Room'}
            </Button>
          </TabsContent>

          <TabsContent value="browse" className="p-6">
            <PublicLobbyBrowser onJoin={(code, name) => handleJoin(code, name)} />
          </TabsContent>
        </Tabs>

        <div className="flex gap-2 justify-center">
          <Button variant="ghost" onClick={() => navigate('/leaderboard')} className="text-white text-sm">
            🏆 Leaderboard
          </Button>
          {user && (
            <Button variant="ghost" onClick={() => navigate('/friends')} className="text-white text-sm">
              👥 Friends
            </Button>
          )}
        </div>
      </div>
    </main>
  );
};

export default Lobby;
