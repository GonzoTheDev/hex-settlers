import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { canModerate, isRestrictionActive, SUSPENSION_DAYS, suspensionEnd } from '../_shared/accountRules.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-admin-password, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

// Returns the signed-in caller's user id if they hold the admin role, otherwise null.
// The role check runs as the caller, never with the service key.
async function getAdminId(req: Request): Promise<string | null> {
  const authorization = req.headers.get('authorization') ?? ''
  const token = authorization.replace(/^Bearer\s+/i, '')
  if (!token) return null
  const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
  })
  const { data, error } = await caller.auth.getUser(token)
  if (error || !data.user) return null
  const { data: isAdmin } = await caller.rpc('has_role', { _user_id: data.user.id, _role: 'admin' })
  return isAdmin === true ? data.user.id : null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })

  const url = new URL(req.url)
  const action = url.searchParams.get('action')

  // Public action: clients save the final compressed game state when a game ends.
  // No admin password required since hosts (not admins) make this call.
  if (action === 'save_final_state' && req.method === 'POST') {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )
    try {
      const { game_session_id, final_state } = await req.json()
      if (!game_session_id || !final_state) return json({ error: 'game_session_id and final_state required' }, 400)
      const { error } = await supabase.from('game_sessions').update({ final_state }).eq('id', game_session_id)
      if (error) return json({ error: error.message }, 500)
      return json({ success: true })
    } catch (e) {
      return json({ error: (e as Error).message }, 500)
    }
  }

  const adminId = await getAdminId(req)
  const adminPassword = Deno.env.get('ADMIN_PASSWORD')
  const password = req.headers.get('x-admin-password')
  if (!adminId && (!password || password !== adminPassword)) {
    return json({ error: 'Unauthorized' }, 401)
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  )

  // Error response if this account must not be banned, suspended or deleted.
  const refuseModeration = async (userId: string) => {
    const { data, error } = await supabase.from('user_roles').select('role').eq('user_id', userId).eq('role', 'admin')
    if (error) return json({ error: error.message }, 500)
    if (!canModerate({ id: userId, isAdmin: (data?.length ?? 0) > 0 }, adminId)) {
      return json({ error: "Admin accounts can't be banned, suspended or deleted" }, 403)
    }
    return null
  }

  try {
    if (action === 'get_final_state') {
      const gameId = url.searchParams.get('game_id')
      if (!gameId) return json({ error: 'game_id required' }, 400)
      const { data, error } = await supabase.from('game_sessions').select('final_state').eq('id', gameId).maybeSingle()
      if (error) return json({ error: error.message }, 500)
      return json({ final_state: data?.final_state ?? null })
    }

    if (action === 'dashboard') {
      // Auto-mark abandoned sessions as finished:
      //  - lobbies older than 6 hours that never started
      //  - playing games older than 12 hours since they started
      //  - any session created more than 24 hours ago that's still lobby/playing
      const now = Date.now()
      const sixHoursAgo = new Date(now - 6 * 60 * 60 * 1000).toISOString()
      const twelveHoursAgo = new Date(now - 12 * 60 * 60 * 1000).toISOString()
      const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000).toISOString()
      await Promise.all([
        supabase.from('game_sessions')
          .update({ status: 'finished', ended_at: new Date().toISOString() })
          .eq('status', 'lobby')
          .lt('created_at', sixHoursAgo),
        supabase.from('game_sessions')
          .update({ status: 'finished', ended_at: new Date().toISOString() })
          .eq('status', 'playing')
          .lt('started_at', twelveHoursAgo),
        supabase.from('game_sessions')
          .update({ status: 'finished', ended_at: new Date().toISOString() })
          .in('status', ['lobby', 'playing'])
          .lt('created_at', oneDayAgo),
      ])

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

      const { data: bannedRows, error: bannedError } = await supabase.from('banned_users').select('user_id, expires_at')
      if (bannedError) return json({ error: bannedError.message }, 500)
      const now = new Date()
      const restrictions = new Map<string, string | null>(
        (bannedRows ?? []).filter(b => isRestrictionActive(b.expires_at, now)).map(b => [b.user_id, b.expires_at])
      )

      const { data: adminRows, error: adminError } = await supabase.from('user_roles').select('user_id').eq('role', 'admin')
      if (adminError) return json({ error: adminError.message }, 500)
      const adminSet = new Set((adminRows ?? []).map(r => r.user_id))

      // Get last IP for each user from player_sessions (by client_id matching user id, or by player_name matching username)
      const { data: allSessions } = await supabase.from('player_sessions').select('player_name, ip_address, city, region, country, joined_at, client_id').order('joined_at', { ascending: false })

      // Build a map: user_id -> last session info (match by client_id first, then by username)
      const userLastIpMap = new Map<string, { ip_address: string; city: string; region: string; country: string }>()
      
      const users = (authData?.users ?? []).map(u => {
        const profile = profileMap.get(u.id)
        const isGoogle = u.app_metadata?.providers?.includes('google') || u.app_metadata?.provider === 'google'
        const lastSignIn = u.last_sign_in_at
        const username = profile?.username ?? u.user_metadata?.username ?? u.user_metadata?.full_name ?? '—'
        
        // Find last session by client_id or player_name
        let lastSession: { ip_address: string; city: string; region: string; country: string } | null = null
        if (allSessions) {
          const byClientId = allSessions.find(s => s.client_id === u.id)
          const byName = allSessions.find(s => s.player_name === username)
          const match = byClientId || byName
          if (match) {
            lastSession = { ip_address: match.ip_address ?? '', city: match.city ?? '', region: match.region ?? '', country: match.country ?? '' }
          }
        }

        return {
          id: u.id,
          email: u.email ?? '',
          username,
          avatar_url: profile?.avatar_url ?? null,
          elo: profile?.elo ?? 1000,
          games_played: profile?.games_played ?? 0,
          games_won: profile?.games_won ?? 0,
          is_google: !!isGoogle,
          last_sign_in: lastSignIn ?? null,
          created_at: u.created_at,
          is_admin: adminSet.has(u.id),
          is_banned: restrictions.get(u.id) === null,
          suspended_until: restrictions.get(u.id) ?? null,
          last_ip: lastSession?.ip_address ?? null,
          last_city: lastSession?.city ?? null,
          last_region: lastSession?.region ?? null,
          last_country: lastSession?.country ?? null,
        }
      })

      return json({ users })
    }

    // Active players: players in games that are currently 'lobby' or 'playing'
    if (action === 'active_players') {
      const { data: activeGames } = await supabase.from('game_sessions')
        .select('id, room_code, status, player_sessions(*)')
        .in('status', ['lobby', 'playing'])
      
      const activePlayers: Array<{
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
      }> = []

      for (const game of activeGames ?? []) {
        for (const ps of game.player_sessions ?? []) {
          activePlayers.push({
            player_name: ps.player_name,
            ip_address: ps.ip_address ?? 'unknown',
            city: ps.city ?? '',
            region: ps.region ?? '',
            country: ps.country ?? '',
            room_code: game.room_code,
            game_status: game.status,
            joined_at: ps.joined_at ?? '',
            client_id: ps.client_id ?? null,
            is_returning: ps.is_returning ?? false,
          })
        }
      }

      return json({ players: activePlayers })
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
      const { user_id, reason, ip_address } = await req.json()
      if (!user_id) return json({ error: 'user_id required' }, 400)
      const refused = await refuseModeration(user_id)
      if (refused) return refused

      const { error: authError } = await supabase.auth.admin.updateUserById(user_id, { ban_duration: '876000h' })
      if (authError) return json({ error: authError.message }, 500)
      const { error } = await supabase.from('banned_users').upsert(
        { user_id, reason: reason || null, expires_at: null, banned_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      )
      if (error) return json({ error: error.message }, 500)

      // Also IP ban if ip_address provided
      if (ip_address) {
        await supabase.from('blocked_ips').upsert(
          { ip_address, reason: `Auto-banned with user ${user_id}` },
          { onConflict: 'ip_address' }
        )
      }

      return json({ success: true })
    }

    if (action === 'suspend_user' && req.method === 'POST') {
      const { user_id, days } = await req.json()
      if (!user_id) return json({ error: 'user_id required' }, 400)
      if (!SUSPENSION_DAYS.includes(days)) return json({ error: `days must be one of ${SUSPENSION_DAYS.join(', ')}` }, 400)
      const refused = await refuseModeration(user_id)
      if (refused) return refused

      const { error: authError } = await supabase.auth.admin.updateUserById(user_id, { ban_duration: `${days * 24}h` })
      if (authError) return json({ error: authError.message }, 500)
      const now = new Date()
      const { error } = await supabase.from('banned_users').upsert(
        { user_id, reason: 'Suspended by admin', expires_at: suspensionEnd(days, now), banned_at: now.toISOString() },
        { onConflict: 'user_id' }
      )
      if (error) return json({ error: error.message }, 500)
      return json({ success: true })
    }

    // Lifts a ban or a suspension, including the IP block that a ban added.
    if (action === 'unban_user' && req.method === 'POST') {
      const { user_id } = await req.json()
      if (!user_id) return json({ error: 'user_id required' }, 400)
      const { error: authError } = await supabase.auth.admin.updateUserById(user_id, { ban_duration: 'none' })
      if (authError) return json({ error: authError.message }, 500)
      const { error } = await supabase.from('banned_users').delete().eq('user_id', user_id)
      if (error) return json({ error: error.message }, 500)
      const { error: ipError } = await supabase.from('blocked_ips').delete().eq('reason', `Auto-banned with user ${user_id}`)
      if (ipError) return json({ error: ipError.message }, 500)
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

    if (action === 'delete_player' && req.method === 'POST') {
      const { user_id } = await req.json()
      if (!user_id) return json({ error: 'user_id required' }, 400)
      const refused = await refuseModeration(user_id)
      if (refused) return refused

      await Promise.all([
        supabase.from('game_history').delete().eq('user_id', user_id),
        supabase.from('friend_requests').delete().or(`from_user_id.eq.${user_id},to_user_id.eq.${user_id}`),
        supabase.from('friendships').delete().or(`user1_id.eq.${user_id},user2_id.eq.${user_id}`),
        supabase.from('banned_users').delete().eq('user_id', user_id),
      ])

      await supabase.from('profiles').delete().eq('id', user_id)

      const { error } = await supabase.auth.admin.deleteUser(user_id)
      if (error) return json({ error: error.message }, 500)

      return json({ success: true })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
