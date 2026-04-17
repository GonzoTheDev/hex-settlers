import { GameState, PlayerState, ResourceType, DevCardType, MapSize, ALL_RESOURCES, TERRAIN_RESOURCE, BUILD_COSTS, PLAYER_COLORS, emptyResources, totalResources, canAfford, subtractResources, emptyPlayerStats } from './types';
import type { VertexData } from './types';
import { generateHexes, buildTopology, hKey, hexSizeForMap } from './board';

const DEV_CARD_DECK: DevCardType[] = [
  ...Array(14).fill('knight' as DevCardType),
  ...Array(5).fill('victory_point' as DevCardType),
  ...Array(2).fill('road_building' as DevCardType),
  ...Array(2).fill('year_of_plenty' as DevCardType),
  ...Array(2).fill('monopoly' as DevCardType),
  ...Array(2).fill('demolish' as DevCardType),
];

function shuffleArray<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

export function createGame(playerNames: string[], playerColors?: string[], turnTimerSeconds?: number | null, mapSize: MapSize = 'standard', vpTarget: number = 10, hideNumbers: boolean = false, sixSevenMode: boolean = false, pieceLimits?: { settlements: number; cities: number; roads: number }): GameState {
  const size = hexSizeForMap(mapSize);
  const hexes = generateHexes(mapSize);

  // In 6-7 mode, set all non-desert hex numbers to 6
  if (sixSevenMode) {
    for (const hex of hexes) {
      if (hex.terrain !== 'desert') {
        hex.number = 6;
      }
    }
  }
  const { vertices, edges } = buildTopology(hexes, size, mapSize);
  const desertHex = hexes.find(h => h.terrain === 'desert')!;

  const isMega = mapSize === 'mega';
  const limits = pieceLimits ?? {
    settlements: isMega ? 8 : 5,
    cities: isMega ? 8 : 4,
    roads: isMega ? 20 : 15,
  };
  const players: PlayerState[] = playerNames.map((name, i) => ({
    id: i, name, color: playerColors?.[i] ?? PLAYER_COLORS[i],
    resources: { wood: 1, wheat: 1, sheep: 1, brick: 1, ore: 1 }, devCards: [],
    knightsPlayed: 0, hasLongestRoad: false, hasLargestArmy: false, longestRoadLength: 0,
    ports: [], settlementsLeft: limits.settlements, citiesLeft: limits.cities, roadsLeft: limits.roads,
    devCardsBoughtThisTurn: [], devCardPlayedThisTurn: false, resigned: false, resignedAt: null,
  }));

  return {
    hexes, vertices, edges, players,
    currentPlayer: 0, phase: 'map_vote',
    setupRound: 1, setupIndex: 0, setupPlacedVertex: null,
    dice: null, devCardDeck: shuffleArray(DEV_CARD_DECK),
    robberHex: hKey(desertHex.q, desertHex.r),
    turnNumber: 0, winner: null,
    log: ['Map generated! All players vote to keep or re-roll.'], pendingDiscards: [], stealTargets: [],
    roadBuildingLeft: 0, hexSize: size,
    turnTimerSeconds: turnTimerSeconds ?? null, turnStartedAt: null,
    turnTimerPausedAt: null, rolledDoubles: false,
    mapSize, mapVotes: {}, mapVoteComplete: false,
    turnOrder: playerNames.map((_, i) => i),
    vpTarget,
    hideNumbers,
    sixSevenMode,
    stats: playerNames.map(() => emptyPlayerStats()),
    cancelVote: null,
    demolishPending: null,
    pieceLimits: limits,
  };
}

function rollForTurnOrder(state: GameState) {
  // Roll 2 dice for each player and determine turn order
  const rolls = state.players.map((p) => {
    const d1 = Math.floor(Math.random() * 6) + 1;
    const d2 = Math.floor(Math.random() * 6) + 1;
    return { playerId: p.id, d1, d2, total: d1 + d2 };
  });

  // Sort by total descending, random tiebreaker
  rolls.sort((a, b) => b.total - a.total || (Math.random() - 0.5));

  // Log rolls
  for (const r of rolls) {
    state.log = [...state.log, `🎲 ${state.players[r.playerId].name} rolled ${r.total} (${r.d1}+${r.d2})`];
  }

  // Set turn order without reordering the players array
  state.turnOrder = rolls.map(r => r.playerId);
  state.currentPlayer = state.turnOrder[0];

  state.log = [...state.log, `📋 Turn order: ${state.turnOrder.map(id => state.players[id].name).join(' → ')}`];
}

export function voteMap(state: GameState, playerId: number, vote: 'keep' | 'reroll', aiPlayerIds: Set<number> = new Set()): GameState {
  if (state.phase !== 'map_vote') return state;
  if (state.mapVotes[playerId] !== undefined) return state; // already voted
  const s = deepClone(state);
  s.mapVotes[playerId] = vote;
  s.log = [...s.log, `${s.players[playerId].name} voted to ${vote === 'keep' ? 'keep' : 're-roll'} the map`];

  // Auto-vote AI players to 'keep'
  for (const p of s.players) {
    if (aiPlayerIds.has(p.id) && s.mapVotes[p.id] === undefined) {
      s.mapVotes[p.id] = 'keep';
    }
  }

  const humanCount = s.players.filter(p => !aiPlayerIds.has(p.id)).length;
  const totalVotes = Object.keys(s.mapVotes).length;
  if (totalVotes === s.players.length) {
    const rerollCount = Object.values(s.mapVotes).filter(v => v === 'reroll').length;
    const keepCount = totalVotes - rerollCount;

    if (rerollCount > keepCount) {
      s.log = [...s.log, '🗳️ Majority voted to re-roll! Generating new map...'];
      const newHexes = generateHexes(s.mapSize);
      if (s.sixSevenMode) {
        for (const hex of newHexes) {
          if (hex.terrain !== 'desert') hex.number = 6;
        }
      }
      const { vertices, edges } = buildTopology(newHexes, s.hexSize, s.mapSize);
      s.hexes = newHexes;
      s.vertices = vertices;
      s.edges = edges;
      const desertHex = newHexes.find(h => h.terrain === 'desert')!;
      s.robberHex = hKey(desertHex.q, desertHex.r);
      s.mapVotes = {};
    } else {
      s.log = [...s.log, '🗳️ Majority voted to keep the map!'];
      s.mapVoteComplete = true;
      // Roll dice to determine turn order
      rollForTurnOrder(s);
      s.log = [...s.log, "Let's play!"];
      s.phase = 'setup_settlement';
    }
  }
  return s;
}


export function getSetupPlayer(state: GameState): number {
  const n = state.players.length;
  const idx = state.setupRound === 1 ? state.setupIndex : n - 1 - state.setupIndex;
  return state.turnOrder[idx];
}

export function getValidSetupVertices(state: GameState): string[] {
  return Object.values(state.vertices)
    .filter(v => !v.building && v.adjacentVertexKeys.every(ak => !state.vertices[ak]?.building))
    .map(v => v.key);
}

export function getValidSetupEdges(state: GameState, vertexKey: string): string[] {
  const vertex = state.vertices[vertexKey];
  if (!vertex) return [];
  return vertex.adjacentEdgeKeys.filter(ek => state.edges[ek] && !state.edges[ek].road);
}

export function placeSetupSettlement(state: GameState, vk: string): GameState {
  const player = getSetupPlayer(state);
  const s = deepClone(state);
  s.vertices[vk] = { ...s.vertices[vk], building: { player, type: 'settlement' } };
  s.players[player].settlementsLeft--;
  s.setupPlacedVertex = vk;
  s.phase = 'setup_road';
  s.log = [...s.log, `${s.players[player].name} placed a settlement`];

  const port = s.vertices[vk].port;
  if (port && !s.players[player].ports.includes(port.type)) {
    s.players[player].ports = [...s.players[player].ports, port.type];
  }

  // Ensure adjacent hexes have good numbers (5-9)
  const GOOD_NUMBERS = [5, 6, 8, 9];
  const adjHexKeys = s.vertices[vk].adjacentHexKeys;
  for (const hk of adjHexKeys) {
    const hex = s.hexes.find(h => `${h.q},${h.r}` === hk);
    if (!hex || hex.terrain === 'desert' || hex.number === null) continue;
    if (hex.number >= 5 && hex.number <= 9) continue; // already good
    // Find a non-adjacent hex with a good number to swap with
    const swapHex = s.hexes.find(h => {
      if (h.terrain === 'desert' || h.number === null) return false;
      if (!(h.number >= 5 && h.number <= 9)) return false;
      const hk2 = `${h.q},${h.r}`;
      if (adjHexKeys.includes(hk2)) return false; // don't swap with another adjacent hex
      // Make sure this hex doesn't have any buildings on it yet
      const hasBuilding = Object.values(s.vertices).some(v => 
        v.building && v.adjacentHexKeys.includes(hk2)
      );
      return !hasBuilding;
    });
    if (swapHex) {
      const temp = hex.number;
      hex.number = swapHex.number;
      swapHex.number = temp;
    }
  }

  if (s.setupRound === 2) {
    for (const hk of adjHexKeys) {
      const hex = s.hexes.find(h => `${h.q},${h.r}` === hk);
      if (hex) {
        const res = TERRAIN_RESOURCE[hex.terrain];
        if (res) s.players[player].resources[res]++;
      }
    }
  }
  return s;
}

export function placeSetupRoad(state: GameState, ek: string): GameState {
  const player = getSetupPlayer(state);
  const s = deepClone(state);
  s.edges[ek] = { ...s.edges[ek], road: { player } };
  s.players[player].roadsLeft--;
  s.setupPlacedVertex = null;
  s.log = [...s.log, `${s.players[player].name} placed a road`];

  const n = s.players.length;
  s.setupIndex++;

  if (s.setupRound === 1 && s.setupIndex >= n) {
    s.setupRound = 2;
    s.setupIndex = 0;
    s.currentPlayer = s.turnOrder[n - 1];
    s.phase = 'setup_settlement';
  } else if (s.setupRound === 2 && s.setupIndex >= n) {
    s.phase = 'roll';
    s.currentPlayer = s.turnOrder[0];
    s.turnNumber = 1;
    if (s.turnTimerSeconds) s.turnStartedAt = Date.now();
    s.log = [...s.log, `Setup complete! Let's play!`];
  } else {
    const idx = s.setupRound === 1 ? s.setupIndex : n - 1 - s.setupIndex;
    s.currentPlayer = s.turnOrder[idx];
    s.phase = 'setup_settlement';
  }

  updateLongestRoad(s);
  return s;
}

export function rollDice(state: GameState): GameState {
  if (state.phase === 'finished') return state;
  let d1: number, d2: number, roll: number;
  if (state.sixSevenMode) {
    // In 6-7 mode, only roll 6 or 7 (50/50)
    if (Math.random() < 0.5) {
      // Roll a 6: pick a random valid combo (1+5, 2+4, 3+3, 4+2, 5+1)
      const combos: [number, number][] = [[1,5],[2,4],[3,3],[4,2],[5,1]];
      [d1, d2] = combos[Math.floor(Math.random() * combos.length)];
      roll = 6;
    } else {
      // Roll a 7: pick a random valid combo (1+6, 2+5, 3+4, 4+3, 5+2, 6+1)
      const combos: [number, number][] = [[1,6],[2,5],[3,4],[4,3],[5,2],[6,1]];
      [d1, d2] = combos[Math.floor(Math.random() * combos.length)];
      roll = 7;
    }
  } else {
    d1 = Math.floor(Math.random() * 6) + 1;
    d2 = Math.floor(Math.random() * 6) + 1;
    roll = d1 + d2;
  }
  const s = deepClone(state);
  s.dice = [d1, d2];
  s.rolledDoubles = d1 === d2;
  // Track dice roll stats
  if (s.stats[s.currentPlayer]) {
    s.stats[s.currentPlayer].diceRolls.push(roll);
  }
  s.log = [...s.log, `${s.players[s.currentPlayer].name} rolled ${roll} (${d1}+${d2})${d1 === d2 ? ' — Doubles!' : ''}`];

  if (roll === 7) {
    s.rolledDoubles = false; // no doubles bonus on 7
    const discardPlayers = s.players.filter(p => !p.resigned && totalResources(p.resources) > 7).map(p => p.id);
    if (discardPlayers.length > 0) {
      s.pendingDiscards = discardPlayers;
      s.phase = 'robber_discard';
      // Pause the turn timer
      if (s.turnTimerSeconds && s.turnStartedAt) {
        s.turnTimerPausedAt = Date.now();
      }
    } else {
      s.phase = 'robber_move';
    }
  } else {
    distributeResources(s, roll);
    s.phase = 'main';
    checkWinner(s);
  }
  return s;
}

function distributeResources(state: GameState, roll: number) {
  const gains: Record<number, Record<string, number>> = {};
  for (const hex of state.hexes) {
    if (hex.number !== roll) continue;
    if (hex.hasRobber) continue;
    const res = TERRAIN_RESOURCE[hex.terrain];
    if (!res) continue;
    for (const v of Object.values(state.vertices)) {
      const hk = `${hex.q},${hex.r}`;
      if (!v.building || !v.adjacentHexKeys.includes(hk)) continue;
      if (state.players[v.building.player].resigned) continue;
      const amt = v.building.type === 'city' ? 2 : 1;
      state.players[v.building.player].resources[res] += amt;
      if (!gains[v.building.player]) gains[v.building.player] = {};
      gains[v.building.player][res] = (gains[v.building.player][res] || 0) + amt;
      // Track stats
      if (state.stats[v.building.player]) {
        state.stats[v.building.player].resourcesReceived[res] += amt;
      }
    }
  }
  if (Object.keys(gains).length === 0) {
    state.log = [...state.log, `No resources produced`];
  } else {
    for (const [pid, resources] of Object.entries(gains)) {
      const parts = Object.entries(resources).map(([r, n]) => `${n} ${r}`);
      state.log = [...state.log, `${state.players[Number(pid)].name} received ${parts.join(', ')}`];
    }
  }
}

export function discardHalf(state: GameState, playerId: number, cards: Record<ResourceType, number>): GameState {
  const s = deepClone(state);
  const total = totalResources(s.players[playerId].resources);
  const needed = Math.floor(total / 2);
  const selected = Object.values(cards).reduce((a, b) => a + b, 0);
  if (selected !== needed) return state;

  s.players[playerId].resources = subtractResources(s.players[playerId].resources, cards);
  // Track discard stats
  if (s.stats[playerId]) {
    for (const r of ALL_RESOURCES) {
      s.stats[playerId].resourcesDiscarded[r] += (cards[r] || 0);
    }
  }
  s.pendingDiscards = s.pendingDiscards.filter(id => id !== playerId);
  s.log = [...s.log, `${s.players[playerId].name} discarded ${needed} cards`];
  if (s.pendingDiscards.length === 0) {
    s.phase = 'robber_move';
    // Resume the turn timer
    if (s.turnTimerPausedAt && s.turnStartedAt) {
      const pausedDuration = Date.now() - s.turnTimerPausedAt;
      s.turnStartedAt += pausedDuration;
      s.turnTimerPausedAt = null;
    }
  }
  return s;
}

export function moveRobber(state: GameState, hexKey: string, fromHexKey?: string): GameState {
  if (state.phase === 'finished') return state;
  const s = deepClone(state);

  if (fromHexKey) {
    const oldHex = s.hexes.find(h => `${h.q},${h.r}` === fromHexKey);
    if (oldHex) oldHex.hasRobber = false;
  } else {
    const oldHex = s.hexes.find(h => `${h.q},${h.r}` === s.robberHex);
    if (oldHex) oldHex.hasRobber = false;
  }

  const newHex = s.hexes.find(h => `${h.q},${h.r}` === hexKey);
  if (!newHex) return state;
  if (newHex.hasRobber) return state;
  newHex.hasRobber = true;
  s.robberHex = hexKey;
  s.log = [...s.log, `${s.players[s.currentPlayer].name} moved the bandit`];

  if (newHex.terrain === 'desert') {
    s.phase = 'robber_desert_reward';
    return s;
  }

  const targets = new Set<number>();
  for (const v of Object.values(s.vertices)) {
    if (v.building && v.adjacentHexKeys.includes(hexKey) && v.building.player !== s.currentPlayer && totalResources(s.players[v.building.player].resources) > 0)
      targets.add(v.building.player);
  }

  if (targets.size === 0) { s.phase = 'main'; }
  else if (targets.size === 1) { stealFrom(s, [...targets][0]); s.phase = 'main'; }
  else { s.stealTargets = [...targets]; s.phase = 'robber_steal'; }
  return s;
}

export function claimDesertReward(state: GameState, playerId: number, resource: ResourceType): GameState {
  const s = deepClone(state);
  s.players[playerId].resources[resource]++;
  s.log = [...s.log, `${s.players[playerId].name} claimed 1 ${resource} from the bank`];
  s.phase = 'main';
  return s;
}

export function stealFromPlayer(state: GameState, targetId: number): GameState {
  const s = deepClone(state);
  stealFrom(s, targetId);
  s.stealTargets = [];
  s.phase = 'main';
  return s;
}

function stealFrom(state: GameState, targetId: number) {
  const target = state.players[targetId];
  const available = ALL_RESOURCES.filter(r => target.resources[r] > 0);
  if (available.length === 0) return;
  const stolen = available[Math.floor(Math.random() * available.length)];
  target.resources[stolen]--;
  state.players[state.currentPlayer].resources[stolen]++;
  // Track steal stats
  if (state.stats[state.currentPlayer]) state.stats[state.currentPlayer].resourcesStolen++;
  if (state.stats[targetId]) state.stats[targetId].resourcesStolenFrom++;
  state.log = [...state.log, `${state.players[state.currentPlayer].name} stole from ${target.name}`];
}

function canConnectVia(vertex: VertexData, state: GameState, playerId: number, edgeKey: string): boolean {
  if (vertex.building?.player === playerId) return true;
  if (vertex.building && vertex.building.player !== playerId) return false;
  return vertex.adjacentEdgeKeys.some(ek => ek !== edgeKey && state.edges[ek]?.road?.player === playerId);
}

export function getValidRoadEdges(state: GameState, playerId: number): string[] {
  return Object.values(state.edges)
    .filter(e => !e.road && (canConnectVia(state.vertices[e.v1], state, playerId, e.key) || canConnectVia(state.vertices[e.v2], state, playerId, e.key)))
    .map(e => e.key);
}

export function getValidSettlementVertices(state: GameState, playerId: number): string[] {
  return Object.values(state.vertices)
    .filter(v => !v.building && v.adjacentVertexKeys.every(ak => !state.vertices[ak]?.building) && v.adjacentEdgeKeys.some(ek => state.edges[ek]?.road?.player === playerId))
    .map(v => v.key);
}

export function getValidCityVertices(state: GameState, playerId: number): string[] {
  return Object.values(state.vertices)
    .filter(v => v.building?.player === playerId && v.building?.type === 'settlement')
    .map(v => v.key);
}

export function buildRoad(state: GameState, playerId: number, ek: string, free = false): GameState {
  if (state.phase === 'finished') return state;
  const isRoadBuilding = s => s.roadBuildingLeft > 0;
  // Allow building even with 0 roads left if using Road Building card
  if (state.players[playerId].roadsLeft <= 0 && state.roadBuildingLeft <= 0) return state;
  const s = deepClone(state);
  if (!free) s.players[playerId].resources = subtractResources(s.players[playerId].resources, BUILD_COSTS.road);
  s.edges[ek] = { ...s.edges[ek], road: { player: playerId } };
  // Road Building roads don't consume road pieces
  if (s.roadBuildingLeft > 0) {
    s.roadBuildingLeft--;
  } else {
    s.players[playerId].roadsLeft--;
  }
  s.log = [...s.log, `${s.players[playerId].name} built a road`];
  if (s.stats[playerId]) s.stats[playerId].roadsBuilt++;
  updateLongestRoad(s);
  checkWinner(s);
  return s;
}

export function buildSettlement(state: GameState, playerId: number, vk: string): GameState {
  if (state.phase === 'finished') return state;
  const s = deepClone(state);
  s.players[playerId].resources = subtractResources(s.players[playerId].resources, BUILD_COSTS.settlement);
  s.vertices[vk] = { ...s.vertices[vk], building: { player: playerId, type: 'settlement' } };
  s.players[playerId].settlementsLeft--;
  const port = s.vertices[vk].port;
  if (port && !s.players[playerId].ports.includes(port.type)) s.players[playerId].ports.push(port.type);
  s.log = [...s.log, `${s.players[playerId].name} built a settlement`];
  if (s.stats[playerId]) s.stats[playerId].settlementsBuilt++;
  updateLongestRoad(s);
  checkWinner(s);
  return s;
}

export function buildCity(state: GameState, playerId: number, vk: string): GameState {
  if (state.phase === 'finished') return state;
  const s = deepClone(state);
  s.players[playerId].resources = subtractResources(s.players[playerId].resources, BUILD_COSTS.city);
  s.vertices[vk] = { ...s.vertices[vk], building: { player: playerId, type: 'city' } };
  s.players[playerId].settlementsLeft++;
  s.players[playerId].citiesLeft--;
  s.log = [...s.log, `${s.players[playerId].name} upgraded to a city`];
  if (s.stats[playerId]) s.stats[playerId].citiesBuilt++;
  checkWinner(s);
  return s;
}

export function buyDevCard(state: GameState, playerId: number): GameState {
  if (state.phase === 'finished') return state;
  if (!canAfford(state.players[playerId].resources, BUILD_COSTS.dev_card)) return state;
  const s = deepClone(state);
  s.players[playerId].resources = subtractResources(s.players[playerId].resources, BUILD_COSTS.dev_card);
  // Refill deck if empty (unlimited dev cards with same odds)
  if (s.devCardDeck.length === 0) {
    s.devCardDeck = shuffleArray([...DEV_CARD_DECK]);
  }
  const card = s.devCardDeck.pop()!;
  s.players[playerId].devCards.push(card);
  s.players[playerId].devCardsBoughtThisTurn.push(card);
  s.log = [...s.log, `${s.players[playerId].name} bought a development card`];
  if (s.stats[playerId]) s.stats[playerId].devCardsBought++;
  checkWinner(s);
  return s;
}

function findPlayableCardIndex(player: PlayerState, card: DevCardType): number {
  const boughtIndices = new Set<number>();
  const bought = [...player.devCardsBoughtThisTurn];
  for (let i = player.devCards.length - 1; i >= 0 && bought.length > 0; i--) {
    const bi = bought.indexOf(player.devCards[i]);
    if (bi !== -1) { boughtIndices.add(i); bought.splice(bi, 1); }
  }
  return player.devCards.findIndex((c, i) => c === card && !boughtIndices.has(i));
}

export function playKnight(state: GameState, playerId: number): GameState {
  if (state.phase === 'finished') return state;
  const s = deepClone(state);
  const idx = findPlayableCardIndex(s.players[playerId], 'knight');
  if (idx === -1) return state;
  s.players[playerId].devCards.splice(idx, 1);
  s.players[playerId].knightsPlayed++;
  s.players[playerId].devCardPlayedThisTurn = true;
  s.phase = 'robber_move';
  s.log = [...s.log, `${s.players[playerId].name} played a Knight`];
  if (s.stats[playerId]) s.stats[playerId].knightsPlayed++;
  updateLargestArmy(s);
  checkWinner(s);
  return s;
}

export function playRoadBuilding(state: GameState, playerId: number): GameState {
  if (state.phase === 'finished') return state;
  const s = deepClone(state);
  const idx = findPlayableCardIndex(s.players[playerId], 'road_building');
  if (idx === -1) return state;
  s.players[playerId].devCards.splice(idx, 1);
  s.players[playerId].devCardPlayedThisTurn = true;
  s.roadBuildingLeft = 2; // Always 2 free roads, independent of road pieces left
  s.log = [...s.log, `${s.players[playerId].name} played Road Building`];
  return s;
}

export function playYearOfPlenty(state: GameState, playerId: number, r1: ResourceType, r2: ResourceType): GameState {
  if (state.phase === 'finished') return state;
  const s = deepClone(state);
  const idx = findPlayableCardIndex(s.players[playerId], 'year_of_plenty');
  if (idx === -1) return state;
  s.players[playerId].devCards.splice(idx, 1);
  s.players[playerId].devCardPlayedThisTurn = true;
  s.players[playerId].resources[r1]++;
  s.players[playerId].resources[r2]++;
  s.log = [...s.log, `${s.players[playerId].name} played Year of Plenty`];
  return s;
}

export function playMonopoly(state: GameState, playerId: number, resource: ResourceType): GameState {
  if (state.phase === 'finished') return state;
  const s = deepClone(state);
  const idx = findPlayableCardIndex(s.players[playerId], 'monopoly');
  if (idx === -1) return state;
  s.players[playerId].devCards.splice(idx, 1);
  s.players[playerId].devCardPlayedThisTurn = true;
  let total = 0;
  for (const p of s.players) {
    if (p.id === playerId) continue;
    total += p.resources[resource];
    p.resources[resource] = 0;
  }
  s.players[playerId].resources[resource] += total;
  if (s.stats[playerId]) s.stats[playerId].monopolyGains += total;
  s.log = [...s.log, `${s.players[playerId].name} played Monopoly on ${resource} (took ${total})`];
  return s;
}

export function playDemolish(state: GameState, playerId: number, target: 'city' | 'settlement' | 'road'): GameState {
  if (state.phase === 'finished') return state;
  if (state.demolishPending) return state;
  const s = deepClone(state);
  const idx = findPlayableCardIndex(s.players[playerId], 'demolish');
  if (idx === -1) return state;
  s.players[playerId].devCards.splice(idx, 1);
  s.players[playerId].devCardPlayedThisTurn = true;
  s.demolishPending = { playerId, type: target, left: target === 'road' ? 2 : 1 };
  const label = target === 'road' ? '2 roads' : `1 ${target}`;
  s.log = [...s.log, `💥 ${s.players[playerId].name} played Demolish (${label})`];
  return s;
}

export function getDemolishableCities(state: GameState, playerId: number): string[] {
  return Object.values(state.vertices)
    .filter(v => v.building && v.building.type === 'city' && v.building.player === playerId)
    .map(v => v.key);
}

export function getDemolishableSettlements(state: GameState, playerId: number): string[] {
  return Object.values(state.vertices)
    .filter(v => v.building && v.building.type === 'settlement' && v.building.player === playerId)
    .map(v => v.key);
}

export function getDemolishableRoads(state: GameState, playerId: number): string[] {
  return Object.values(state.edges)
    .filter(e => e.road && e.road.player === playerId)
    .map(e => e.key);
}

function consumeDemolish(s: GameState, playerId: number, type: 'city' | 'settlement' | 'road') {
  if (!s.demolishPending || s.demolishPending.playerId !== playerId || s.demolishPending.type !== type) return false;
  s.demolishPending = { ...s.demolishPending, left: s.demolishPending.left - 1 };
  if (s.demolishPending.left <= 0) s.demolishPending = null;
  return true;
}

export function demolishCity(state: GameState, playerId: number, vk: string): GameState {
  const v = state.vertices[vk];
  if (!v?.building || v.building.type !== 'city' || v.building.player !== playerId) return state;
  if (!state.demolishPending || state.demolishPending.playerId !== playerId || state.demolishPending.type !== 'city') return state;
  const s = deepClone(state);
  s.vertices[vk] = { ...s.vertices[vk], building: null };
  s.players[playerId].citiesLeft++;
  s.log = [...s.log, `💥 ${s.players[playerId].name} demolished their own city`];
  consumeDemolish(s, playerId, 'city');
  updateLongestRoad(s);
  checkWinner(s);
  return s;
}

export function demolishSettlement(state: GameState, playerId: number, vk: string): GameState {
  const v = state.vertices[vk];
  if (!v?.building || v.building.type !== 'settlement' || v.building.player !== playerId) return state;
  if (!state.demolishPending || state.demolishPending.playerId !== playerId || state.demolishPending.type !== 'settlement') return state;
  const s = deepClone(state);
  s.vertices[vk] = { ...s.vertices[vk], building: null };
  s.players[playerId].settlementsLeft++;
  s.log = [...s.log, `💥 ${s.players[playerId].name} demolished their own settlement`];
  consumeDemolish(s, playerId, 'settlement');
  updateLongestRoad(s);
  checkWinner(s);
  return s;
}

export function demolishRoad(state: GameState, playerId: number, ek: string): GameState {
  const e = state.edges[ek];
  if (!e?.road || e.road.player !== playerId) return state;
  if (!state.demolishPending || state.demolishPending.playerId !== playerId || state.demolishPending.type !== 'road') return state;
  const s = deepClone(state);
  s.edges[ek] = { ...s.edges[ek], road: null };
  s.players[playerId].roadsLeft++;
  s.log = [...s.log, `💥 ${s.players[playerId].name} demolished their own road`];
  consumeDemolish(s, playerId, 'road');
  updateLongestRoad(s);
  checkWinner(s);
  return s;
}

export function bankTrade(state: GameState, playerId: number, give: ResourceType, get: ResourceType): GameState {
  if (state.phase === 'finished') return state;
  const player = state.players[playerId];
  let ratio = 4;
  if (player.ports.includes(give)) ratio = 2;
  else if (player.ports.includes('generic')) ratio = 3;
  if (player.resources[give] < ratio) return state;

  const s = deepClone(state);
  s.players[playerId].resources[give] -= ratio;
  s.players[playerId].resources[get]++;
  // Track trade stats
  if (s.stats[playerId]) s.stats[playerId].resourcesTraded[give] += ratio;
  s.log = [...s.log, `${s.players[playerId].name} traded ${ratio} ${give} for 1 ${get}`];
  return s;
}

export function playerTrade(state: GameState, fromId: number, toId: number, offer: Record<ResourceType, number>, want: Record<ResourceType, number>): GameState | null {
  if (state.phase === 'finished') return null;
  for (const r of ALL_RESOURCES) {
    if (state.players[fromId].resources[r] < (offer[r] || 0)) return null;
    if (state.players[toId].resources[r] < (want[r] || 0)) return null;
  }
  const s = deepClone(state);
  for (const r of ALL_RESOURCES) {
    s.players[fromId].resources[r] -= (offer[r] || 0);
    s.players[fromId].resources[r] += (want[r] || 0);
    s.players[toId].resources[r] += (offer[r] || 0);
    s.players[toId].resources[r] -= (want[r] || 0);
  }
  // Track trade stats
  if (s.stats[fromId]) {
    for (const r of ALL_RESOURCES) s.stats[fromId].resourcesTraded[r] += (offer[r] || 0);
  }
  if (s.stats[toId]) {
    for (const r of ALL_RESOURCES) s.stats[toId].resourcesTraded[r] += (want[r] || 0);
  }
  s.log = [...s.log, `${s.players[fromId].name} traded with ${s.players[toId].name}`];
  return s;
}

export function endTurn(state: GameState): GameState {
  if (state.phase === 'finished') return state;
  if (state.demolishPending) return state; // must finish demolishing first
  const s = deepClone(state);
  s.demolishPending = null;
  
  const gotDoubles = s.rolledDoubles;
  s.rolledDoubles = false;
  
  if (gotDoubles) {
    // Doubles: same player rolls again
    s.phase = 'roll';
    s.dice = null;
    // Keep devCardsBoughtThisTurn so cards bought on the first turn can't be played on the doubles bonus turn
    s.players.forEach(p => { p.devCardPlayedThisTurn = false; });
    s.roadBuildingLeft = 0;
    s.log = [...s.log, `${s.players[s.currentPlayer].name} rolled doubles — extra turn!`];
    if (s.turnTimerSeconds) s.turnStartedAt = Date.now();
  } else {
    const order = s.turnOrder;
    const curIdx = order.indexOf(s.currentPlayer);
    let nextIdx = (curIdx + 1) % order.length;
    while (s.players[order[nextIdx]].resigned && order[nextIdx] !== s.currentPlayer) {
      nextIdx = (nextIdx + 1) % order.length;
    }
    s.currentPlayer = order[nextIdx];
    s.phase = 'roll';
    s.dice = null;
    s.turnNumber++;
    s.players.forEach(p => { p.devCardsBoughtThisTurn = []; p.devCardPlayedThisTurn = false; });
    s.roadBuildingLeft = 0;
    s.log = [...s.log, `${s.players[s.currentPlayer].name}'s turn`];
    if (s.turnTimerSeconds) s.turnStartedAt = Date.now();
  }
  
  checkWinner(s);
  return s;
}

function calculateLongestRoad(state: GameState, playerId: number): number {
  const playerEdges = Object.values(state.edges).filter(e => e.road?.player === playerId);
  if (playerEdges.length === 0) return 0;

  const adj: Record<string, string[]> = {};
  for (const edge of playerEdges) {
    if (!adj[edge.v1]) adj[edge.v1] = [];
    if (!adj[edge.v2]) adj[edge.v2] = [];
    adj[edge.v1].push(edge.v2);
    adj[edge.v2].push(edge.v1);
  }

  let maxLen = 0;
  function dfs(vertex: string, visited: Set<string>): number {
    let max = 0;
    for (const next of (adj[vertex] || [])) {
      const ek = vertex < next ? `${vertex}|${next}` : `${next}|${vertex}`;
      if (visited.has(ek)) continue;
      const building = state.vertices[next]?.building;
      if (building && building.player !== playerId) continue;
      visited.add(ek);
      max = Math.max(max, 1 + dfs(next, visited));
      visited.delete(ek);
    }
    return max;
  }

  for (const v of Object.keys(adj)) {
    const building = state.vertices[v]?.building;
    if (building && building.player !== playerId) continue;
    maxLen = Math.max(maxLen, dfs(v, new Set()));
  }
  return maxLen;
}

function updateLongestRoad(state: GameState) {
  for (const p of state.players) {
    p.longestRoadLength = calculateLongestRoad(state, p.id);
  }

  const currentHolder = state.players.find(p => p.hasLongestRoad);

  if (currentHolder) {
    let challenger = -1, challengerLen = currentHolder.longestRoadLength;
    for (const p of state.players) {
      if (p.id === currentHolder.id) continue;
      if (p.longestRoadLength > challengerLen) { challengerLen = p.longestRoadLength; challenger = p.id; }
    }
    if (challenger !== -1) {
      for (const p of state.players) p.hasLongestRoad = p.id === challenger;
    }
    if (currentHolder.longestRoadLength < 5) {
      currentHolder.hasLongestRoad = false;
    }
  } else {
    let best = -1, bestLen = 4;
    for (const p of state.players) {
      if (p.longestRoadLength > bestLen) { bestLen = p.longestRoadLength; best = p.id; }
    }
    for (const p of state.players) p.hasLongestRoad = p.id === best;
  }
}

function updateLargestArmy(state: GameState) {
  const currentHolder = state.players.find(p => p.hasLargestArmy);

  if (currentHolder) {
    // Someone has it — only lose if another player has STRICTLY more knights
    let challenger = -1, challengerCount = currentHolder.knightsPlayed;
    for (const p of state.players) {
      if (p.id === currentHolder.id) continue;
      if (p.knightsPlayed > challengerCount) { challengerCount = p.knightsPlayed; challenger = p.id; }
    }
    if (challenger !== -1) {
      for (const p of state.players) p.hasLargestArmy = p.id === challenger;
    }
  } else {
    // No one has it — first to reach 3+ gets it
    let best = -1, bestCount = 2;
    for (const p of state.players) {
      if (p.knightsPlayed > bestCount) { bestCount = p.knightsPlayed; best = p.id; }
    }
    if (best !== -1) {
      for (const p of state.players) p.hasLargestArmy = p.id === best;
    }
  }
}

export function getVictoryPoints(state: GameState, playerId: number): number {
  const p = state.players[playerId];
  let vp = 0;
  for (const v of Object.values(state.vertices)) {
    if (v.building?.player === playerId) vp += v.building.type === 'city' ? 2 : 1;
  }
  vp += p.devCards.filter(c => c === 'victory_point').length;
  if (p.hasLongestRoad) vp += 2;
  if (p.hasLargestArmy) vp += 2;
  return vp;
}

/** VP visible to other players — excludes hidden VP dev cards */
export function getPublicVictoryPoints(state: GameState, playerId: number): number {
  const p = state.players[playerId];
  let vp = 0;
  for (const v of Object.values(state.vertices)) {
    if (v.building?.player === playerId) vp += v.building.type === 'city' ? 2 : 1;
  }
  if (p.hasLongestRoad) vp += 2;
  if (p.hasLargestArmy) vp += 2;
  return vp;
}

function checkWinner(state: GameState) {
  if ((state.phase as string) === 'finished') return;
  const activePlayers = state.players.filter(p => !p.resigned);
  if (activePlayers.length === 1) {
    state.winner = activePlayers[0].id;
    state.phase = 'finished';
    state.log = [...state.log, `🎉 ${activePlayers[0].name} wins! (last player standing)`];
    return;
  }
  for (const p of state.players) {
    if (getVictoryPoints(state, p.id) >= (state.vpTarget || 10) && p.id === state.currentPlayer) {
      state.winner = p.id;
      state.phase = 'finished';
      const vpCards = p.devCards.filter(c => c === 'victory_point').length;
      if (vpCards > 0) {
        state.log = [...state.log, `${p.name} reveals ${vpCards} hidden Victory Point card${vpCards > 1 ? 's' : ''}!`];
      }
      state.log = [...state.log, `🎉 ${p.name} wins with ${getVictoryPoints(state, p.id)} victory points!`];
    }
  }
}

export function resignPlayer(state: GameState, playerId: number): GameState {
  const s = deepClone(state);
  if ((s.phase as string) === 'finished' || s.players[playerId].resigned) return s;
  
  s.players[playerId].resigned = true;
  s.players[playerId].resignedAt = s.turnNumber;
  s.log = [...s.log, `🏳️ ${s.players[playerId].name} has resigned.`];
  
  if (s.currentPlayer === playerId) {
    s.dice = null;
    const order = s.turnOrder;
    const curIdx = order.indexOf(s.currentPlayer);
    let nextIdx = (curIdx + 1) % order.length;
    while (s.players[order[nextIdx]].resigned && order[nextIdx] !== playerId) {
      nextIdx = (nextIdx + 1) % order.length;
    }
    s.currentPlayer = order[nextIdx];
    s.phase = 'roll';
    if (s.turnTimerSeconds) {
      s.turnStartedAt = Date.now();
      s.turnTimerPausedAt = null;
    }
  }
  
  checkWinner(s);
  return s;
}
