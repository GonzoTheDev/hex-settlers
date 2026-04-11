import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-admin-password, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })

  const adminPassword = Deno.env.get('ADMIN_PASSWORD')
  const password = req.headers.get('x-admin-password')
  if (!password || password !== adminPassword) {
    return json({ error: 'Unauthorized' }, 401)
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  )

  const url = new URL(req.url)
  const action = url.searchParams.get('action')

  try {
    if (action === 'dashboard') {
      const [games, blocked] = await Promise.all([
        supabase.from('game_sessions').select('*, player_sessions(*)').order('created_at', { ascending: false }).limit(100),
        supabase.from('blocked_ips').select('*').order('blocked_at', { ascending: false }),
      ])
      return json({
        games: games.data ?? [],
        blocked: blocked.data ?? [],
      })
    }

    if (action === 'list_users') {
      const { data: authData, error: authError } = await supabase.auth.admin.listUsers({ perPage: 1000 })
      if (authError) return json({ error: authError.message }, 500)

      const { data: profiles } = await supabase.from('profiles').select('*')
      const profileMap = new Map((profiles ?? []).map(p => [p.id, p]))

      const { data: bannedRows } = await supabase.from('banned_users').select('user_id')
      const bannedSet = new Set((bannedRows ?? []).map(b => b.user_id))

      const users = (authData?.users ?? []).map(u => {
        const profile = profileMap.get(u.id)
        const isGoogle = u.app_metadata?.providers?.includes('google') || u.app_metadata?.provider === 'google'
        const lastSignIn = u.last_sign_in_at
        return {
          id: u.id,
          email: u.email ?? '',
          username: profile?.username ?? u.user_metadata?.username ?? u.user_metadata?.full_name ?? '—',
          avatar_url: profile?.avatar_url ?? null,
          elo: profile?.elo ?? 1000,
          games_played: profile?.games_played ?? 0,
          games_won: profile?.games_won ?? 0,
          is_google: !!isGoogle,
          last_sign_in: lastSignIn ?? null,
          created_at: u.created_at,
          is_banned: bannedSet.has(u.id),
        }
      })

      return json({ users })
    }

    if (action === 'send_password_reset' && req.method === 'POST') {
      const { email } = await req.json()
      if (!email) return json({ error: 'Email required' }, 400)
      const { error } = await supabase.auth.admin.generateLink({
        type: 'recovery',
        email,
      })
      if (error) return json({ error: error.message }, 500)
      return json({ success: true })
    }

    if (action === 'ban_user' && req.method === 'POST') {
      const { user_id, reason } = await req.json()
      if (!user_id) return json({ error: 'user_id required' }, 400)
      const { error } = await supabase.from('banned_users').upsert(
        { user_id, reason: reason || null },
        { onConflict: 'user_id' }
      )
      if (error) return json({ error: error.message }, 500)
      await supabase.auth.admin.updateUserById(user_id, { ban_duration: '876000h' })
      return json({ success: true })
    }

    if (action === 'unban_user' && req.method === 'POST') {
      const { user_id } = await req.json()
      if (!user_id) return json({ error: 'user_id required' }, 400)
      await supabase.from('banned_users').delete().eq('user_id', user_id)
      await supabase.auth.admin.updateUserById(user_id, { ban_duration: 'none' })
      return json({ success: true })
    }

    if (action === 'block_ip' && req.method === 'POST') {
      const { ip_address, reason } = await req.json()
      if (!ip_address) return json({ error: 'IP required' }, 400)
      const { error } = await supabase.from('blocked_ips').upsert({ ip_address, reason }, { onConflict: 'ip_address' })
      if (error) return json({ error: error.message }, 500)
      return json({ success: true })
    }

    if (action === 'unblock_ip' && req.method === 'POST') {
      const { ip_address } = await req.json()
      const { error } = await supabase.from('blocked_ips').delete().eq('ip_address', ip_address)
      if (error) return json({ error: error.message }, 500)
      return json({ success: true })
    }

    if (action === 'finish_game' && req.method === 'POST') {
      const { game_id } = await req.json()
      if (!game_id) return json({ error: 'game_id required' }, 400)
      const { error } = await supabase.from('game_sessions').update({ status: 'finished', ended_at: new Date().toISOString() }).eq('id', game_id)
      if (error) return json({ error: error.message }, 500)
      return json({ success: true })
    }

    if (action === 'spectate') {
      const roomCode = url.searchParams.get('room_code')
      if (!roomCode) return json({ error: 'room_code required' }, 400)
      return json({ room_code: roomCode })
    }

    // Reset a player's stats (elo, games_played, games_won, losses) and delete their game history
    if (action === 'reset_player' && req.method === 'POST') {
      const { user_id } = await req.json()
      if (!user_id) return json({ error: 'user_id required' }, 400)

      const [profileResult, historyResult] = await Promise.all([
        supabase.from('profiles').update({
          elo: 1000,
          games_played: 0,
          games_won: 0,
          losses: 0,
          updated_at: new Date().toISOString(),
        }).eq('id', user_id),
        supabase.from('game_history').delete().eq('user_id', user_id),
      ])

      if (profileResult.error) return json({ error: profileResult.error.message }, 500)
      if (historyResult.error) return json({ error: historyResult.error.message }, 500)
      return json({ success: true })
    }

    // Delete a player entirely (profile, game history, friendships, friend requests, auth user)
    if (action === 'delete_player' && req.method === 'POST') {
      const { user_id } = await req.json()
      if (!user_id) return json({ error: 'user_id required' }, 400)

      // Delete related data first
      await Promise.all([
        supabase.from('game_history').delete().eq('user_id', user_id),
        supabase.from('friend_requests').delete().or(`from_user_id.eq.${user_id},to_user_id.eq.${user_id}`),
        supabase.from('friendships').delete().or(`user1_id.eq.${user_id},user2_id.eq.${user_id}`),
        supabase.from('banned_users').delete().eq('user_id', user_id),
      ])

      // Delete profile
      await supabase.from('profiles').delete().eq('id', user_id)

      // Delete auth user
      const { error } = await supabase.auth.admin.deleteUser(user_id)
      if (error) return json({ error: error.message }, 500)

      return json({ success: true })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    return json({ error: e.message }, 500)
  }
})
