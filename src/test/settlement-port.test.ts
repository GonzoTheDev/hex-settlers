import { describe, it, expect } from 'vitest';
import { createGame, getValidSettlementVertices } from '../engine/game';

describe('settlement at shared port vertex', () => {
  it('should allow building at a vertex where both players have roads', () => {
    const state = createGame(['Alice', 'Bob']);
    
    // Find a vertex that has exactly 2 adjacent edges 
    // Simulate: both players have roads to the same vertex, no buildings nearby
    const vertices = Object.values(state.vertices);
    
    // Pick a vertex with no building and no adjacent buildings
    const candidate = vertices.find(v => 
      !v.building && 
      v.adjacentVertexKeys.every(ak => !state.vertices[ak]?.building) &&
      v.adjacentEdgeKeys.length >= 2
    );
    
    expect(candidate).toBeDefined();
    if (!candidate) return;
    
    // Place roads from both players to this vertex
    const edge1Key = candidate.adjacentEdgeKeys[0];
    const edge2Key = candidate.adjacentEdgeKeys[1];
    
    state.edges[edge1Key] = { ...state.edges[edge1Key], road: { player: 0 } };
    state.edges[edge2Key] = { ...state.edges[edge2Key], road: { player: 1 } };
    
    // Both players should be able to build here
    const validForP0 = getValidSettlementVertices(state, 0);
    const validForP1 = getValidSettlementVertices(state, 1);
    
    expect(validForP0).toContain(candidate.key);
    expect(validForP1).toContain(candidate.key);
  });
});
