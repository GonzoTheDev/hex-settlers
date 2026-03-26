import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';

interface Friend {
  id: string;
  username: string;
  avatar_url: string | null;
  elo: number;
  friendshipId: string;
}

interface FriendRequest {
  id: string;
  from_user_id: string;
  to_user_id: string;
  status: string;
  created_at: string;
  profile: { username: string; avatar_url: string | null; elo: number } | null;
}

const Friends = () => {
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequest[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ id: string; username: string; avatar_url: string | null; elo: number }[]>([]);
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (user) {
      fetchFriends();
      fetchRequests();
    }
  }, [user]);

  const fetchFriends = async () => {
    if (!user) return;
    setLoading(true);

    const { data: friendships } = await supabase
      .from('friendships')
      .select('id, user1_id, user2_id')
      .or(`user1_id.eq.${user.id},user2_id.eq.${user.id}`);

    if (friendships && friendships.length > 0) {
      const friendIds = friendships.map(f =>
        f.user1_id === user.id ? f.user2_id : f.user1_id
      );

      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, username, avatar_url, elo')
        .in('id', friendIds);

      const friendList: Friend[] = (profiles ?? []).map(p => ({
        ...p,
        friendshipId: friendships.find(f =>
          f.user1_id === p.id || f.user2_id === p.id
        )!.id,
      }));
      setFriends(friendList);
    } else {
      setFriends([]);
    }
    setLoading(false);
  };

  const fetchRequests = async () => {
    if (!user) return;

    // Incoming
    const { data: incoming } = await supabase
      .from('friend_requests')
      .select('*')
      .eq('to_user_id', user.id)
      .eq('status', 'pending');

    if (incoming && incoming.length > 0) {
      const fromIds = incoming.map(r => r.from_user_id);
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, username, avatar_url, elo')
        .in('id', fromIds);
      setIncomingRequests(incoming.map(r => ({
        ...r,
        profile: profiles?.find(p => p.id === r.from_user_id) ?? null,
      })));
    } else {
      setIncomingRequests([]);
    }

    // Outgoing
    const { data: outgoing } = await supabase
      .from('friend_requests')
      .select('*')
      .eq('from_user_id', user.id)
      .eq('status', 'pending');

    if (outgoing && outgoing.length > 0) {
      const toIds = outgoing.map(r => r.to_user_id);
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, username, avatar_url, elo')
        .in('id', toIds);
      setOutgoingRequests(outgoing.map(r => ({
        ...r,
        profile: profiles?.find(p => p.id === r.to_user_id) ?? null,
      })));
    } else {
      setOutgoingRequests([]);
    }
  };

  const searchUsers = async () => {
    if (!searchQuery.trim() || !user) return;
    const { data } = await supabase
      .from('profiles')
      .select('id, username, avatar_url, elo')
      .ilike('username', `%${searchQuery.trim()}%`)
      .neq('id', user.id)
      .limit(10);
    setSearchResults(data ?? []);
  };

  const addByFriendCode = async () => {
    if (!friendCodeInput.trim() || !user) return;
    const { data } = await supabase
      .from('profiles')
      .select('id, username')
      .eq('friend_code', friendCodeInput.trim().toUpperCase())
      .single();

    if (!data) {
      toast.error('No player found with that friend code');
      return;
    }
    if (data.id === user.id) {
      toast.error("That's your own friend code!");
      return;
    }
    await sendRequest(data.id);
    setFriendCodeInput('');
  };

  const sendRequest = async (targetId: string) => {
    if (!user) return;
    // Check if already friends
    const { data: existing } = await supabase
      .from('friendships')
      .select('id')
      .or(`and(user1_id.eq.${user.id},user2_id.eq.${targetId}),and(user1_id.eq.${targetId},user2_id.eq.${user.id})`)
      .limit(1);

    if (existing && existing.length > 0) {
      toast.info('Already friends!');
      return;
    }

    const { error } = await supabase
      .from('friend_requests')
      .insert({ from_user_id: user.id, to_user_id: targetId });

    if (error) {
      if (error.code === '23505') toast.info('Request already sent!');
      else toast.error(error.message);
    } else {
      toast.success('Friend request sent!');
      fetchRequests();
    }
  };

  const acceptRequest = async (requestId: string, fromUserId: string) => {
    if (!user) return;
    // Create friendship
    const { error: friendError } = await supabase
      .from('friendships')
      .insert({ user1_id: fromUserId, user2_id: user.id });

    if (friendError) {
      toast.error(friendError.message);
      return;
    }

    // Update request status
    await supabase
      .from('friend_requests')
      .update({ status: 'accepted' })
      .eq('id', requestId);

    toast.success('Friend added!');
    fetchFriends();
    fetchRequests();
  };

  const rejectRequest = async (requestId: string) => {
    await supabase.from('friend_requests').delete().eq('id', requestId);
    toast.success('Request declined');
    fetchRequests();
  };

  const removeFriend = async (friendshipId: string) => {
    await supabase.from('friendships').delete().eq('id', friendshipId);
    toast.success('Friend removed');
    fetchFriends();
  };

  const cancelRequest = async (requestId: string) => {
    await supabase.from('friend_requests').delete().eq('id', requestId);
    toast.success('Request cancelled');
    fetchRequests();
  };

  if (!user) {
    return (
      <main
        className="min-h-screen flex items-center justify-center p-4 relative"
        style={{ backgroundImage: 'url(/images/hero-bg.png)', backgroundSize: 'cover', backgroundPosition: 'center' }}
      >
        <div className="absolute inset-0 bg-black/50" />
        <div className="relative z-10 text-center space-y-4">
          <p className="text-white text-lg">Sign in to manage friends</p>
          <Button onClick={() => navigate('/auth')}>Sign In</Button>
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
      <div className="max-w-lg w-full space-y-6 relative z-10">
        <header className="text-center">
          <h1 className="text-4xl font-black text-white drop-shadow-lg mb-2">👥 Friends</h1>
          {profile?.friend_code && (
            <p className="text-white/70 text-sm">
              Your friend code: <span className="font-mono font-bold text-accent tracking-wider">{(profile as any).friend_code}</span>
              <button
                className="ml-2 text-white/50 hover:text-white cursor-pointer"
                onClick={() => {
                  navigator.clipboard.writeText((profile as any).friend_code);
                  toast.success('Friend code copied!');
                }}
              >📋</button>
            </p>
          )}
        </header>

        <Tabs defaultValue="friends">
          <TabsList className="w-full grid grid-cols-3 bg-card/90 backdrop-blur-sm">
            <TabsTrigger value="friends">Friends ({friends.length})</TabsTrigger>
            <TabsTrigger value="requests">
              Requests {incomingRequests.length > 0 && `(${incomingRequests.length})`}
            </TabsTrigger>
            <TabsTrigger value="add">Add</TabsTrigger>
          </TabsList>

          <TabsContent value="friends">
            <Card className="bg-card/95 backdrop-blur-sm">
              <CardContent className="pt-4 space-y-2">
                {loading ? (
                  <p className="text-center text-muted-foreground py-4">Loading…</p>
                ) : friends.length === 0 ? (
                  <p className="text-center text-muted-foreground py-4">No friends yet. Add some!</p>
                ) : (
                  friends.map(friend => (
                    <div key={friend.id} className="flex items-center gap-3 p-2.5 rounded-lg hover:bg-secondary/50 cursor-pointer" onClick={() => navigate(`/player/${friend.id}`)}>
                      <Avatar className="w-9 h-9 border border-border">
                        <AvatarImage src={friend.avatar_url ?? undefined} />
                        <AvatarFallback className="text-xs bg-primary text-primary-foreground">
                          {friend.username?.charAt(0)?.toUpperCase() ?? '?'}
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-sm truncate text-card-foreground">{friend.username}</p>
                        <p className="text-xs text-muted-foreground">{friend.elo} Elo</p>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => removeFriend(friend.friendshipId)}
                        className="text-destructive text-xs">Remove</Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="requests">
            <Card className="bg-card/95 backdrop-blur-sm">
              <CardContent className="pt-4 space-y-4">
                {incomingRequests.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground uppercase">Incoming</p>
                    {incomingRequests.map(req => (
                      <div key={req.id} className="flex items-center gap-3 p-2.5 rounded-lg bg-secondary/30">
                        <Avatar className="w-8 h-8 border border-border">
                          <AvatarImage src={req.profile?.avatar_url ?? undefined} />
                          <AvatarFallback className="text-xs bg-primary text-primary-foreground">
                            {req.profile?.username?.charAt(0)?.toUpperCase() ?? '?'}
                          </AvatarFallback>
                        </Avatar>
                        <span className="flex-1 text-sm font-medium text-card-foreground truncate">{req.profile?.username}</span>
                        <Button size="sm" onClick={() => acceptRequest(req.id, req.from_user_id)}>Accept</Button>
                        <Button variant="ghost" size="sm" onClick={() => rejectRequest(req.id)}>✕</Button>
                      </div>
                    ))}
                  </div>
                )}
                {outgoingRequests.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground uppercase">Outgoing</p>
                    {outgoingRequests.map(req => (
                      <div key={req.id} className="flex items-center gap-3 p-2.5 rounded-lg bg-secondary/30">
                        <Avatar className="w-8 h-8 border border-border">
                          <AvatarImage src={req.profile?.avatar_url ?? undefined} />
                          <AvatarFallback className="text-xs bg-primary text-primary-foreground">
                            {req.profile?.username?.charAt(0)?.toUpperCase() ?? '?'}
                          </AvatarFallback>
                        </Avatar>
                        <span className="flex-1 text-sm font-medium text-card-foreground truncate">{req.profile?.username}</span>
                        <span className="text-xs text-muted-foreground">Pending</span>
                        <Button variant="ghost" size="sm" onClick={() => cancelRequest(req.id)}>Cancel</Button>
                      </div>
                    ))}
                  </div>
                )}
                {incomingRequests.length === 0 && outgoingRequests.length === 0 && (
                  <p className="text-center text-muted-foreground py-4">No pending requests</p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="add">
            <Card className="bg-card/95 backdrop-blur-sm">
              <CardContent className="pt-4 space-y-4">
                {/* Friend Code */}
                <div className="space-y-2">
                  <label className="text-sm font-medium text-card-foreground">Add by Friend Code</label>
                  <div className="flex gap-2">
                    <Input
                      value={friendCodeInput}
                      onChange={e => setFriendCodeInput(e.target.value.toUpperCase())}
                      placeholder="FRIEND CODE"
                      className="font-mono tracking-wider"
                      maxLength={8}
                    />
                    <Button onClick={addByFriendCode} disabled={!friendCodeInput.trim()}>Add</Button>
                  </div>
                </div>

                <div className="relative">
                  <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border" /></div>
                  <div className="relative flex justify-center text-xs"><span className="bg-card px-2 text-muted-foreground">or</span></div>
                </div>

                {/* Username search */}
                <div className="space-y-2">
                  <label className="text-sm font-medium text-card-foreground">Search by Username</label>
                  <div className="flex gap-2">
                    <Input
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder="Search username…"
                      onKeyDown={e => e.key === 'Enter' && searchUsers()}
                    />
                    <Button onClick={searchUsers} disabled={!searchQuery.trim()}>Search</Button>
                  </div>
                </div>

                {searchResults.length > 0 && (
                  <div className="space-y-1">
                    {searchResults.map(p => (
                      <div key={p.id} className="flex items-center gap-3 p-2.5 rounded-lg hover:bg-secondary/50">
                        <Avatar className="w-8 h-8 border border-border">
                          <AvatarImage src={p.avatar_url ?? undefined} />
                          <AvatarFallback className="text-xs bg-primary text-primary-foreground">
                            {p.username?.charAt(0)?.toUpperCase() ?? '?'}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate text-card-foreground">{p.username}</p>
                          <p className="text-xs text-muted-foreground">{p.elo} Elo</p>
                        </div>
                        <Button size="sm" onClick={() => sendRequest(p.id)}>Add</Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        <div className="flex gap-2 justify-center">
          <Button variant="ghost" onClick={() => navigate('/lobby')} className="text-white">⚔️ Play</Button>
          <Button variant="ghost" onClick={() => navigate('/profile')} className="text-white">Profile</Button>
          <Button variant="ghost" onClick={() => navigate('/')} className="text-white">← Home</Button>
        </div>
      </div>
    </main>
  );
};

export default Friends;
