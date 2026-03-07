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

    if (action === 'spectate') {
      const roomCode = url.searchParams.get('room_code')
      if (!roomCode) return json({ error: 'room_code required' }, 400)
      // Return the room code - client will connect as a silent spectator
      return json({ room_code: roomCode })
    }

    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    return json({ error: e.message }, 500)
  }
})
