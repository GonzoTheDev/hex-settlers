import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

const K = 32;

function expectedScore(playerElo: number, opponentElo: number): number {
  return 1 / (1 + Math.pow(10, (opponentElo - playerElo) / 400));
}

/**
 * Calculate Elo changes for a multiplayer game based on finishing placement.
 * Players are compared pairwise: each pair produces a win/loss based on relative placement.
 * The winner (placement 1) beats everyone, last place loses to everyone.
 */
function calculatePlacementElo(
  players: { userId: string; elo: number; placement: number }[]
): Record<string, number> {
  const changes: Record<string, number> = {};
  for (const p of players) changes[p.userId] = 0;

  // Pairwise comparison
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      // Lower placement number = better (1st place = 1)
      const aWon = a.placement < b.placement;
      const bWon = b.placement < a.placement;
      // If same placement (tie), score = 0.5 each
      const aScore = aWon ? 1 : bWon ? 0 : 0.5;
      const bScore = 1 - aScore;

      const eA = expectedScore(a.elo, b.elo);
      const eB = 1 - eA;

      // Scale K by number of opponents to keep total change reasonable
      const k = K / (players.length - 1);
      changes[a.userId] += Math.round(k * (aScore - eA));
      changes[b.userId] += Math.round(k * (bScore - eB));
    }
  }

  return changes;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const body = await req.json();
    console.log('[update-elo] Received body:', JSON.stringify(body));
    const { players, winnerUserId } = body;
    // players: Array<{ userId: string, placement: number }>
    // winnerUserId: string (the user who won)

    if (!players || !Array.isArray(players) || players.length < 2) {
      return json({ error: "Need at least 2 players" }, 400);
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Fetch current Elo for all players
    const userIds = players.map((p: any) => p.userId);
    const { data: profiles, error: fetchError } = await supabase
      .from("profiles")
      .select("id, elo, games_played, games_won, losses")
      .in("id", userIds);

    if (fetchError || !profiles) {
      return json({ error: "Failed to fetch profiles", details: fetchError }, 500);
    }

    // Build player data with current Elo
    const playerData = players
      .map((p: any) => {
        const profile = profiles.find((pr: any) => pr.id === p.userId);
        if (!profile) return null;
        return { userId: p.userId, elo: profile.elo, placement: p.placement };
      })
      .filter(Boolean) as { userId: string; elo: number; placement: number }[];

    console.log('[update-elo] playerData:', JSON.stringify(playerData));

    if (playerData.length < 1) {
      return json({ error: "No valid players found" }, 400);
    }

    // If only 1 valid player, do a simple stat update with small Elo change
    if (playerData.length === 1) {
      const p = playerData[0];
      const profile = profiles.find((pr: any) => pr.id === p.userId)!;
      const isWinner = p.userId === winnerUserId;
      const eloChange = isWinner ? 8 : -8;
      const newElo = Math.max(0, profile.elo + eloChange);
      await supabase.from("profiles").update({
        elo: newElo,
        games_played: profile.games_played + 1,
        games_won: profile.games_won + (isWinner ? 1 : 0),
        losses: profile.losses + (isWinner ? 0 : 1),
        updated_at: new Date().toISOString(),
      }).eq("id", p.userId);
      console.log('[update-elo] Solo update:', p.userId, profile.elo, '->', newElo);
      return json({ success: true, eloChanges: { [p.userId]: eloChange } });
    }

    const eloChanges = calculatePlacementElo(playerData);
    console.log('[update-elo] eloChanges:', JSON.stringify(eloChanges));

    // Update each player's profile
    const updates = [];
    for (const p of playerData) {
      const profile = profiles.find((pr: any) => pr.id === p.userId)!;
      const newElo = Math.max(0, profile.elo + (eloChanges[p.userId] || 0));
      const isWinner = p.userId === winnerUserId;

      updates.push(
        supabase
          .from("profiles")
          .update({
            elo: newElo,
            games_played: profile.games_played + 1,
            games_won: profile.games_won + (isWinner ? 1 : 0),
            losses: profile.losses + (isWinner ? 0 : 1),
            updated_at: new Date().toISOString(),
          })
          .eq("id", p.userId)
      );
    }

    await Promise.all(updates);

    return json({ success: true, eloChanges });
  } catch (e) {
    return json({ error: "Internal error", details: String(e) }, 500);
  }
});
