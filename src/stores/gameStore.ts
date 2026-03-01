import { create } from 'zustand';
import type { GameState, ResourceType, DevCardType } from '../engine/types';
import * as Engine from '../engine/game';

type Mode = 'none' | 'setup_settlement' | 'setup_road' | 'place_road' | 'place_settlement' | 'place_city' | 'move_robber' | 'road_building';

interface GameStore {
  state: GameState | null;
  mode: Mode;
  validTargets: string[];
  startGame: (names: string[]) => void;
  onVertexClick: (key: string) => void;
  onEdgeClick: (key: string) => void;
  onHexClick: (key: string) => void;
  rollDice: () => void;
  endTurn: () => void;
  enterBuildRoad: () => void;
  enterBuildSettlement: () => void;
  enterBuildCity: () => void;
  cancelMode: () => void;
  buyDevCard: () => void;
  playDevCard: (card: DevCardType, params?: Record<string, unknown>) => void;
  bankTrade: (give: ResourceType, get: ResourceType) => void;
  submitDiscard: (playerId: number, cards: Record<ResourceType, number>) => void;
  selectStealTarget: (playerId: number) => void;
}

export const useGameStore = create<GameStore>()((set, get) => ({
  state: null, mode: 'none', validTargets: [],

  startGame: (names) => {
    const state = Engine.createGame(names);
    set({ state, mode: 'setup_settlement', validTargets: Engine.getValidSetupVertices(state) });
  },

  onVertexClick: (key) => {
    const { state, mode, validTargets } = get();
    if (!state || !validTargets.includes(key)) return;

    if (mode === 'setup_settlement') {
      const ns = Engine.placeSetupSettlement(state, key);
      set({ state: ns, mode: 'setup_road', validTargets: Engine.getValidSetupEdges(ns, key) });
    } else if (mode === 'place_settlement') {
      set({ state: Engine.buildSettlement(state, state.currentPlayer, key), mode: 'none', validTargets: [] });
    } else if (mode === 'place_city') {
      set({ state: Engine.buildCity(state, state.currentPlayer, key), mode: 'none', validTargets: [] });
    }
  },

  onEdgeClick: (key) => {
    const { state, mode, validTargets } = get();
    if (!state || !validTargets.includes(key)) return;

    if (mode === 'setup_road') {
      const ns = Engine.placeSetupRoad(state, key);
      if (ns.phase === 'setup_settlement') {
        set({ state: ns, mode: 'setup_settlement', validTargets: Engine.getValidSetupVertices(ns) });
      } else {
        set({ state: ns, mode: 'none', validTargets: [] });
      }
    } else if (mode === 'place_road' || mode === 'road_building') {
      const free = mode === 'road_building';
      const ns = Engine.buildRoad(state, state.currentPlayer, key, free);
      if (ns.roadBuildingLeft > 0) {
        set({ state: ns, mode: 'road_building', validTargets: Engine.getValidRoadEdges(ns, ns.currentPlayer) });
      } else {
        set({ state: ns, mode: 'none', validTargets: [] });
      }
    }
  },

  onHexClick: (key) => {
    const { state, mode } = get();
    if (!state || mode !== 'move_robber') return;
    if (key === state.robberHex) return;
    const ns = Engine.moveRobber(state, key);
    set({ state: ns, mode: 'none', validTargets: [] });
  },

  rollDice: () => {
    const { state } = get();
    if (!state || state.phase !== 'roll') return;
    const ns = Engine.rollDice(state);
    set({ state: ns, mode: ns.phase === 'robber_move' ? 'move_robber' : 'none', validTargets: [] });
  },

  endTurn: () => {
    const { state } = get();
    if (!state || state.phase !== 'main') return;
    set({ state: Engine.endTurn(state), mode: 'none', validTargets: [] });
  },

  enterBuildRoad: () => {
    const { state } = get();
    if (!state) return;
    set({ mode: 'place_road', validTargets: Engine.getValidRoadEdges(state, state.currentPlayer) });
  },

  enterBuildSettlement: () => {
    const { state } = get();
    if (!state) return;
    set({ mode: 'place_settlement', validTargets: Engine.getValidSettlementVertices(state, state.currentPlayer) });
  },

  enterBuildCity: () => {
    const { state } = get();
    if (!state) return;
    set({ mode: 'place_city', validTargets: Engine.getValidCityVertices(state, state.currentPlayer) });
  },

  cancelMode: () => set({ mode: 'none', validTargets: [] }),

  buyDevCard: () => {
    const { state } = get();
    if (!state) return;
    set({ state: Engine.buyDevCard(state, state.currentPlayer) });
  },

  playDevCard: (card, params) => {
    const { state } = get();
    if (!state) return;
    if (card === 'knight') {
      set({ state: Engine.playKnight(state, state.currentPlayer), mode: 'move_robber', validTargets: [] });
    } else if (card === 'road_building') {
      const ns = Engine.playRoadBuilding(state, state.currentPlayer);
      set({ state: ns, mode: 'road_building', validTargets: Engine.getValidRoadEdges(ns, ns.currentPlayer) });
    } else if (card === 'year_of_plenty' && params?.r1 && params?.r2) {
      set({ state: Engine.playYearOfPlenty(state, state.currentPlayer, params.r1 as ResourceType, params.r2 as ResourceType) });
    } else if (card === 'monopoly' && params?.resource) {
      set({ state: Engine.playMonopoly(state, state.currentPlayer, params.resource as ResourceType) });
    }
  },

  bankTrade: (give, recv) => {
    const { state } = get();
    if (!state) return;
    set({ state: Engine.bankTrade(state, state.currentPlayer, give, recv) });
  },

  submitDiscard: (playerId, cards) => {
    const { state } = get();
    if (!state) return;
    const ns = Engine.discardHalf(state, playerId, cards);
    set({ state: ns, mode: ns.phase === 'robber_move' ? 'move_robber' : 'none', validTargets: [] });
  },

  selectStealTarget: (playerId) => {
    const { state } = get();
    if (!state) return;
    set({ state: Engine.stealFromPlayer(state, playerId), mode: 'none', validTargets: [] });
  },
}));
