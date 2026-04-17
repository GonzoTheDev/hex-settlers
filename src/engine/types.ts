export type TerrainType = 'forest' | 'fields' | 'pasture' | 'hills' | 'mountains' | 'desert';
export type ResourceType = 'wood' | 'wheat' | 'sheep' | 'brick' | 'ore';
export type DevCardType = 'knight' | 'road_building' | 'year_of_plenty' | 'monopoly' | 'victory_point' | 'demolish';
export type GamePhase = 'map_vote' | 'setup_settlement' | 'setup_road' | 'roll' | 'robber_discard' | 'robber_move' | 'robber_steal' | 'robber_desert_reward' | 'main' | 'finished';
export type MapSize = 'small' | 'standard' | 'large' | 'huge' | 'enormous' | 'epic' | 'mega';
export type AiDifficulty = 'easy' | 'medium' | 'hard';

export const ALL_RESOURCES: ResourceType[] = ['wood', 'wheat', 'sheep', 'brick', 'ore'];

export const TERRAIN_RESOURCE: Record<TerrainType, ResourceType | null> = {
  forest: 'wood', fields: 'wheat', pasture: 'sheep', hills: 'brick', mountains: 'ore', desert: null,
};

export const BUILD_COSTS: Record<string, Partial<Record<ResourceType, number>>> = {
  road: { wood: 1, brick: 1 },
  settlement: { wood: 1, brick: 1, wheat: 1, sheep: 1 },
  city: { wheat: 2, ore: 3 },
  dev_card: { wheat: 1, sheep: 1, ore: 1 },
};

export const PLAYER_COLORS = ['#dc2626', '#2563eb', '#16a34a', '#ea580c', '#7c3aed', '#db2777', '#0891b2', '#854d0e'];

export interface HexTile {
  q: number; r: number;
  terrain: TerrainType;
  number: number | null;
  hasRobber: boolean;
}

export interface VertexData {
  key: string;
  x: number; y: number;
  building: { player: number; type: 'settlement' | 'city' } | null;
  port: { type: 'generic' | ResourceType; ratio: number } | null;
  adjacentHexKeys: string[];
  adjacentVertexKeys: string[];
  adjacentEdgeKeys: string[];
}

export interface EdgeData {
  key: string;
  v1: string; v2: string;
  road: { player: number } | null;
  isCoast: boolean;
}

export interface PlayerState {
  id: number;
  name: string;
  color: string;
  resources: Record<ResourceType, number>;
  devCards: DevCardType[];
  knightsPlayed: number;
  hasLongestRoad: boolean;
  hasLargestArmy: boolean;
  longestRoadLength: number;
  ports: string[];
  settlementsLeft: number;
  citiesLeft: number;
  roadsLeft: number;
  devCardsBoughtThisTurn: DevCardType[];
  devCardPlayedThisTurn: boolean;
  resigned: boolean;
  resignedAt: number | null; // turnNumber when resigned, for placement ordering
}

export interface PlayerStats {
  resourcesReceived: Record<ResourceType, number>;
  resourcesDiscarded: Record<ResourceType, number>;
  resourcesTraded: Record<ResourceType, number>; // given away in trades
  resourcesStolen: number; // times stolen from others
  resourcesStolenFrom: number; // times stolen from this player
  diceRolls: number[]; // each roll total
  roadsBuilt: number;
  settlementsBuilt: number;
  citiesBuilt: number;
  devCardsBought: number;
  knightsPlayed: number;
  monopolyGains: number;
}

export function emptyPlayerStats(): PlayerStats {
  return {
    resourcesReceived: emptyResources(),
    resourcesDiscarded: emptyResources(),
    resourcesTraded: emptyResources(),
    resourcesStolen: 0,
    resourcesStolenFrom: 0,
    diceRolls: [],
    roadsBuilt: 0,
    settlementsBuilt: 0,
    citiesBuilt: 0,
    devCardsBought: 0,
    knightsPlayed: 0,
    monopolyGains: 0,
  };
}

export interface GameState {
  hexes: HexTile[];
  vertices: Record<string, VertexData>;
  edges: Record<string, EdgeData>;
  players: PlayerState[];
  currentPlayer: number;
  phase: GamePhase;
  setupRound: number;
  setupIndex: number;
  setupPlacedVertex: string | null;
  dice: [number, number] | null;
  devCardDeck: DevCardType[];
  robberHex: string;
  turnNumber: number;
  winner: number | null;
  log: string[];
  pendingDiscards: number[];
  stealTargets: number[];
  roadBuildingLeft: number;
  hexSize: number;
  turnTimerSeconds: number | null;
  turnStartedAt: number | null;
  turnTimerPausedAt: number | null;
  rolledDoubles: boolean;
  mapSize: MapSize;
  mapVotes: Record<number, 'keep' | 'reroll'>;
  mapVoteComplete: boolean;
  turnOrder: number[];
  vpTarget: number;
  hideNumbers: boolean;
  sixSevenMode: boolean;
  stats: PlayerStats[];
  cancelVote: { active: boolean; votes: Record<number, boolean>; initiator: number; initiationsUsed: Record<number, number>; startedAt: number } | null;
  demolishPending: { playerId: number; type: 'city' | 'settlement' | 'road'; left: number } | null;
  pieceLimits: { settlements: number; cities: number; roads: number };
}

export function emptyResources(): Record<ResourceType, number> {
  return { wood: 0, wheat: 0, sheep: 0, brick: 0, ore: 0 };
}

export function totalResources(r: Record<ResourceType, number>): number {
  return Object.values(r).reduce((s, v) => s + v, 0);
}

export function canAfford(resources: Record<ResourceType, number>, cost: Partial<Record<ResourceType, number>>): boolean {
  return ALL_RESOURCES.every(r => (resources[r] || 0) >= (cost[r] || 0));
}

export function subtractResources(resources: Record<ResourceType, number>, cost: Partial<Record<ResourceType, number>>): Record<ResourceType, number> {
  const result = { ...resources };
  for (const r of ALL_RESOURCES) result[r] -= (cost[r] || 0);
  return result;
}
