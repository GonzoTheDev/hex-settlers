import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';

const ResetPassword = () => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [isRecovery, setIsRecovery] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const hashParams = new URLSearchParams(window.location.hash.substring(1));
    if (hashParams.get('type') === 'recovery') {
      setIsRecovery(true);
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecovery(true);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleReset = async () => {
    if (!password || password.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }
    if (password !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) {
      toast.error(error.message);
    } else {
      toast.success('Password updated successfully!');
      navigate('/');
    }
  };

  if (!isRecovery) {
    return (
      <main
        className="min-h-screen flex items-center justify-center p-4 relative"
        style={{ backgroundImage: 'url(/images/hero-bg.png)', backgroundSize: 'cover', backgroundPosition: 'center' }}
      >
        <div className="absolute inset-0 bg-black/50" />
        <div className="max-w-md w-full space-y-6 relative z-10 text-center">
          <h1 className="text-3xl font-black text-white drop-shadow-lg">⬡ Hex Settlers</h1>
          <div className="bg-card/95 backdrop-blur-sm rounded-xl border shadow-lg p-6 space-y-4">
            <p className="text-muted-foreground">
              This page is used to reset your password. Please use the link from your email to access it.
            </p>
            <Button onClick={() => navigate('/auth')} variant="outline" className="w-full">
              Go to Sign In
            </Button>
          </div>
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
      <div className="max-w-md w-full space-y-6 relative z-10">
        <header className="text-center">
          <h1 className="text-3xl font-black text-white drop-shadow-lg mb-2">⬡ Hex Settlers</h1>
          <p className="text-white/70">Set your new password</p>
        </header>

        <div className="bg-card/95 backdrop-blur-sm rounded-xl border shadow-lg p-6 space-y-4">
          <Input
            type="password"
            placeholder="New password (min 6 characters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Input
            type="password"
            placeholder="Confirm new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
          <Button onClick={handleReset} className="w-full" size="lg" disabled={loading}>
            {loading ? 'Updating…' : 'Update Password'}
          </Button>
        </div>
      </div>
    </main>
  );
};

export default ResetPassword;
