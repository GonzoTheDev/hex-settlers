import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from 'sonner';
import { TrendingUp, TrendingDown, Trophy, Clock, UserPlus, UserMinus } from 'lucide-react';

const getEloTier = (elo: number) => {
  if (elo >= 1800) return { name: 'Master', color: 'text-amber-400', icon: '👑' };
  if (elo >= 1500) return { name: 'Diamond', color: 'text-cyan-400', icon: '💎' };
  if (elo >= 1200) return { name: 'Gold', color: 'text-yellow-500', icon: '🥇' };
  if (elo >= 1000) return { name: 'Silver', color: 'text-gray-400', icon: '🥈' };
  return { name: 'Bronze', color: 'text-amber-700', icon: '🥉' };
};

interface ProfileData {
  id: string;
  username: string;
  avatar_url: string | null;
  elo: number;
  games_played: number;
  games_won: number;
  losses: number;
  friend_code: string | null;
}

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

const PublicProfile = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [profileData, setProfileData] = useState<ProfileData | null>(null);
  const [games, setGames] = useState<GameHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'stats' | 'history'>('stats');
  const [friendStatus, setFriendStatus] = useState<'none' | 'friends' | 'pending_sent' | 'pending_received'>('none');
  const [friendshipId, setFriendshipId] = useState<string | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Redirect to own profile page if viewing self
  const isOwnProfile = user?.id === id;

  useEffect(() => {
    if (!id) return;
    if (isOwnProfile) {
      navigate('/profile', { replace: true });
      return;
    }
    fetchProfile();
    fetchGameHistory();
    if (user) fetchFriendStatus();
  }, [id, user]);

  const fetchProfile = async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, username, avatar_url, elo, games_played, games_won, losses, friend_code')
      .eq('id', id!)
      .single();
    if (error || !data) {
      setLoading(false);
      return;
    }
    setProfileData(data);
    setLoading(false);
  };

  const fetchGameHistory = async () => {
    const { data } = await supabase
      .from('game_history')
      .select('*')
      .eq('user_id', id!)
      .order('played_at', { ascending: false })
      .limit(50);
    if (data) setGames(data as any);
  };

  const fetchFriendStatus = async () => {
    if (!user || !id) return;

    // Check friendship
    const { data: friendships } = await supabase
      .from('friendships')
      .select('id')
      .or(`and(user1_id.eq.${user.id},user2_id.eq.${id}),and(user1_id.eq.${id},user2_id.eq.${user.id})`)
      .limit(1);
    if (friendships && friendships.length > 0) {
      setFriendStatus('friends');
      setFriendshipId(friendships[0].id);
      return;
    }

    // Check outgoing request
    const { data: sent } = await supabase
      .from('friend_requests')
      .select('id')
      .eq('from_user_id', user.id)
      .eq('to_user_id', id)
      .eq('status', 'pending')
      .limit(1);
    if (sent && sent.length > 0) {
      setFriendStatus('pending_sent');
      setRequestId(sent[0].id);
      return;
    }

    // Check incoming request
    const { data: received } = await supabase
      .from('friend_requests')
      .select('id')
      .eq('from_user_id', id)
      .eq('to_user_id', user.id)
      .eq('status', 'pending')
      .limit(1);
    if (received && received.length > 0) {
      setFriendStatus('pending_received');
      setRequestId(received[0].id);
      return;
    }

    setFriendStatus('none');
  };

  const handleAddFriend = async () => {
    if (!user || !id) return;
    setActionLoading(true);
    const { error } = await supabase
      .from('friend_requests')
      .insert({ from_user_id: user.id, to_user_id: id });
    setActionLoading(false);
    if (error) {
      if (error.code === '23505') toast.info('Request already sent!');
      else toast.error(error.message);
    } else {
      toast.success('Friend request sent!');
      fetchFriendStatus();
    }
  };

  const handleRemoveFriend = async () => {
    if (!friendshipId) return;
    setActionLoading(true);
    await supabase.from('friendships').delete().eq('id', friendshipId);
    setActionLoading(false);
    toast.success('Friend removed');
    setFriendStatus('none');
    setFriendshipId(null);
  };

  const handleAcceptRequest = async () => {
    if (!user || !id || !requestId) return;
    setActionLoading(true);
    await supabase.from('friendships').insert({ user1_id: id, user2_id: user.id });
    await supabase.from('friend_requests').update({ status: 'accepted' }).eq('id', requestId);
    setActionLoading(false);
    toast.success('Friend added!');
    fetchFriendStatus();
  };

  const handleCancelRequest = async () => {
    if (!requestId) return;
    setActionLoading(true);
    await supabase.from('friend_requests').delete().eq('id', requestId);
    setActionLoading(false);
    toast.success('Request cancelled');
    setFriendStatus('none');
    setRequestId(null);
  };

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-background">
        <p className="text-muted-foreground">Loading…</p>
      </main>
    );
  }

  if (!profileData) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center space-y-4">
          <p className="text-muted-foreground text-lg">Player not found</p>
          <Button variant="ghost" onClick={() => navigate(-1)}>← Go Back</Button>
        </div>
      </main>
    );
  }

  const tier = getEloTier(profileData.elo);
  const winRate = profileData.games_played > 0
    ? Math.round((profileData.games_won / profileData.games_played) * 100)
    : 0;

  return (
    <main
      className="min-h-screen flex items-center justify-center p-4 relative"
      style={{ backgroundImage: 'url(/images/hero-bg.png)', backgroundSize: 'cover', backgroundPosition: 'center' }}
    >
      <div className="absolute inset-0 bg-black/50" />
      <div className="max-w-md w-full space-y-6 relative z-10">
        <header className="text-center">
          <h1 className="text-4xl font-black text-white drop-shadow-lg mb-2">⬡ Hex Settlers</h1>
          <p className="text-white/70">Player Profile</p>
        </header>

        <Card className="bg-card/95 backdrop-blur-sm">
          <CardHeader className="items-center">
            <Avatar className="w-24 h-24 border-4 border-primary">
              <AvatarImage src={profileData.avatar_url ?? undefined} />
              <AvatarFallback className="text-2xl font-bold bg-primary text-primary-foreground">
                {profileData.username?.charAt(0)?.toUpperCase() ?? '?'}
              </AvatarFallback>
            </Avatar>
            <CardTitle className="text-xl">{profileData.username}</CardTitle>
            <div className={`flex items-center gap-1.5 ${tier.color} font-bold text-lg`}>
              <span>{tier.icon}</span>
              <span>{profileData.elo}</span>
              <span className="text-xs font-normal text-muted-foreground">({tier.name})</span>
            </div>

            {/* Friend action button */}
            {user && !isOwnProfile && (
              <div className="pt-2">
                {friendStatus === 'none' && (
                  <Button size="sm" onClick={handleAddFriend} disabled={actionLoading} className="gap-1.5">
                    <UserPlus className="h-4 w-4" /> Add Friend
                  </Button>
                )}
                {friendStatus === 'friends' && (
                  <Button size="sm" variant="outline" onClick={handleRemoveFriend} disabled={actionLoading} className="gap-1.5 text-destructive">
                    <UserMinus className="h-4 w-4" /> Unfriend
                  </Button>
                )}
                {friendStatus === 'pending_sent' && (
                  <Button size="sm" variant="outline" onClick={handleCancelRequest} disabled={actionLoading}>
                    Request Pending — Cancel
                  </Button>
                )}
                {friendStatus === 'pending_received' && (
                  <Button size="sm" onClick={handleAcceptRequest} disabled={actionLoading} className="gap-1.5">
                    <UserPlus className="h-4 w-4" /> Accept Friend Request
                  </Button>
                )}
              </div>
            )}
          </CardHeader>

          <CardContent className="space-y-6">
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
              <div className="grid grid-cols-4 gap-3 text-center">
                <div className="bg-secondary/50 rounded-lg p-3">
                  <p className="text-2xl font-black text-foreground">{profileData.games_played}</p>
                  <p className="text-xs text-muted-foreground">Games</p>
                </div>
                <div className="bg-secondary/50 rounded-lg p-3">
                  <p className="text-2xl font-black text-foreground">{profileData.games_won}</p>
                  <p className="text-xs text-muted-foreground">Wins</p>
                </div>
                <div className="bg-secondary/50 rounded-lg p-3">
                  <p className="text-2xl font-black text-foreground">{profileData.losses}</p>
                  <p className="text-xs text-muted-foreground">Losses</p>
                </div>
                <div className="bg-secondary/50 rounded-lg p-3">
                  <p className="text-2xl font-black text-foreground">{winRate}%</p>
                  <p className="text-xs text-muted-foreground">Win Rate</p>
                </div>
              </div>
            ) : (
              <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
                {games.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-4">No ranked games played yet.</p>
                ) : (
                  games.map(g => {
                    const date = new Date(g.played_at);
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
                            {getTimeAgo(date)}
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
                  })
                )}
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Button variant="ghost" onClick={() => navigate(-1)} className="w-full">
                ← Go Back
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
};

export default PublicProfile;
