import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type TimeFilter = 'weekly' | 'monthly' | 'yearly' | 'all';

interface LeaderboardEntry {
  id: string;
  username: string;
  avatar_url: string | null;
  elo: number;
  games_played: number;
  games_won: number;
  losses: number;
}

const Leaderboard = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [filter, setFilter] = useState<TimeFilter>('all');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchLeaderboard();
  }, [filter]);

  const fetchLeaderboard = async () => {
    setLoading(true);
    // For all-time, just sort by elo. For time-based, we still sort by elo
    // but could filter by recent activity (using updated_at).
    let query = supabase
      .from('profiles')
      .select('id, username, avatar_url, elo, games_played, games_won, losses')
      .gt('games_played', 0)
      .order('elo', { ascending: false })
      .limit(100);

    if (filter !== 'all') {
      const now = new Date();
      let since: Date;
      switch (filter) {
        case 'weekly': since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000); break;
        case 'monthly': since = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000); break;
        case 'yearly': since = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000); break;
      }
      query = query.gte('updated_at', since!.toISOString());
    }

    const { data } = await query;
    setEntries((data as LeaderboardEntry[]) ?? []);
    setLoading(false);
  };

  const getRankEmoji = (rank: number) => {
    if (rank === 0) return '🥇';
    if (rank === 1) return '🥈';
    if (rank === 2) return '🥉';
    return `#${rank + 1}`;
  };

  const getEloTier = (elo: number) => {
    if (elo >= 1800) return { name: 'Master', color: 'text-amber-400' };
    if (elo >= 1500) return { name: 'Diamond', color: 'text-cyan-400' };
    if (elo >= 1200) return { name: 'Gold', color: 'text-yellow-500' };
    if (elo >= 1000) return { name: 'Silver', color: 'text-gray-400' };
    return { name: 'Bronze', color: 'text-amber-700' };
  };

  return (
    <main
      className="min-h-screen flex items-center justify-center p-4 relative"
      style={{ backgroundImage: 'url(/images/hero-bg.png)', backgroundSize: 'cover', backgroundPosition: 'center' }}
    >
      <div className="absolute inset-0 bg-black/50" />
      <div className="max-w-2xl w-full space-y-6 relative z-10">
        <header className="text-center">
          <h1 className="text-4xl font-black text-white drop-shadow-lg mb-2">🏆 Leaderboard</h1>
          <p className="text-white/70">Top ranked Hex Settlers players</p>
        </header>

        <Card className="bg-card/95 backdrop-blur-sm">
          <CardHeader className="pb-2">
            <Tabs value={filter} onValueChange={(v) => setFilter(v as TimeFilter)}>
              <TabsList className="w-full grid grid-cols-4">
                <TabsTrigger value="weekly">Weekly</TabsTrigger>
                <TabsTrigger value="monthly">Monthly</TabsTrigger>
                <TabsTrigger value="yearly">Yearly</TabsTrigger>
                <TabsTrigger value="all">All Time</TabsTrigger>
              </TabsList>
            </Tabs>
          </CardHeader>

          <CardContent className="space-y-1">
            {loading ? (
              <p className="text-center text-muted-foreground py-8">Loading…</p>
            ) : entries.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">No ranked players yet. Play some ranked games!</p>
            ) : (
              entries.map((entry, i) => {
                const tier = getEloTier(entry.elo);
                const isMe = entry.id === user?.id;
                return (
                  <div
                    key={entry.id}
                    onClick={() => navigate(`/player/${entry.id}`)}
                    className={`flex items-center gap-3 p-3 rounded-lg transition-colors cursor-pointer ${isMe ? 'bg-primary/10 border border-primary/30' : 'hover:bg-secondary/50'}`}
                  >
                    <span className="w-10 text-center font-bold text-lg">
                      {getRankEmoji(i)}
                    </span>
                    <Avatar className="w-9 h-9 border border-border">
                      <AvatarImage src={entry.avatar_url ?? undefined} />
                      <AvatarFallback className="text-xs bg-primary text-primary-foreground">
                        {entry.username?.charAt(0)?.toUpperCase() ?? '?'}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-sm truncate text-card-foreground">
                        {entry.username}
                        {isMe && <span className="text-xs text-muted-foreground ml-1">(you)</span>}
                      </p>
                      <p className={`text-xs ${tier.color} font-medium`}>{tier.name}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-black text-lg text-card-foreground">{entry.elo}</p>
                      <p className="text-xs text-muted-foreground">
                        {entry.games_won}W / {entry.losses}L
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <div className="flex gap-2 justify-center">
          <Button variant="ghost" onClick={() => navigate('/lobby')} className="text-white">
            ⚔️ Play
          </Button>
          <Button variant="ghost" onClick={() => navigate('/')} className="text-white">
            ← Home
          </Button>
        </div>
      </div>
    </main>
  );
};

export default Leaderboard;
