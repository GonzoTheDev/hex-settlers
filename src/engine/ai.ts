import type { GameState, ResourceType, DevCardType } from './types';
import { ALL_RESOURCES, BUILD_COSTS, canAfford, totalResources, emptyResources } from './types';
import * as Engine from './game';

export type AiDifficulty = 'easy' | 'medium' | 'hard';

const AI_NAMES = [
  'Bot Alpha', 'Bot Beta', 'Bot Gamma', 'Bot Delta',
  'Bot Epsilon', 'Bot Zeta', 'Bot Eta', 'Bot Theta',
];

export function getAiName(index: number): string {
  return AI_NAMES[index % AI_NAMES.length];
}

/** Returns a delay in ms before the AI acts (to feel natural) */
export function getAiDelay(difficulty: AiDifficulty): number {
  switch (difficulty) {
    case 'easy': return 800 + Math.random() * 600;
    case 'medium': return 600 + Math.random() * 400;
    case 'hard': return 400 + Math.random() * 300;
  }
}

/**
 * Given a game state where the current player is AI, compute the next state
 * after the AI takes one "step" of its turn. Returns null if AI can't act.
 * May need to be called multiple times per turn (e.g. setup settlement then road,
 * or roll then build then end turn).
 */
export function aiStep(state: GameState, difficulty: AiDifficulty): GameState | null {
  const pid = state.currentPlayer;
  const player = state.players[pid];
  if (!player || player.resigned) return null;

  switch (state.phase) {
    case 'map_vote':
    case 'number_vote':
      return null; // AI votes are handled automatically by the engine

    case 'setup_settlement':
      return aiSetupSettlement(state, pid, difficulty);

    case 'setup_road':
      return aiSetupRoad(state, pid);

    case 'roll':
      return Engine.rollDice(state);

    case 'robber_discard':
      return aiDiscard(state, pid);

    case 'robber_move':
      return aiMoveRobber(state, pid, difficulty);

    case 'robber_desert_reward':
      return aiClaimDesertReward(state, pid, difficulty);

    case 'robber_steal':
      return aiSteal(state, pid, difficulty);

    case 'main':
      return aiMainPhase(state, pid, difficulty);

    default:
      return null;
  }
}

// ─── Setup ───────────────────────────────────────────────────────────────

function aiSetupSettlement(state: GameState, pid: number, difficulty: AiDifficulty): GameState | null {
  const valid = Engine.getValidSetupVertices(state);
  if (valid.length === 0) return null;

  if (difficulty === 'easy') {
    return Engine.placeSetupSettlement(state, valid[Math.floor(Math.random() * valid.length)]);
  }

  // Medium/Hard: score vertices by adjacent hex quality
  const scored = valid.map(vk => {
    const vertex = state.vertices[vk];
    let score = 0;
    const resources = new Set<string>();
    for (const hk of vertex.adjacentHexKeys) {
      const hex = state.hexes.find(h => `${h.q},${h.r}` === hk);
      if (!hex || hex.terrain === 'desert') continue;
      const res = hex.terrain;
      // Probability weight (6,8 = 5/36, etc.)
      const num = hex.number ?? 0;
      const pips = num === 0 ? 0 : 6 - Math.abs(num - 7);
      score += pips;
      resources.add(res);
      // Hard: bonus for resource diversity
      if (difficulty === 'hard') {
        score += 0.5; // diversity bonus per unique resource
      }
    }
    // Bonus for port access
    if (vertex.port) {
      score += difficulty === 'hard' ? 2 : 1;
    }
    // Hard: bonus for diversity
    if (difficulty === 'hard') {
      score += resources.size * 1.5;
    }
    return { vk, score };
  });

  scored.sort((a, b) => b.score - a.score);
  // Add some randomness for medium
  const pick = difficulty === 'medium'
    ? scored[Math.floor(Math.random() * Math.min(3, scored.length))]
    : scored[0];

  return Engine.placeSetupSettlement(state, pick.vk);
}

function aiSetupRoad(state: GameState, pid: number): GameState | null {
  if (!state.setupPlacedVertex) return null;
  const valid = Engine.getValidSetupEdges(state, state.setupPlacedVertex);
  if (valid.length === 0) return null;
  return Engine.placeSetupRoad(state, valid[Math.floor(Math.random() * valid.length)]);
}

// ─── Robber ──────────────────────────────────────────────────────────────

function aiDiscard(state: GameState, pid: number): GameState | null {
  if (!state.pendingDiscards.includes(pid)) return null;
  const player = state.players[pid];
  const total = totalResources(player.resources);
  const needed = Math.floor(total / 2);

  // Discard resources we have the most of
  const cards = emptyResources();
  let remaining = needed;
  const sorted = ALL_RESOURCES.map(r => ({ r, count: player.resources[r] }))
    .sort((a, b) => b.count - a.count);

  for (const { r, count } of sorted) {
    if (remaining <= 0) break;
    const discard = Math.min(count, remaining);
    cards[r] = discard;
    remaining -= discard;
  }

  return Engine.discardHalf(state, pid, cards);
}

function hexHasOwnBuilding(state: GameState, pid: number, hexKey: string): boolean {
  return Object.values(state.vertices).some(
    v => v.building && v.building.player === pid && v.adjacentHexKeys.includes(hexKey)
  );
}

function aiMoveRobber(state: GameState, pid: number, difficulty: AiDifficulty): GameState | null {
  // All difficulties: include desert hexes (free resource!), never place on own hexes
  const allCandidates = state.hexes.filter(h => !h.hasRobber);
  if (allCandidates.length === 0) return null;

  // Filter out hexes with our own buildings
  const safe = allCandidates.filter(h => !hexHasOwnBuilding(state, pid, `${h.q},${h.r}`));
  const candidates = safe.length > 0 ? safe : allCandidates;

  if (difficulty === 'easy') {
    // Easy: random but still avoids own hexes; slight preference for desert (free resource)
    const deserts = candidates.filter(h => h.terrain === 'desert');
    if (deserts.length > 0 && Math.random() < 0.3) {
      const hex = deserts[Math.floor(Math.random() * deserts.length)];
      return Engine.moveRobber(state, `${hex.q},${hex.r}`);
    }
    const hex = candidates[Math.floor(Math.random() * candidates.length)];
    return Engine.moveRobber(state, `${hex.q},${hex.r}`);
  }

  // Medium/Hard: score each hex
  const scored = candidates.map(hex => {
    const hk = `${hex.q},${hex.r}`;
    let score = 0;

    // Desert = free resource, give it a baseline score
    if (hex.terrain === 'desert') {
      score += difficulty === 'hard' ? 3 : 2;
      return { hex, score };
    }

    for (const v of Object.values(state.vertices)) {
      if (v.building && v.building.player !== pid && v.adjacentHexKeys.includes(hk)) {
        score += v.building.type === 'city' ? 3 : 1;
        if (difficulty === 'hard') {
          const vp = Engine.getPublicVictoryPoints(state, v.building.player);
          score += vp;
        }
      }
    }
    const pips = hex.number ? 6 - Math.abs(hex.number - 7) : 0;
    score += pips * 0.5;
    return { hex, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const pick = scored[0];
  return Engine.moveRobber(state, `${pick.hex.q},${pick.hex.r}`);
}

function aiClaimDesertReward(state: GameState, pid: number, difficulty: AiDifficulty): GameState | null {
  const player = state.players[pid];
  if (difficulty === 'easy') {
    return Engine.claimDesertReward(state, pid, ALL_RESOURCES[Math.floor(Math.random() * ALL_RESOURCES.length)]);
  }
  // Pick resource we have least of (or need for building)
  const needed = getMostNeededResource(player, difficulty);
  return Engine.claimDesertReward(state, pid, needed);
}

function aiSteal(state: GameState, pid: number, difficulty: AiDifficulty): GameState | null {
  if (state.stealTargets.length === 0) return null;

  if (difficulty === 'easy') {
    return Engine.stealFromPlayer(state, state.stealTargets[Math.floor(Math.random() * state.stealTargets.length)]);
  }

  // Target player with most VP (hard) or most resources (medium)
  const targets = state.stealTargets.map(id => ({
    id,
    score: difficulty === 'hard'
      ? Engine.getPublicVictoryPoints(state, id) * 10 + totalResources(state.players[id].resources)
      : totalResources(state.players[id].resources),
  }));
  targets.sort((a, b) => b.score - a.score);
  return Engine.stealFromPlayer(state, targets[0].id);
}

// ─── Main Phase ──────────────────────────────────────────────────────────

function aiMainPhase(state: GameState, pid: number, difficulty: AiDifficulty): GameState | null {
  const player = state.players[pid];

  // Handle road building mode
  if (state.roadBuildingLeft > 0) {
    const roads = Engine.getValidRoadEdges(state, pid);
    if (roads.length > 0) {
      return Engine.buildRoad(state, pid, roads[Math.floor(Math.random() * roads.length)], true);
    }
    // Can't place more roads, end road building by setting left to 0
    // Just end turn
    return Engine.endTurn(state);
  }

  // 1. Try to play dev cards (before building)
  if (!player.devCardPlayedThisTurn) {
    const cardResult = aiPlayDevCard(state, pid, difficulty);
    if (cardResult) return cardResult;
  }

  // 2. Try to build (priority: city > settlement > road > dev card)
  const buildResult = aiBuild(state, pid, difficulty);
  if (buildResult) return buildResult;

  // 3. Try bank trading (medium/hard only)
  if (difficulty !== 'easy') {
    const tradeResult = aiBankTrade(state, pid, difficulty);
    if (tradeResult) return tradeResult;
  }

  // 4. End turn
  return Engine.endTurn(state);
}

function aiBuild(state: GameState, pid: number, difficulty: AiDifficulty): GameState | null {
  const player = state.players[pid];

  // Try city
  if (canAfford(player.resources, BUILD_COSTS.city) && player.citiesLeft > 0) {
    const cities = Engine.getValidCityVertices(state, pid);
    if (cities.length > 0) {
      return Engine.buildCity(state, pid, cities[0]);
    }
  }

  // Try settlement
  if (canAfford(player.resources, BUILD_COSTS.settlement) && player.settlementsLeft > 0) {
    const settlements = Engine.getValidSettlementVertices(state, pid);
    if (settlements.length > 0) {
      if (difficulty === 'hard') {
        // Pick best settlement location
        const scored = settlements.map(vk => {
          const vertex = state.vertices[vk];
          let score = 0;
          for (const hk of vertex.adjacentHexKeys) {
            const hex = state.hexes.find(h => `${h.q},${h.r}` === hk);
            if (!hex || !hex.number) continue;
            score += 6 - Math.abs(hex.number - 7);
          }
          if (vertex.port) score += 2;
          return { vk, score };
        });
        scored.sort((a, b) => b.score - a.score);
        return Engine.buildSettlement(state, pid, scored[0].vk);
      }
      return Engine.buildSettlement(state, pid, settlements[Math.floor(Math.random() * settlements.length)]);
    }
  }

  // Try road (if we need to expand for settlements)
  if (canAfford(player.resources, BUILD_COSTS.road) && player.roadsLeft > 0) {
    const roads = Engine.getValidRoadEdges(state, pid);
    if (roads.length > 0) {
      // Only build road if there's strategic reason
      if (difficulty === 'easy') {
        // Easy: always build if can
        return Engine.buildRoad(state, pid, roads[Math.floor(Math.random() * roads.length)]);
      }
      // Medium/Hard: build road only if no settlement spots or trying to reach new spots
      const settlementSpots = Engine.getValidSettlementVertices(state, pid);
      if (settlementSpots.length === 0 || (difficulty === 'hard' && player.roadsLeft > 5)) {
        return Engine.buildRoad(state, pid, roads[Math.floor(Math.random() * roads.length)]);
      }
    }
  }

  // Try dev card
  if (canAfford(player.resources, BUILD_COSTS.dev_card)) {
    if (difficulty === 'easy' && Math.random() < 0.3) {
      return Engine.buyDevCard(state, pid);
    }
    if (difficulty === 'medium' && Math.random() < 0.5) {
      return Engine.buyDevCard(state, pid);
    }
    if (difficulty === 'hard') {
      // Buy dev card if we can't build anything else useful
      return Engine.buyDevCard(state, pid);
    }
  }

  return null;
}

function aiPlayDevCard(state: GameState, pid: number, difficulty: AiDifficulty): GameState | null {
  const player = state.players[pid];
  const bought = [...player.devCardsBoughtThisTurn];

  // Find playable cards (not bought this turn, not VP)
  const playable: DevCardType[] = [];
  const boughtCopy = [...bought];
  for (const card of player.devCards) {
    if (card === 'victory_point') continue;
    const bi = boughtCopy.indexOf(card);
    if (bi !== -1) { boughtCopy.splice(bi, 1); continue; }
    playable.push(card);
  }

  if (playable.length === 0) return null;

  // Knight
  if (playable.includes('knight')) {
    if (difficulty === 'easy' && Math.random() < 0.3) return Engine.playKnight(state, pid);
    if (difficulty !== 'easy') return Engine.playKnight(state, pid);
  }

  // Road building
  if (playable.includes('road_building')) {
    const roads = Engine.getValidRoadEdges(state, pid);
    if (roads.length > 0) {
      if (difficulty !== 'easy' || Math.random() < 0.3) {
        return Engine.playRoadBuilding(state, pid);
      }
    }
  }

  // Year of plenty
  if (playable.includes('year_of_plenty')) {
    const r1 = getMostNeededResource(player, difficulty);
    const r2 = getMostNeededResource(player, difficulty);
    return Engine.playYearOfPlenty(state, pid, r1, r2);
  }

  // Monopoly (hard: pick resource others have most of)
  if (playable.includes('monopoly') && difficulty === 'hard') {
    let bestRes: ResourceType = 'wheat';
    let bestTotal = 0;
    for (const r of ALL_RESOURCES) {
      let total = 0;
      for (const p of state.players) {
        if (p.id !== pid) total += p.resources[r];
      }
      if (total > bestTotal) { bestTotal = total; bestRes = r; }
    }
    if (bestTotal >= 3) return Engine.playMonopoly(state, pid, bestRes);
  }

  return null;
}

function aiBankTrade(state: GameState, pid: number, difficulty: AiDifficulty): GameState | null {
  const player = state.players[pid];

  // Figure out what we need
  const needed = getMostNeededResource(player, difficulty);

  // Find best trade ratio for resources we have excess of
  for (const r of ALL_RESOURCES) {
    if (r === needed) continue;
    let ratio = 4;
    if (player.ports.includes(r)) ratio = 2;
    else if (player.ports.includes('generic')) ratio = 3;

    if (player.resources[r] >= ratio + 1) { // Keep at least 1
      return Engine.bankTrade(state, pid, r, needed);
    }
  }

  return null;
}

// ─── Helpers ─────────────────────────────────────────────────────────────

function getMostNeededResource(player: { resources: Record<ResourceType, number> }, difficulty: AiDifficulty): ResourceType {
  // What do we need for the next build?
  const buildPriority = [BUILD_COSTS.settlement, BUILD_COSTS.city, BUILD_COSTS.road, BUILD_COSTS.dev_card];

  if (difficulty === 'hard') {
    // Check what we're closest to affording
    for (const cost of buildPriority) {
      for (const r of ALL_RESOURCES) {
        const need = (cost[r] || 0) - player.resources[r];
        if (need > 0) return r;
      }
    }
  }

  // Default: get resource we have least of
  let minRes: ResourceType = 'wood';
  let minCount = Infinity;
  for (const r of ALL_RESOURCES) {
    if (player.resources[r] < minCount) {
      minCount = player.resources[r];
      minRes = r;
    }
  }
  return minRes;
}
