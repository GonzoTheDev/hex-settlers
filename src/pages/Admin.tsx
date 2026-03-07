import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';

interface PlayerSession {
  id: string;
  player_name: string;
  ip_address: string;
  city: string;
  region: string;
  country: string;
  is_returning: boolean;
  client_id: string;
  joined_at: string;
}

interface GameSession {
  id: string;
  room_code: string;
  host_name: string;
  player_count: number;
  map_size: string;
  status: string;
  started_at: string | null;
  ended_at: string | null;
  winner_name: string | null;
  created_at: string;
  player_sessions: PlayerSession[];
}

interface BlockedIP {
  id: string;
  ip_address: string;
  reason: string | null;
  blocked_at: string;
}

function AdminLogin({ onLogin }: { onLogin: (pw: string) => void }) {
  const [pw, setPw] = useState('');
  return (
    <main className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="max-w-sm w-full space-y-4">
        <h1 className="text-2xl font-bold text-center text-foreground">🔒 Admin Login</h1>
        <Input type="password" value={pw} onChange={e => setPw(e.target.value)} placeholder="Admin password"
          onKeyDown={e => e.key === 'Enter' && onLogin(pw)} />
        <Button onClick={() => onLogin(pw)} className="w-full">Login</Button>
      </div>
    </main>
  );
}

export default function Admin() {
  const [password, setPassword] = useState<string | null>(() => sessionStorage.getItem('admin_pw'));
  const [games, setGames] = useState<GameSession[]>([]);
  const [blocked, setBlocked] = useState<BlockedIP[]>([]);
  const [loading, setLoading] = useState(false);
  const [blockIp, setBlockIp] = useState('');
  const [blockReason, setBlockReason] = useState('');
  const [expandedGame, setExpandedGame] = useState<string | null>(null);
  const navigate = useNavigate();

  const fetchData = useCallback(async () => {
    if (!password) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('admin', {
        headers: { 'x-admin-password': password },
        body: null,
        method: 'GET',
      });
      // supabase.functions.invoke doesn't support GET params well, use fetch directly
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin?action=dashboard`,
        { headers: { 'x-admin-password': password, 'apikey': import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY } }
      );
      if (res.status === 401) {
        toast.error('Invalid password');
        setPassword(null);
        sessionStorage.removeItem('admin_pw');
        return;
      }
      const result = await res.json();
      setGames(result.games ?? []);
      setBlocked(result.blocked ?? []);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [password]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Auto-refresh every 15s
  useEffect(() => {
    if (!password) return;
    const interval = setInterval(fetchData, 15000);
    return () => clearInterval(interval);
  }, [password, fetchData]);

  const handleLogin = (pw: string) => {
    setPassword(pw);
    sessionStorage.setItem('admin_pw', pw);
  };

  const handleBlock = async () => {
    if (!blockIp.trim()) return;
    await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin?action=block_ip`, {
      method: 'POST',
      headers: { 'x-admin-password': password!, 'apikey': import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ip_address: blockIp.trim(), reason: blockReason.trim() || null }),
    });
    setBlockIp('');
    setBlockReason('');
    toast.success('IP blocked');
    fetchData();
  };

  const handleUnblock = async (ip: string) => {
    await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin?action=unblock_ip`, {
      method: 'POST',
      headers: { 'x-admin-password': password!, 'apikey': import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ip_address: ip }),
    });
    toast.success('IP unblocked');
    fetchData();
  };

  const handleSpectate = (roomCode: string) => {
    // Navigate to game with spectate mode
    sessionStorage.setItem('spectate_room', roomCode);
    navigate('/game?spectate=' + roomCode);
  };

  if (!password) return <AdminLogin onLogin={handleLogin} />;

  const activeGames = games.filter(g => g.status === 'lobby' || g.status === 'playing');
  const finishedGames = games.filter(g => g.status === 'finished');

  return (
    <main className="min-h-screen bg-background p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-bold text-foreground">🛡️ Admin Dashboard</h1>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={fetchData} disabled={loading}>
              {loading ? '⏳' : '🔄'} Refresh
            </Button>
            <Button variant="ghost" size="sm" onClick={() => { setPassword(null); sessionStorage.removeItem('admin_pw'); }}>
              Logout
            </Button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard label="Active Games" value={activeGames.length} emoji="🎮" />
          <StatCard label="Total Games" value={games.length} emoji="📊" />
          <StatCard label="Active Players" value={activeGames.reduce((s, g) => s + g.player_count, 0)} emoji="👥" />
          <StatCard label="Blocked IPs" value={blocked.length} emoji="🚫" />
        </div>

        {/* Active Games */}
        <section className="space-y-3">
          <h2 className="text-xl font-bold text-foreground">🎮 Active Games ({activeGames.length})</h2>
          {activeGames.length === 0 && <p className="text-muted-foreground text-sm">No active games right now.</p>}
          {activeGames.map(g => (
            <GameCard key={g.id} game={g} expanded={expandedGame === g.id}
              onToggle={() => setExpandedGame(expandedGame === g.id ? null : g.id)}
              onSpectate={() => handleSpectate(g.room_code)}
              onBlockIp={(ip) => { setBlockIp(ip); window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); }}
            />
          ))}
        </section>

        {/* Finished Games */}
        <section className="space-y-3">
          <h2 className="text-xl font-bold text-foreground">📜 Game History ({finishedGames.length})</h2>
          {finishedGames.map(g => (
            <GameCard key={g.id} game={g} expanded={expandedGame === g.id}
              onToggle={() => setExpandedGame(expandedGame === g.id ? null : g.id)}
              onBlockIp={(ip) => { setBlockIp(ip); window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); }}
            />
          ))}
        </section>

        {/* Block IP */}
        <section className="space-y-3 bg-card rounded-xl border p-4">
          <h2 className="text-xl font-bold text-foreground">🚫 IP Management</h2>
          <div className="flex gap-2 flex-wrap">
            <Input value={blockIp} onChange={e => setBlockIp(e.target.value)} placeholder="IP Address" className="max-w-[200px]" />
            <Input value={blockReason} onChange={e => setBlockReason(e.target.value)} placeholder="Reason (optional)" className="max-w-[250px]" />
            <Button onClick={handleBlock} variant="destructive" size="sm">Block IP</Button>
          </div>
          {blocked.length > 0 && (
            <div className="space-y-1 mt-2">
              {blocked.map(b => (
                <div key={b.id} className="flex items-center justify-between bg-destructive/10 rounded-lg px-3 py-2 text-sm">
                  <div>
                    <span className="font-mono text-foreground">{b.ip_address}</span>
                    {b.reason && <span className="text-muted-foreground ml-2">— {b.reason}</span>}
                    <span className="text-muted-foreground ml-2 text-xs">{new Date(b.blocked_at).toLocaleDateString()}</span>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => handleUnblock(b.ip_address)}>Unblock</Button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function StatCard({ label, value, emoji }: { label: string; value: number; emoji: string }) {
  return (
    <div className="bg-card rounded-xl border p-4 text-center">
      <div className="text-2xl">{emoji}</div>
      <div className="text-2xl font-bold text-foreground">{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

function GameCard({ game, expanded, onToggle, onSpectate, onBlockIp }: {
  game: GameSession; expanded: boolean; onToggle: () => void;
  onSpectate?: () => void;
  onBlockIp: (ip: string) => void;
}) {
  const statusColors: Record<string, string> = {
    lobby: 'bg-accent/20 text-accent-foreground',
    playing: 'bg-primary/20 text-primary',
    finished: 'bg-muted text-muted-foreground',
  };

  return (
    <div className="bg-card rounded-xl border overflow-hidden">
      <button onClick={onToggle} className="w-full flex items-center justify-between p-3 text-left hover:bg-muted/50 transition-colors">
        <div className="flex items-center gap-3">
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColors[game.status] ?? ''}`}>
            {game.status}
          </span>
          <span className="font-mono font-bold text-foreground tracking-wider">{game.room_code}</span>
          <span className="text-sm text-muted-foreground">👑 {game.host_name}</span>
          <span className="text-sm text-muted-foreground">👥 {game.player_count}</span>
          {game.map_size && <span className="text-xs text-muted-foreground">🗺️ {game.map_size}</span>}
          {game.winner_name && <span className="text-sm text-accent">🏆 {game.winner_name}</span>}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">{new Date(game.created_at).toLocaleString()}</span>
          <span className="text-muted-foreground">{expanded ? '▲' : '▼'}</span>
        </div>
      </button>

      {expanded && (
        <div className="border-t p-3 space-y-2">
          <div className="flex gap-2 mb-3">
            {onSpectate && (game.status === 'playing' || game.status === 'lobby') && (
              <Button size="sm" variant="outline" onClick={onSpectate}>👁️ Spectate</Button>
            )}
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground text-xs">
                <th className="pb-1">Player</th>
                <th className="pb-1">IP</th>
                <th className="pb-1">Location</th>
                <th className="pb-1">Type</th>
                <th className="pb-1">Joined</th>
                <th className="pb-1"></th>
              </tr>
            </thead>
            <tbody>
              {game.player_sessions.map(p => (
                <tr key={p.id} className="border-t border-border/50">
                  <td className="py-1.5 font-medium text-foreground">{p.player_name}</td>
                  <td className="py-1.5 font-mono text-xs text-muted-foreground">{p.ip_address}</td>
                  <td className="py-1.5 text-xs text-muted-foreground">
                    {p.city && p.city !== 'Unknown' ? `${p.city}, ${p.region}, ${p.country}` : p.country || 'Unknown'}
                  </td>
                  <td className="py-1.5">
                    <span className={`text-xs px-1.5 py-0.5 rounded ${p.is_returning ? 'bg-primary/20 text-primary' : 'bg-accent/20 text-accent-foreground'}`}>
                      {p.is_returning ? '🔄 Returning' : '🆕 New'}
                    </span>
                  </td>
                  <td className="py-1.5 text-xs text-muted-foreground">{new Date(p.joined_at).toLocaleTimeString()}</td>
                  <td className="py-1.5">
                    <Button variant="ghost" size="sm" className="text-destructive h-6 text-xs" onClick={() => onBlockIp(p.ip_address)}>
                      Ban
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
