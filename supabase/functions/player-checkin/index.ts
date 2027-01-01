import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { isRestrictionActive } from '../_shared/accountRules.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  )

  try {
    const body = await req.json()
    const { action, room_code, player_name, host_name, player_count, map_size, client_id, game_session_id, status, winner_name, is_public, is_ranked, lobby_name } = body

    // Get client IP from headers
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() 
      || req.headers.get('cf-connecting-ip')
      || req.headers.get('x-real-ip')
      || 'unknown'

    if (action === 'check_ban') {
      const { data } = await supabase.from('blocked_ips').select('id').eq('ip_address', ip).maybeSingle()
      if (data) return json({ banned: true, ip })

      // A signed-in player's account may be banned or suspended. getClaims verifies
      // the token's signature; the publishable key alone carries no user.
      const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
      if (token && token.split('.').length === 3) {
        const { data: claims } = await supabase.auth.getClaims(token)
        const userId = claims?.claims?.sub
        if (userId) {
          const { data: restriction } = await supabase.from('banned_users').select('expires_at').eq('user_id', userId).maybeSingle()
          if (restriction && isRestrictionActive(restriction.expires_at, new Date())) {
            return json({ banned: true, suspended_until: restriction.expires_at, ip })
          }
        }
      }
      return json({ banned: false, ip })
    }

    if (action === 'create_game') {
      // Create game session
      const { data, error } = await supabase.from('game_sessions').insert({
        room_code, host_name, player_count: 1, map_size, status: 'lobby', is_public: is_public ?? false, is_ranked: is_ranked ?? false, lobby_name: lobby_name ?? null, ai_player_count: body.ai_player_count ?? 0
      }).select().single()
      if (error) return json({ error: error.message }, 500)

      // Track visitor
      await trackVisitor(supabase, ip)

      // Add host as player session
      const geo = await getGeoInfo(ip)
      const { data: visitor } = await supabase.from('known_visitors').select('visit_count').eq('ip_address', ip).maybeSingle()

      await supabase.from('player_sessions').insert({
        game_session_id: data.id,
        player_name: host_name,
        ip_address: ip,
        city: geo.city,
        region: geo.region,
        country: geo.country,
        is_returning: (visitor?.visit_count ?? 0) > 1,
        client_id,
      })

      return json({ game_session_id: data.id, ip })
    }

    if (action === 'join_game') {
      // Track visitor
      await trackVisitor(supabase, ip)
      const geo = await getGeoInfo(ip)
      const { data: visitor } = await supabase.from('known_visitors').select('visit_count').eq('ip_address', ip).maybeSingle()

      // Look up game session by room_code if no game_session_id provided
      let gsId = game_session_id
      if (!gsId && body.room_code) {
        const { data: gs } = await supabase.from('game_sessions').select('id').eq('room_code', body.room_code).order('created_at', { ascending: false }).limit(1).maybeSingle()
        gsId = gs?.id
      }

      if (gsId) {
        await supabase.from('player_sessions').insert({
          game_session_id: gsId,
          player_name,
          ip_address: ip,
          city: geo.city,
          region: geo.region,
          country: geo.country,
          is_returning: (visitor?.visit_count ?? 0) > 1,
          client_id,
        })

        // Update player count
        const { data: players } = await supabase.from('player_sessions').select('id').eq('game_session_id', gsId)
        await supabase.from('game_sessions').update({ player_count: players?.length ?? 0 }).eq('id', gsId)
      }

      return json({ ip })
    }

    if (action === 'update_game') {
      if (game_session_id) {
        const updates: Record<string, unknown> = {}
        if (status) updates.status = status
        if (status === 'playing') updates.started_at = new Date().toISOString()
        if (status === 'finished') {
          updates.ended_at = new Date().toISOString()
          if (winner_name) updates.winner_name = winner_name
        }
        if (player_count !== undefined) updates.player_count = player_count
        if (map_size) updates.map_size = map_size
        if (body.ai_player_count !== undefined) updates.ai_player_count = body.ai_player_count
        await supabase.from('game_sessions').update(updates).eq('id', game_session_id)
      }
      return json({ success: true })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})

async function trackVisitor(supabase: any, ip: string) {
  const { data } = await supabase.from('known_visitors').select('id, visit_count').eq('ip_address', ip).maybeSingle()
  if (data) {
    await supabase.from('known_visitors').update({ last_seen_at: new Date().toISOString(), visit_count: data.visit_count + 1 }).eq('id', data.id)
  } else {
    await supabase.from('known_visitors').insert({ ip_address: ip })
  }
}

async function getGeoInfo(ip: string): Promise<{ city: string; region: string; country: string }> {
  try {
    if (ip === 'unknown' || ip === '127.0.0.1') return { city: 'Unknown', region: 'Unknown', country: 'Unknown' }
    // ipwho.is — free, no API key, HTTPS, generally accurate for European ISPs
    const res = await fetch(`https://ipwho.is/${ip}?fields=success,city,region,country`)
    if (res.ok) {
      const data = await res.json()
      if (data?.success !== false) {
        return { city: data.city || 'Unknown', region: data.region || 'Unknown', country: data.country || 'Unknown' }
      }
    }
  } catch (e) {
    console.warn('getGeoInfo failed:', e)
  }
  return { city: 'Unknown', region: 'Unknown', country: 'Unknown' }
}
