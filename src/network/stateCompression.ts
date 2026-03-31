import type { GameState, VertexData, EdgeData } from '@/engine/types';

/**
 * A compressed game state that strips static topology data from vertices/edges.
 * Vertices only keep building/road info. Edges only keep road info.
 * The client reconstructs the full state by merging with cached static data.
 */
export interface CompressedVertexData {
  building: VertexData['building'];
  port: VertexData['port'];
}

export interface CompressedEdgeData {
  road: EdgeData['road'];
}

export interface CompressedGameState extends Omit<GameState, 'vertices' | 'edges'> {
  vertices: Record<string, CompressedVertexData>;
  edges: Record<string, CompressedEdgeData>;
  _compressed: true;
}

/** Strip static topology (coordinates, adjacency lists) from state for broadcasting */
export function compressState(state: GameState): CompressedGameState {
  const vertices: Record<string, CompressedVertexData> = {};
  for (const [key, v] of Object.entries(state.vertices)) {
    vertices[key] = { building: v.building, port: v.port };
  }

  const edges: Record<string, CompressedEdgeData> = {};
  for (const [key, e] of Object.entries(state.edges)) {
    edges[key] = { road: e.road };
  }

  // Shallow copy everything except vertices/edges
  return {
    ...state,
    vertices,
    edges,
    _compressed: true,
  } as CompressedGameState;
}

/** Reconstruct full state by merging compressed dynamic data onto cached static topology */
export function decompressState(
  compressed: CompressedGameState,
  cachedState: GameState
): GameState {
  const vertices: Record<string, VertexData> = {};
  for (const [key, cached] of Object.entries(cachedState.vertices)) {
    const dynamic = compressed.vertices[key];
    vertices[key] = dynamic
      ? { ...cached, building: dynamic.building, port: dynamic.port }
      : cached;
  }

  const edges: Record<string, EdgeData> = {};
  for (const [key, cached] of Object.entries(cachedState.edges)) {
    const dynamic = compressed.edges[key];
    edges[key] = dynamic
      ? { ...cached, road: dynamic.road }
      : cached;
  }

  const { _compressed, ...rest } = compressed;
  return {
    ...rest,
    vertices,
    edges,
  } as GameState;
}

/** Check if a state object is compressed */
export function isCompressed(data: unknown): data is CompressedGameState {
  return !!(data && typeof data === 'object' && '_compressed' in data);
}
