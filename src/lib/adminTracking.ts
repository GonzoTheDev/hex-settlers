import { supabase } from '@/integrations/supabase/client';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

async function callCheckin(body: Record<string, unknown>) {
  try {
    // Signed-in players send their session so banned or suspended accounts are recognised.
    const { data: { session } } = await supabase.auth.getSession();
    const res = await fetch(`${SUPABASE_URL}/functions/v1/player-checkin`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_KEY,
        ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    return await res.json();
  } catch (e) {
    console.warn('player-checkin error:', e);
    return null;
  }
}

export async function checkBan(): Promise<{ banned: boolean; ip?: string; suspended_until?: string | null }> {
  const result = await callCheckin({ action: 'check_ban' });
  return result ?? { banned: false };
}

export function banMessage(check: { suspended_until?: string | null }): string {
  return check.suspended_until
    ? `Your account is suspended until ${new Date(check.suspended_until).toLocaleString()}.`
    : 'You have been banned from this game.';
}

export async function trackGameCreated(roomCode: string, hostName: string, mapSize: string, clientId?: string, opts?: { isPublic?: boolean; isRanked?: boolean; lobbyName?: string; aiPlayerCount?: number }): Promise<string | null> {
  const result = await callCheckin({ action: 'create_game', room_code: roomCode, host_name: hostName, map_size: mapSize, client_id: clientId, is_public: opts?.isPublic ?? false, is_ranked: opts?.isRanked ?? false, lobby_name: opts?.lobbyName, ai_player_count: opts?.aiPlayerCount ?? 0 });
  return result?.game_session_id ?? null;
}

export async function trackPlayerJoined(roomCode: string, playerName: string, clientId?: string) {
  await callCheckin({ action: 'join_game', room_code: roomCode, player_name: playerName, client_id: clientId });
}

export async function updateGameStatus(gameSessionId: string, status: string, opts?: { playerCount?: number; winnerName?: string; mapSize?: string; aiPlayerCount?: number }) {
  const body: Record<string, unknown> = { action: 'update_game', game_session_id: gameSessionId, status };
  if (opts?.playerCount !== undefined) body.player_count = opts.playerCount;
  if (opts?.winnerName) body.winner_name = opts.winnerName;
  if (opts?.mapSize) body.map_size = opts.mapSize;
  if (opts?.aiPlayerCount !== undefined) body.ai_player_count = opts.aiPlayerCount;
  await callCheckin(body);
}
