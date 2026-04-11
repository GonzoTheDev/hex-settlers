import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from 'sonner';
import { TrendingUp, TrendingDown, Trophy, Clock } from 'lucide-react';

const getEloTier = (elo: number) => {
  if (elo >= 1800) return { name: 'Master', color: 'text-amber-400', icon: '👑' };
  if (elo >= 1500) return { name: 'Diamond', color: 'text-cyan-400', icon: '💎' };
  if (elo >= 1200) return { name: 'Gold', color: 'text-yellow-500', icon: '🥇' };
  if (elo >= 1000) return { name: 'Silver', color: 'text-gray-400', icon: '🥈' };
  return { name: 'Bronze', color: 'text-amber-700', icon: '🥉' };
};

interface GameHistoryEntry {
  id: string;
  played_at: string;
  placement: number;
  player_count: number;
  elo_before: number;
  elo_after: number;
  elo_change: number;
  is_winner: boolean;
  map_size: string | null;
  points: number;
}

function GameHistoryTab({ userId }: { userId: string }) {
  const [games, setGames] = useState<GameHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchHistory = async () => {
      const { data, error } = await supabase
        .from('game_history')
        .select('*')
        .eq('user_id', userId)
        .order('played_at', { ascending: false })
        .limit(50);
      if (!error && data) setGames(data as any);
      setLoading(false);
    };
    fetchHistory();
  }, [userId]);

  if (loading) return <p className="text-sm text-muted-foreground text-center py-4">Loading…</p>;
  if (games.length === 0) return <p className="text-sm text-muted-foreground text-center py-4">No ranked games played yet.</p>;

  return (
    <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
      {games.map(g => {
        const date = new Date(g.played_at);
        const timeAgo = getTimeAgo(date);
        return (
          <div key={g.id} className="flex items-center gap-3 bg-secondary/30 rounded-lg px-3 py-2">
            <div className="flex-shrink-0">
              {g.is_winner ? (
                <Trophy className="h-4 w-4 text-yellow-500" />
              ) : (
                <span className="text-sm text-muted-foreground font-bold">#{g.placement}</span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-foreground">
                  {g.is_winner ? '🏆 Victory' : `#${g.placement} of ${g.player_count}`}
                </span>
                {g.map_size && (
                  <span className="text-[10px] bg-secondary/60 text-muted-foreground rounded px-1.5 py-0.5 uppercase">{g.map_size}</span>
                )}
              </div>
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <Clock className="h-3 w-3" />
                {timeAgo}
              </div>
            </div>
            <div className="flex flex-col items-end">
              <span className="flex items-center gap-0.5 text-sm font-bold text-amber-400">
                +{g.points} pts
              </span>
              <span className={`flex items-center gap-0.5 text-[11px] ${g.elo_change >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                {g.elo_change >= 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                {g.elo_change >= 0 ? '+' : ''}{g.elo_change} elo
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function getTimeAgo(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString();
}

const Profile = () => {
  const { user, profile, loading, signOut, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [initialized, setInitialized] = useState(false);
  const [tab, setTab] = useState<'stats' | 'history'>('stats');

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-background">
        <p className="text-muted-foreground">Loading…</p>
      </main>
    );
  }

  if (!user) {
    navigate('/auth');
    return null;
  }

  if (profile && !initialized) {
    setUsername(profile.username);
    setInitialized(true);
  }

  const handleSave = async () => {
    if (!username.trim()) {
      toast.error('Username cannot be empty');
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from('profiles')
      .update({ username: username.trim(), updated_at: new Date().toISOString() })
      .eq('id', user.id);
    setSaving(false);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success('Profile updated!');
      await refreshProfile();
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please upload an image file');
      return;
    }
    setUploading(true);
    const ext = file.name.split('.').pop();
    const filePath = `${user.id}/avatar.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(filePath, file, { upsert: true });

    if (uploadError) {
      toast.error(uploadError.message);
      setUploading(false);
      return;
    }

    const { data: { publicUrl } } = supabase.storage
      .from('avatars')
      .getPublicUrl(filePath);

    const avatarUrlWithCacheBust = `${publicUrl}?t=${Date.now()}`;

    await supabase
      .from('profiles')
      .update({ avatar_url: avatarUrlWithCacheBust, updated_at: new Date().toISOString() })
      .eq('id', user.id);

    setUploading(false);
    toast.success('Avatar updated!');
    await refreshProfile();
  };

  const handleResetStats = async () => {
    if (!confirm('Are you sure you want to reset all your stats, elo, and game history? This cannot be undone.')) return;
    if (!confirm('This is your last chance. Reset everything?')) return;
    setResetting(true);
    try {
      // Delete game history
      await supabase.from('game_history').delete().eq('user_id', user.id);
      // Reset profile stats
      await supabase.from('profiles').update({
        elo: 1000,
        games_played: 0,
        games_won: 0,
        losses: 0,
        updated_at: new Date().toISOString(),
      }).eq('id', user.id);
      toast.success('Stats reset successfully!');
      await refreshProfile();
    } catch {
      toast.error('Failed to reset stats');
    } finally {
      setResetting(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  const winRate = profile && profile.games_played > 0
    ? Math.round((profile.games_won / profile.games_played) * 100)
    : 0;

  const tier = profile ? getEloTier(profile.elo) : getEloTier(1000);

  return (
    <main
      className="min-h-screen flex items-center justify-center p-4 relative"
      style={{ backgroundImage: 'url(/images/hero-bg.png)', backgroundSize: 'cover', backgroundPosition: 'center' }}
    >
      <div className="absolute inset-0 bg-black/50" />
      <div className="max-w-md w-full space-y-6 relative z-10">
        <header className="text-center">
          <h1 className="text-4xl font-black text-white drop-shadow-lg mb-2">⬡ Hex Settlers</h1>
          <p className="text-white/70">Your Profile</p>
        </header>

        <Card className="bg-card/95 backdrop-blur-sm">
          <CardHeader className="items-center">
            <div className="relative group cursor-pointer" onClick={() => fileInputRef.current?.click()}>
              <Avatar className="w-24 h-24 border-4 border-primary">
                <AvatarImage src={profile?.avatar_url ?? undefined} />
                <AvatarFallback className="text-2xl font-bold bg-primary text-primary-foreground">
                  {profile?.username?.charAt(0)?.toUpperCase() ?? '?'}
                </AvatarFallback>
              </Avatar>
              <div className="absolute inset-0 bg-black/40 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <span className="text-white text-xs font-medium">
                  {uploading ? '⏳' : '📷'}
                </span>
              </div>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleAvatarUpload}
            />
            <CardTitle className="text-xl">{profile?.username ?? 'Player'}</CardTitle>
            <p className="text-sm text-muted-foreground">{user.email}</p>
            {/* Elo tier badge */}
            <div className={`flex items-center gap-1.5 ${tier.color} font-bold text-lg`}>
              <span>{tier.icon}</span>
              <span>{profile?.elo ?? 1000}</span>
              <span className="text-xs font-normal text-muted-foreground">({tier.name})</span>
            </div>
          </CardHeader>

          <CardContent className="space-y-6">
            {/* Friend code */}
            {profile?.friend_code && (
              <div className="text-center bg-secondary/50 rounded-lg p-3">
                <p className="text-xs text-muted-foreground mb-1">Friend Code</p>
                <p className="font-mono font-black text-lg tracking-[0.3em] text-accent">{profile.friend_code}</p>
                <button
                  className="text-xs text-muted-foreground hover:text-foreground mt-1 cursor-pointer"
                  onClick={() => {
                    navigator.clipboard.writeText(profile.friend_code!);
                    toast.success('Friend code copied!');
                  }}
                >📋 Copy</button>
              </div>
            )}

            {/* Tab switcher */}
            <div className="flex rounded-lg bg-secondary/30 p-1">
              <button
                onClick={() => setTab('stats')}
                className={`flex-1 text-sm font-medium rounded-md py-1.5 transition-colors ${tab === 'stats' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              >
                📊 Stats
              </button>
              <button
                onClick={() => setTab('history')}
                className={`flex-1 text-sm font-medium rounded-md py-1.5 transition-colors ${tab === 'history' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              >
                📜 Game History
              </button>
            </div>

            {tab === 'stats' ? (
              <>
                {/* Stats */}
                <div className="grid grid-cols-4 gap-3 text-center">
                  <div className="bg-secondary/50 rounded-lg p-3">
                    <p className="text-2xl font-black text-foreground">{profile?.games_played ?? 0}</p>
                    <p className="text-xs text-muted-foreground">Games</p>
                  </div>
                  <div className="bg-secondary/50 rounded-lg p-3">
                    <p className="text-2xl font-black text-foreground">{profile?.games_won ?? 0}</p>
                    <p className="text-xs text-muted-foreground">Wins</p>
                  </div>
                  <div className="bg-secondary/50 rounded-lg p-3">
                    <p className="text-2xl font-black text-foreground">{profile?.losses ?? 0}</p>
                    <p className="text-xs text-muted-foreground">Losses</p>
                  </div>
                  <div className="bg-secondary/50 rounded-lg p-3">
                    <p className="text-2xl font-black text-foreground">{winRate}%</p>
                    <p className="text-xs text-muted-foreground">Win Rate</p>
                  </div>
                </div>

                {/* Edit username */}
                <div className="space-y-2">
                  <label className="text-sm font-medium text-card-foreground">Username</label>
                  <div className="flex gap-2">
                    <Input
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Your username"
                    />
                    <Button onClick={handleSave} disabled={saving}>
                      {saving ? '…' : 'Save'}
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <GameHistoryTab userId={user.id} />
            )}

            <div className="flex flex-col gap-2">
              <Button onClick={() => navigate('/lobby')} className="w-full" size="lg">
                ⚔️ Play Now
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => navigate('/friends')} className="w-full">
                  👥 Friends
                </Button>
                <Button variant="outline" onClick={() => navigate('/leaderboard')} className="w-full">
                  🏆 Leaderboard
                </Button>
              </div>
              <Button variant="ghost" onClick={handleSignOut} className="w-full text-destructive">
                Sign Out
              </Button>
              <Button variant="ghost" onClick={handleResetStats} disabled={resetting} className="w-full text-destructive/70">
                {resetting ? '⏳ Resetting…' : '🔄 Reset All Stats'}
              </Button>
              <Button variant="ghost" onClick={() => navigate('/')} className="w-full">
                ← Back to Home
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
};

export default Profile;
