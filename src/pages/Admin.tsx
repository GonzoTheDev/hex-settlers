import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { LiveGameStatsDialog } from '@/components/admin/LiveGameStatsDialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { useAuth } from '@/hooks/useAuth';
import { SUSPENSION_DAYS } from '../../supabase/functions/_shared/accountRules';
import { supabase } from '@/integrations/supabase/client';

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
  ai_player_count?: number | null;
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

interface AdminUser {
  id: string;
  email: string;
  username: string;
  avatar_url: string | null;
  elo: number;
  games_played: number;
  games_won: number;
  is_google: boolean;
  last_sign_in: string | null;
  created_at: string;
  is_admin: boolean;
  is_banned: boolean;
  suspended_until: string | null;
  last_ip: string | null;
  last_city: string | null;
  last_region: string | null;
  last_country: string | null;
}

interface ActivePlayer {
  player_name: string;
  ip_address: string;
  city: string;
  region: string;
  country: string;
  room_code: string;
  game_status: string;
  joined_at: string;
  client_id: string | null;
  is_returning: boolean;
}

const COUNTRY_FLAGS: Record<string, string> = {};
function getCountryFlag(country: string): string {
  if (!country || country === 'Unknown') return '🌍';
  // Common country name -> flag emoji mapping
  const map: Record<string, string> = {
    'United States': '🇺🇸', 'United Kingdom': '🇬🇧', 'Canada': '🇨🇦', 'Australia': '🇦🇺',
    'Germany': '🇩🇪', 'France': '🇫🇷', 'Japan': '🇯🇵', 'South Korea': '🇰🇷',
    'Brazil': '🇧🇷', 'India': '🇮🇳', 'China': '🇨🇳', 'Mexico': '🇲🇽',
    'Spain': '🇪🇸', 'Italy': '🇮🇹', 'Netherlands': '🇳🇱', 'Sweden': '🇸🇪',
    'Norway': '🇳🇴', 'Denmark': '🇩🇰', 'Finland': '🇫🇮', 'Poland': '🇵🇱',
    'Russia': '🇷🇺', 'Turkey': '🇹🇷', 'Argentina': '🇦🇷', 'Colombia': '🇨🇴',
    'Chile': '🇨🇱', 'New Zealand': '🇳🇿', 'Ireland': '🇮🇪', 'Portugal': '🇵🇹',
    'Belgium': '🇧🇪', 'Switzerland': '🇨🇭', 'Austria': '🇦🇹', 'Czech Republic': '🇨🇿',
    'Romania': '🇷🇴', 'Hungary': '🇭🇺', 'Greece': '🇬🇷', 'Israel': '🇮🇱',
    'South Africa': '🇿🇦', 'Egypt': '🇪🇬', 'Singapore': '🇸🇬', 'Malaysia': '🇲🇾',
    'Thailand': '🇹🇭', 'Philippines': '🇵🇭', 'Indonesia': '🇮🇩', 'Vietnam': '🇻🇳',
    'Pakistan': '🇵🇰', 'Bangladesh': '🇧🇩', 'Ukraine': '🇺🇦', 'Croatia': '🇭🇷',
    'Serbia': '🇷🇸', 'Slovakia': '🇸🇰', 'Bulgaria': '🇧🇬', 'Lithuania': '🇱🇹',
    'Latvia': '🇱🇻', 'Estonia': '🇪🇪', 'Iceland': '🇮🇸', 'Luxembourg': '🇱🇺',
    'Peru': '🇵🇪', 'Venezuela': '🇻🇪', 'Ecuador': '🇪🇨', 'Uruguay': '🇺🇾',
    'Costa Rica': '🇨🇷', 'Panama': '🇵🇦', 'Jamaica': '🇯🇲',
    'Taiwan': '🇹🇼', 'Hong Kong': '🇭🇰', 'United Arab Emirates': '🇦🇪',
    'Saudi Arabia': '🇸🇦', 'Qatar': '🇶🇦', 'Kuwait': '🇰🇼', 'Bahrain': '🇧🇭',
    'Nigeria': '🇳🇬', 'Kenya': '🇰🇪', 'Ghana': '🇬🇭', 'Morocco': '🇲🇦',
    'Tunisia': '🇹🇳', 'Algeria': '🇩🇿',
  };
  return map[country] ?? '🌍';
}

function AdminLogin({ onLogin, onSignIn }: { onLogin: (pw: string) => void; onSignIn?: () => void }) {
  const [pw, setPw] = useState('');
  return (
    <main className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="max-w-sm w-full space-y-4">
        <h1 className="text-2xl font-bold text-center text-foreground">🔒 Admin Login</h1>
        {onSignIn ? (
          <>
            <Button onClick={onSignIn} className="w-full">Sign in with your admin account</Button>
            <p className="text-center text-xs text-muted-foreground">or use the admin password</p>
          </>
        ) : (
          <p className="text-center text-sm text-muted-foreground">Your account isn't an admin. Use the admin password.</p>
        )}
        <Input type="password" value={pw} onChange={e => setPw(e.target.value)} placeholder="Admin password"
          onKeyDown={e => e.key === 'Enter' && onLogin(pw)} />
        <Button onClick={() => onLogin(pw)} className="w-full">Login</Button>
      </div>
    </main>
  );
}

export default function Admin() {
  const [password, setPassword] = useState<string | null>(() => sessionStorage.getItem('admin_pw'));
  const [verified, setVerified] = useState(false);
  const [games, setGames] = useState<GameSession[]>([]);
  const [blocked, setBlocked] = useState<BlockedIP[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [activePlayers, setActivePlayers] = useState<ActivePlayer[]>([]);
  const [loading, setLoading] = useState(false);
  const [blockIp, setBlockIp] = useState('');
  const [blockReason, setBlockReason] = useState('');
  const [expandedGame, setExpandedGame] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [activeTab, setActiveTab] = useState<'games' | 'users' | 'active' | 'ips'>('games');
  const navigate = useNavigate();
  const { isAdmin, checking } = useIsAdmin();
  const { user } = useAuth();
  const hasAccess = isAdmin || !!password;

  // A signed-in admin sends their session; otherwise the shared password is used.
  const getAdminHeaders = useCallback(async () => {
    const headers: Record<string, string> = { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY };
    if (isAdmin) {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) headers.Authorization = `Bearer ${session.access_token}`;
    } else if (password) {
      headers['x-admin-password'] = password;
    }
    return headers;
  }, [isAdmin, password]);

  const apiCall = useCallback(async (action: string, method = 'GET', body?: unknown) => {
    const opts: RequestInit = {
      method,
      headers: { ...(await getAdminHeaders()), 'Content-Type': 'application/json' },
    };
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin?action=${action}`,
      opts
    );
    if (res.status === 401) {
      toast.error(isAdmin ? 'Your session has expired. Please sign in again.' : 'Invalid password');
      setPassword(null);
      setVerified(false);
      sessionStorage.removeItem('admin_pw');
      throw new Error('Unauthorized');
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error ?? 'Request failed');
    return data;
  }, [getAdminHeaders, isAdmin]);

  const fetchData = useCallback(async () => {
    if (checking || !hasAccess) return;
    setLoading(true);
    try {
      const [dashboard, userResult, activeResult] = await Promise.all([
        apiCall('dashboard'),
        apiCall('list_users'),
        apiCall('active_players'),
      ]);
      setGames(dashboard.games ?? []);
      setBlocked(dashboard.blocked ?? []);
      setUsers(userResult.users ?? []);
      setActivePlayers(activeResult.players ?? []);
      setVerified(true);
    } catch (e) {
      // 401 is already reported in apiCall
      const message = (e as Error).message;
      if (message !== 'Unauthorized') toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [checking, hasAccess, apiCall]);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    if (!hasAccess || !verified) return;
    const interval = setInterval(fetchData, 15000);
    return () => clearInterval(interval);
  }, [hasAccess, verified, fetchData]);

  const handleLogin = (pw: string) => {
    setPassword(pw);
    sessionStorage.setItem('admin_pw', pw);
  };

  const handleBlock = async () => {
    if (!blockIp.trim()) return;
    try {
      await apiCall('block_ip', 'POST', { ip_address: blockIp.trim(), reason: blockReason.trim() || null });
      setBlockIp('');
      setBlockReason('');
      toast.success('IP blocked');
      fetchData();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const handleUnblock = async (ip: string) => {
    try {
      await apiCall('unblock_ip', 'POST', { ip_address: ip });
      toast.success('IP unblocked');
      fetchData();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const handleSpectate = (roomCode: string) => {
    sessionStorage.setItem('spectate_room', roomCode);
    navigate('/game?spectate=' + roomCode);
  };

  const handleSendReset = async (email: string) => {
    try {
      await apiCall('send_password_reset', 'POST', { email });
      toast.success(`Password reset sent to ${email}`);
    } catch {
      toast.error('Failed to send reset email');
    }
  };

  const handleBanUser = async (userId: string, username: string, ipAddress?: string | null) => {
    try {
      await apiCall('ban_user', 'POST', { user_id: userId, reason: `Banned by admin`, ip_address: ipAddress || undefined });
      toast.success(`${username} has been banned${ipAddress ? ` (IP ${ipAddress} also blocked)` : ''}`);
      fetchData();
    } catch (e) {
      toast.error(`Failed to ban user: ${(e as Error).message}`);
    }
  };

  const handleSuspendUser = async (userId: string, username: string, days: number) => {
    try {
      await apiCall('suspend_user', 'POST', { user_id: userId, days });
      toast.success(`${username} has been suspended for ${days} day${days === 1 ? '' : 's'}`);
      fetchData();
    } catch (e) {
      toast.error(`Failed to suspend user: ${(e as Error).message}`);
    }
  };

  const handleUnbanUser = async (userId: string, username: string) => {
    try {
      await apiCall('unban_user', 'POST', { user_id: userId });
      toast.success(`${username}'s account is active again`);
      fetchData();
    } catch (e) {
      toast.error(`Failed to restore account: ${(e as Error).message}`);
    }
  };

  const handleFinishGame = async (gameId: string) => {
    try {
      await apiCall('finish_game', 'POST', { game_id: gameId });
      toast.success('Game marked as finished');
      fetchData();
    } catch {
      toast.error('Failed to finish game');
    }
  };

  const handleResetPlayer = async (userId: string, username: string) => {
    if (!confirm(`Are you sure you want to reset all stats and game history for ${username}? This cannot be undone.`)) return;
    try {
      await apiCall('reset_player', 'POST', { user_id: userId });
      toast.success(`${username}'s stats have been reset`);
      fetchData();
    } catch {
      toast.error('Failed to reset player');
    }
  };

  const handleDeletePlayer = async (userId: string, username: string) => {
    if (!confirm(`Are you sure you want to PERMANENTLY DELETE ${username}'s account? This cannot be undone.`)) return;
    if (!confirm(`This is your last chance. Delete ${username} forever?`)) return;
    try {
      await apiCall('delete_player', 'POST', { user_id: userId });
      toast.success(`${username}'s account has been deleted`);
      fetchData();
    } catch (e) {
      toast.error(`Failed to delete player: ${(e as Error).message}`);
    }
  };

  if (!checking && !hasAccess) {
    return <AdminLogin onLogin={handleLogin} onSignIn={user ? undefined : () => navigate('/auth')} />;
  }

  if (!verified) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-background p-4">
        <p className="text-muted-foreground">🔐 Verifying credentials…</p>
      </main>
    );
  }

  const activeGames = games.filter(g => g.status === 'lobby' || g.status === 'playing');
  const finishedGames = games.filter(g => g.status === 'finished');

  const filteredUsers = users.filter(u => {
    if (!userSearch) return true;
    const q = userSearch.toLowerCase();
    return u.username.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || (u.last_ip ?? '').includes(q);
  });

  return (
    <main className="min-h-screen bg-background p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-bold text-foreground">🛡️ Admin Dashboard</h1>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={fetchData} disabled={loading}>
              {loading ? '⏳' : '🔄'} Refresh
            </Button>
            {isAdmin ? (
              <Button variant="ghost" size="sm" onClick={() => navigate('/')}>
                ← Home
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => { setPassword(null); setVerified(false); sessionStorage.removeItem('admin_pw'); }}>
                Logout
              </Button>
            )}
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          <StatCard label="Active Games" value={activeGames.length} emoji="🎮" />
          <StatCard label="Total Games" value={games.length} emoji="📊" />
          <StatCard label="Connected Players" value={activePlayers.length} emoji="🟢" />
          <StatCard label="Active In Games" value={activeGames.reduce((s, g) => s + g.player_count, 0)} emoji="👥" />
          <StatCard label="Registered Users" value={users.length} emoji="👤" />
          <StatCard label="Blocked IPs" value={blocked.length} emoji="🚫" />
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-muted rounded-lg p-1">
          {(['games', 'users', 'active', 'ips'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex-1 px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                activeTab === tab
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab === 'games' ? '🎮 Games' : tab === 'users' ? '👤 Users' : tab === 'active' ? '🟢 Active' : '🚫 IP Bans'}
            </button>
          ))}
        </div>

        {/* Games Tab */}
        {activeTab === 'games' && (
          <>
            <section className="space-y-3">
              <h2 className="text-xl font-bold text-foreground">🎮 Active Games ({activeGames.length})</h2>
              {activeGames.length === 0 && <p className="text-muted-foreground text-sm">No active games right now.</p>}
              {activeGames.map(g => (
                <GameCard key={g.id} game={g} expanded={expandedGame === g.id}
                  getAdminHeaders={getAdminHeaders}
                  onToggle={() => setExpandedGame(expandedGame === g.id ? null : g.id)}
                  onSpectate={() => handleSpectate(g.room_code)}
                  onBlockIp={(ip) => { setBlockIp(ip); setActiveTab('ips'); }}
                  onFinish={() => handleFinishGame(g.id)}
                />
              ))}
            </section>
            <section className="space-y-3">
              <h2 className="text-xl font-bold text-foreground">📜 Game History ({finishedGames.length})</h2>
              {finishedGames.map(g => (
                <GameCard key={g.id} game={g} expanded={expandedGame === g.id}
                  getAdminHeaders={getAdminHeaders}
                  onToggle={() => setExpandedGame(expandedGame === g.id ? null : g.id)}
                  onBlockIp={(ip) => { setBlockIp(ip); setActiveTab('ips'); }}
                />
              ))}
            </section>
          </>
        )}

        {/* Users Tab */}
        {activeTab === 'users' && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-foreground">👤 User Management ({users.length})</h2>
              <Input
                value={userSearch}
                onChange={e => setUserSearch(e.target.value)}
                placeholder="Search by username, email, or IP…"
                className="max-w-xs"
              />
            </div>
            <div className="bg-card rounded-xl border overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-muted-foreground text-xs border-b">
                      <th className="p-3">User</th>
                      <th className="p-3">Email</th>
                      <th className="p-3">Provider</th>
                      <th className="p-3">Elo</th>
                      <th className="p-3">Games</th>
                      <th className="p-3">Last IP</th>
                      <th className="p-3">Last Location</th>
                      <th className="p-3">Last Sign In</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map(u => (
                      <tr key={u.id} className="border-t border-border/50 hover:bg-muted/30 transition-colors">
                        <td className="p-3">
                          <div className="flex items-center gap-2">
                            {u.avatar_url ? (
                              <img src={u.avatar_url} alt="" className="w-6 h-6 rounded-full" />
                            ) : (
                              <div className="w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs">
                                {u.username.charAt(0).toUpperCase()}
                              </div>
                            )}
                            <span className="font-medium text-foreground">{u.username}</span>
                            {u.is_admin && (
                              <span className="text-xs px-1.5 py-0.5 rounded bg-primary/20 text-primary">Admin</span>
                            )}
                          </div>
                        </td>
                        <td className="p-3 text-muted-foreground font-mono text-xs">{u.email}</td>
                        <td className="p-3">
                          <span className={`text-xs px-1.5 py-0.5 rounded ${
                            u.is_google
                              ? 'bg-blue-500/20 text-blue-400'
                              : 'bg-muted text-muted-foreground'
                          }`}>
                            {u.is_google ? '🔵 Google' : '✉️ Email'}
                          </span>
                        </td>
                        <td className="p-3 font-medium text-foreground">{u.elo}</td>
                        <td className="p-3 text-muted-foreground">
                          {u.games_played}P / {u.games_won}W
                        </td>
                        <td className="p-3">
                          {u.last_ip ? (
                            <a
                              href={`https://iplocation.com/?ip=${u.last_ip}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-mono text-muted-foreground hover:text-foreground hover:underline"
                              title="Look up IP on iplocation.com"
                            >
                              {u.last_ip}
                            </a>
                          ) : (
                            <span className="text-xs text-muted-foreground/50">—</span>
                          )}
                        </td>
                        <td className="p-3 text-xs text-muted-foreground">
                          {u.last_country ? (
                            <span>
                              {getCountryFlag(u.last_country)} {u.last_city}{u.last_region ? `, ${u.last_region}` : ''}
                            </span>
                          ) : '—'}
                        </td>
                        <td className="p-3 text-xs text-muted-foreground">
                          {u.last_sign_in
                            ? new Date(u.last_sign_in).toLocaleString()
                            : 'Never'}
                        </td>
                        <td className="p-3">
                          {u.is_banned ? (
                            <span className="text-xs px-1.5 py-0.5 rounded bg-destructive/20 text-destructive">
                              Banned
                            </span>
                          ) : u.suspended_until ? (
                            <span className="text-xs px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600">
                              Suspended until {new Date(u.suspended_until).toLocaleString()}
                            </span>
                          ) : (
                            <span className="text-xs px-1.5 py-0.5 rounded bg-green-500/20 text-green-400">
                              Active
                            </span>
                          )}
                        </td>
                        <td className="p-3">
                          <div className="flex gap-1 flex-wrap">
                            {!u.is_google && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 text-xs"
                                onClick={() => handleSendReset(u.email)}
                              >
                                🔑 Reset PW
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-xs text-amber-400"
                              onClick={() => handleResetPlayer(u.id, u.username)}
                            >
                              🔄 Reset Stats
                            </Button>
                            {!u.is_admin && (
                              <>
                                {u.is_banned || u.suspended_until ? (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 text-xs text-green-600"
                                    onClick={() => handleUnbanUser(u.id, u.username)}
                                  >
                                    {u.is_banned ? '✅ Unban' : '✅ Lift suspension'}
                                  </Button>
                                ) : (
                                  <>
                                    <DropdownMenu>
                                      <DropdownMenuTrigger asChild>
                                        <Button variant="ghost" size="sm" className="h-7 text-xs text-amber-600">
                                          ⏸️ Suspend
                                        </Button>
                                      </DropdownMenuTrigger>
                                      <DropdownMenuContent align="end">
                                        {SUSPENSION_DAYS.map(days => (
                                          <DropdownMenuItem key={days} onSelect={() => handleSuspendUser(u.id, u.username, days)}>
                                            For {days} day{days === 1 ? '' : 's'}
                                          </DropdownMenuItem>
                                        ))}
                                      </DropdownMenuContent>
                                    </DropdownMenu>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-7 text-xs text-destructive"
                                      onClick={() => handleBanUser(u.id, u.username, u.last_ip)}
                                    >
                                      🚫 Ban + IP
                                    </Button>
                                  </>
                                )}
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 text-xs text-destructive"
                                  onClick={() => handleDeletePlayer(u.id, u.username)}
                                >
                                  🗑️ Delete
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredUsers.length === 0 && (
                      <tr>
                        <td colSpan={10} className="p-6 text-center text-muted-foreground">
                          {userSearch ? 'No users match your search.' : 'No registered users yet.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* Active Players Tab */}
        {activeTab === 'active' && (
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-foreground">🟢 Active Players & Guests ({activePlayers.length})</h2>
            {activePlayers.length === 0 ? (
              <p className="text-muted-foreground text-sm">No players currently connected.</p>
            ) : (
              <div className="bg-card rounded-xl border overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-muted-foreground text-xs border-b">
                        <th className="p-3">Player</th>
                        <th className="p-3">Room</th>
                        <th className="p-3">Status</th>
                        <th className="p-3">IP Address</th>
                        <th className="p-3">Location</th>
                        <th className="p-3">Country</th>
                        <th className="p-3">Type</th>
                        <th className="p-3">Joined</th>
                        <th className="p-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activePlayers.map((p, i) => (
                        <tr key={`${p.room_code}-${p.player_name}-${i}`} className="border-t border-border/50 hover:bg-muted/30 transition-colors">
                          <td className="p-3 font-medium text-foreground">{p.player_name}</td>
                          <td className="p-3">
                            <span className="font-mono text-xs bg-muted px-1.5 py-0.5 rounded text-foreground">{p.room_code}</span>
                          </td>
                          <td className="p-3">
                            <span className={`text-xs px-1.5 py-0.5 rounded ${
                              p.game_status === 'playing'
                                ? 'bg-primary/20 text-primary'
                                : 'bg-accent/20 text-accent-foreground'
                            }`}>
                              {p.game_status.toUpperCase()}
                            </span>
                          </td>
                          <td className="p-3">
                            <a
                              href={`https://iplocation.com/?ip=${p.ip_address}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-mono text-muted-foreground hover:text-foreground hover:underline"
                              title="Look up IP on iplocation.com"
                            >
                              {p.ip_address}
                            </a>
                          </td>
                          <td className="p-3 text-xs text-muted-foreground">
                            {p.city && p.city !== 'Unknown' ? `${p.city}${p.region ? `, ${p.region}` : ''}` : '—'}
                          </td>
                          <td className="p-3 text-sm">
                            {getCountryFlag(p.country)} <span className="text-xs text-muted-foreground">{p.country || '—'}</span>
                          </td>
                          <td className="p-3">
                            {p.is_returning ? (
                              <span className="text-xs px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-400">Returning</span>
                            ) : (
                              <span className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground">New</span>
                            )}
                          </td>
                          <td className="p-3 text-xs text-muted-foreground">
                            {p.joined_at ? new Date(p.joined_at).toLocaleTimeString() : '—'}
                          </td>
                          <td className="p-3">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-xs text-destructive"
                              onClick={() => { setBlockIp(p.ip_address); setBlockReason(`Blocked active player: ${p.player_name}`); setActiveTab('ips'); }}
                            >
                              🚫 Block IP
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        )}

        {/* IP Bans Tab */}
        {activeTab === 'ips' && (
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
        )}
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

function GameCard({ game, expanded, onToggle, onSpectate, onBlockIp, onFinish, getAdminHeaders }: {
  game: GameSession; expanded: boolean; onToggle: () => void;
  onSpectate?: () => void;
  onBlockIp: (ip: string) => void;
  onFinish?: () => void;
  getAdminHeaders: () => Promise<Record<string, string>>;
}) {
  const statusColors: Record<string, string> = {
    lobby: 'bg-accent/20 text-accent-foreground',
    playing: 'bg-primary/20 text-primary',
    finished: 'bg-muted text-muted-foreground',
  };

  const fmt = (s: string | null) => s ? new Date(s).toLocaleString() : '—';
  const duration = (() => {
    if (!game.started_at) return null;
    const end = game.ended_at ? new Date(game.ended_at).getTime() : Date.now();
    const ms = end - new Date(game.started_at).getTime();
    if (ms < 0) return null;
    const mins = Math.floor(ms / 60000);
    const hrs = Math.floor(mins / 60);
    return hrs > 0 ? `${hrs}h ${mins % 60}m` : `${mins}m`;
  })();

  return (
    <div className="bg-card rounded-xl border overflow-hidden">
      <button onClick={onToggle} className="w-full p-4 flex items-center justify-between text-left hover:bg-muted/30 transition-colors">
        <div className="flex items-center gap-3 flex-wrap">
          <span className={`text-xs font-medium px-2 py-1 rounded ${statusColors[game.status] ?? ''}`}>
            {game.status.toUpperCase()}
          </span>
          <span className="font-medium text-foreground">{game.room_code}</span>
          <span className="text-sm text-muted-foreground">by {game.host_name}</span>
          <span className="text-sm text-muted-foreground">👥 {game.player_count}</span>
          {(game.ai_player_count ?? 0) > 0 && (
            <span className="text-sm text-muted-foreground">🤖 {game.ai_player_count}</span>
          )}
          {game.map_size && <span className="text-xs text-muted-foreground uppercase bg-muted px-1.5 py-0.5 rounded">{game.map_size}</span>}
          {game.winner_name && <span className="text-sm text-yellow-500">🏆 {game.winner_name}</span>}
          {duration && <span className="text-xs text-muted-foreground">⏱ {duration}</span>}
        </div>
        <span className="text-muted-foreground text-xs">{expanded ? '▲' : '▼'}</span>
      </button>

      {expanded && (
        <div className="px-4 pb-4 space-y-3 border-t border-border/50">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 text-xs">
            <div><span className="text-muted-foreground">Created:</span> <span className="text-foreground">{fmt(game.created_at)}</span></div>
            <div><span className="text-muted-foreground">Started:</span> <span className="text-foreground">{fmt(game.started_at)}</span></div>
            <div><span className="text-muted-foreground">Ended:</span> <span className="text-foreground">{fmt(game.ended_at)}</span></div>
            <div><span className="text-muted-foreground">AI players:</span> <span className="text-foreground">{game.ai_player_count ?? 0}</span></div>
          </div>
          <div className="flex gap-2 flex-wrap pt-3">
            {onSpectate && game.status !== 'finished' && (
              <Button size="sm" variant="outline" onClick={onSpectate}>
                👁️ Spectate
              </Button>
            )}
            <LiveGameStatsDialog roomCode={game.room_code} hostName={game.host_name} gameId={game.id} status={game.status} getAdminHeaders={getAdminHeaders} />

            {onFinish && game.status !== 'finished' && (
              <Button size="sm" variant="destructive" onClick={onFinish}>
                🛑 Force Finish
              </Button>
            )}
          </div>

          {game.player_sessions?.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Players:</p>
              {game.player_sessions.map(ps => (
                <div key={ps.id} className="flex items-center justify-between bg-muted/30 rounded px-3 py-1.5 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-foreground">{ps.player_name}</span>
                    {ps.is_returning && <span className="text-[10px] bg-accent/20 text-accent-foreground rounded px-1">Returning</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    {ps.country && (
                      <span className="text-xs text-muted-foreground">
                        {getCountryFlag(ps.country)} {ps.city}{ps.region ? `, ${ps.region}` : ''}{ps.country ? ` (${ps.country})` : ''}
                      </span>
                    )}
                    {ps.ip_address && (
                      <div className="flex items-center gap-1">
                        <a
                          href={`https://iplocation.com/?ip=${ps.ip_address}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-foreground hover:underline font-mono"
                          title="Look up IP on iplocation.com"
                        >
                          {ps.ip_address}
                        </a>
                        <button
                          onClick={() => onBlockIp(ps.ip_address)}
                          className="text-xs text-destructive hover:bg-destructive/10 rounded px-1"
                          title="Block this IP"
                        >
                          🚫
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
