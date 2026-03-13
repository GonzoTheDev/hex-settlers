import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { lovable } from '@/integrations/lovable/index';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { useEffect } from 'react';

const Auth = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { user } = useAuth();

  useEffect(() => {
    if (user) navigate('/');
  }, [user, navigate]);

  const handleSignUp = async () => {
    if (!email || !password || !username.trim()) {
      toast.error('Please fill in all fields');
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { username: username.trim() },
        emailRedirectTo: window.location.origin,
      },
    });
    setLoading(false);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success('Account created! You are now signed in.');
      navigate('/');
    }
  };

  const handleSignIn = async () => {
    if (!email || !password) {
      toast.error('Please fill in all fields');
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) {
      toast.error(error.message);
    } else {
      navigate('/');
    }
  };

  const handleGoogleSignIn = async () => {
    const { error } = await lovable.auth.signInWithOAuth('google', {
      redirect_uri: window.location.origin,
    });
    if (error) {
      toast.error('Google sign-in failed');
    }
  };

  return (
    <main
      className="min-h-screen flex items-center justify-center p-4 relative"
      style={{ backgroundImage: 'url(/images/hero-bg.png)', backgroundSize: 'cover', backgroundPosition: 'center' }}
    >
      <div className="absolute inset-0 bg-black/50" />
      <div className="max-w-md w-full space-y-6 relative z-10">
        <header className="text-center">
          <h1 className="text-4xl font-black text-white drop-shadow-lg mb-2">⬡ Hex Settlers</h1>
          <p className="text-white/70">Create an account or sign in</p>
        </header>

        <div className="bg-card/95 backdrop-blur-sm rounded-xl border shadow-lg overflow-hidden">
          <Tabs defaultValue="signin">
            <TabsList className="w-full grid grid-cols-2 rounded-none">
              <TabsTrigger value="signin">Sign In</TabsTrigger>
              <TabsTrigger value="signup">Sign Up</TabsTrigger>
            </TabsList>

            <TabsContent value="signin" className="p-6 space-y-4">
              <Input
                type="email"
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Input
                type="password"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button onClick={handleSignIn} className="w-full" size="lg" disabled={loading}>
                {loading ? 'Signing in…' : 'Sign In'}
              </Button>
              <Button
                variant="link"
                className="w-full text-muted-foreground"
                onClick={async () => {
                  if (!email) {
                    toast.error('Please enter your email address first');
                    return;
                  }
                  const { error } = await supabase.auth.resetPasswordForEmail(email, {
                    redirectTo: `${window.location.origin}/reset-password`,
                  });
                  if (error) {
                    toast.error(error.message);
                  } else {
                    toast.success('Password reset email sent! Check your inbox.');
                  }
                }}
              >
                Forgot password?
              </Button>
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-border" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-card px-2 text-muted-foreground">or</span>
                </div>
              </div>
              <Button variant="outline" onClick={handleGoogleSignIn} className="w-full" size="lg">
                🔵 Sign in with Google
              </Button>
            </TabsContent>

            <TabsContent value="signup" className="p-6 space-y-4">
              <Input
                placeholder="Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
              <Input
                type="email"
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Input
                type="password"
                placeholder="Password (min 6 characters)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button onClick={handleSignUp} className="w-full" size="lg" disabled={loading}>
                {loading ? 'Creating account…' : 'Create Account'}
              </Button>
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-border" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-card px-2 text-muted-foreground">or</span>
                </div>
              </div>
              <Button variant="outline" onClick={handleGoogleSignIn} className="w-full" size="lg">
                🔵 Sign up with Google
              </Button>
            </TabsContent>
          </Tabs>
        </div>

        <div className="text-center">
          <Button variant="ghost" onClick={() => navigate('/')} className="text-white/70 hover:text-white">
            ← Back to Home
          </Button>
        </div>
      </div>
    </main>
  );
};

export default Auth;
