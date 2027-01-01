import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

/**
 * Whether the signed-in user holds the admin role. Only decides what to show:
 * the admin edge function checks the role again on every request.
 */
export function useIsAdmin() {
  const { user, loading } = useAuth();
  const userId = user?.id ?? null;
  const [result, setResult] = useState<{ userId: string; isAdmin: boolean } | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    supabase.from('user_roles').select('role').eq('user_id', userId).eq('role', 'admin').maybeSingle()
      .then(({ data }) => { if (!cancelled) setResult({ userId, isAdmin: !!data }); });
    return () => { cancelled = true; };
  }, [userId]);

  const checked = !!userId && result?.userId === userId;
  return {
    isAdmin: checked && result.isAdmin,
    checking: loading || (!!userId && !checked),
  };
}
