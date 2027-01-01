import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';

const Index = () => {
  const navigate = useNavigate();
  const { user, profile, loading } = useAuth();
  const { isAdmin } = useIsAdmin();

  return (
    <main
      className="h-screen w-screen flex flex-col items-center justify-end relative overflow-hidden"
      style={{
        backgroundImage: 'url(/images/hero-bg.png)',
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
      }}
    >
      <div className="absolute inset-0 bg-black/40" />

      {/* Auth corner */}
      <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
        {isAdmin && (
          <button
            onClick={() => navigate('/admin')}
            className="bg-black/40 hover:bg-black/60 backdrop-blur-sm text-white text-sm font-medium rounded-full px-4 py-1.5 transition-colors cursor-pointer"
          >
            🛡️ Admin
          </button>
        )}
        {!loading && (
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

      <div className="relative z-10 flex flex-col items-center gap-8 px-4 text-center mb-20">
        <h1 className="text-6xl sm:text-8xl font-black text-white drop-shadow-[0_4px_12px_rgba(0,0,0,0.7)] tracking-tight leading-none">
          Hex Settlers
        </h1>
        <p className="text-lg sm:text-xl text-white/80 max-w-md drop-shadow-md">
          Build, trade, and conquer in this strategy board game of expansion
        </p>

        <button
          onClick={() => navigate('/lobby')}
          className="mt-4 px-12 py-5 text-xl sm:text-2xl font-black uppercase tracking-wider rounded-xl
            bg-gradient-to-b from-amber-400 to-amber-600 text-amber-950
            shadow-[0_6px_0_theme(colors.amber.700),0_8px_20px_rgba(0,0,0,0.4)]
            hover:from-amber-300 hover:to-amber-500
            active:shadow-[0_2px_0_theme(colors.amber.700)] active:translate-y-1
            transition-all duration-100 cursor-pointer"
        >
          ⚔️ Play Now
        </button>

        <div className="flex gap-4 mt-2">
          <button
            onClick={() => navigate('/leaderboard')}
            className="text-white/70 hover:text-white text-sm font-medium transition-colors cursor-pointer"
          >
            🏆 Leaderboard
          </button>
          {user && (
            <button
              onClick={() => navigate('/friends')}
              className="text-white/70 hover:text-white text-sm font-medium transition-colors cursor-pointer"
            >
              👥 Friends
            </button>
          )}
        </div>
      </div>

      <footer className="absolute bottom-4 text-white/40 text-xs z-10">
        A strategy board game of trade &amp; expansion
      </footer>
    </main>
  );
};

export default Index;
