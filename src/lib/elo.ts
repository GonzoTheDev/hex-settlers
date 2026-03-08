/**
 * Elo rating calculation for ranked games.
 * K-factor of 32 (standard for newer players).
 */

const K = 32;

export function calculateEloChange(
  playerElo: number,
  opponentElo: number,
  won: boolean
): number {
  const expected = 1 / (1 + Math.pow(10, (opponentElo - playerElo) / 400));
  const score = won ? 1 : 0;
  return Math.round(K * (score - expected));
}

/**
 * For multiplayer games, calculate Elo changes for all players.
 * Winner gains against the average Elo of all opponents.
 * Losers lose against the winner's Elo.
 */
export function calculateMultiplayerElo(
  players: { id: string; elo: number }[],
  winnerIndex: number
): Record<string, number> {
  const changes: Record<string, number> = {};
  const winner = players[winnerIndex];

  for (let i = 0; i < players.length; i++) {
    if (i === winnerIndex) {
      // Winner gains against average opponent Elo
      const opponents = players.filter((_, j) => j !== i);
      const avgElo = opponents.reduce((s, p) => s + p.elo, 0) / opponents.length;
      changes[winner.id] = calculateEloChange(winner.elo, avgElo, true);
    } else {
      // Loser loses against winner's Elo
      changes[players[i].id] = calculateEloChange(players[i].elo, winner.elo, false);
    }
  }

  return changes;
}
