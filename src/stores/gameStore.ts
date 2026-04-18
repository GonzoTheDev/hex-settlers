import { create } from 'zustand';
import type { GameState, ResourceType, DevCardType, MapSize, AiDifficulty, PlayerState } from '../engine/types';
import { PLAYER_COLORS } from '../engine/types';
import * as Engine from '../engine/game';
import { aiStep, getAiDelay, getAiName } from '../engine/ai';
import { GameSession, generateCode } from '../network/session';
import { playPing, resetPingNotes } from '../lib/sounds';
import { checkBan, trackGameCreated, trackPlayerJoined, updateGameStatus } from '../lib/adminTracking';
import { getVictoryPoints } from '../engine/game';
import { compressState, decompressState, isCompressed } from '../network/stateCompression';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

async function updateEloAfterGame(state: GameState, playerAuthIds: Record<number, string>): Promise<Record<string, number> | undefined> {
  // Build placement list: winner is 1st, then rank others by VP descending
  const winnerId = state.winner;
  console.log('[Elo] updateEloAfterGame called. winnerId:', winnerId, 'playerAuthIds:', playerAuthIds);
  if (winnerId === null || winnerId === undefined) return undefined;

  // Tiebreaker helper: buildings placed first, then total resources collected
  const limits = state.pieceLimits ?? { settlements: 5, cities: 4, roads: 15 };
  const tieScore = (p: PlayerState): number => {
    const buildings = ((limits.settlements - p.settlementsLeft) * 1) + ((limits.cities - p.citiesLeft) * 2) + (limits.roads - p.roadsLeft);
    const totalResCollected = state.stats && state.stats[p.id]
      ? (Object.values(state.stats[p.id].resourcesReceived) as number[]).reduce((s, v) => s + v, 0)
      : (Object.values(p.resources) as number[]).reduce((s, v) => s + v, 0);
    return buildings * 10000 + totalResCollected; // buildings first, resources collected as secondary
  };

  // Order: winner first, then active players by VP desc + tiebreakers, then resigned by resignation order
  const sorted = [...state.players].sort((a, b) => {
    if (a.id === winnerId) return -1;
    if (b.id === winnerId) return 1;
    if (a.resigned !== b.resigned) return a.resigned ? 1 : -1;
    // Both resigned: later resignation = better placement (lower resignedAt = resigned first = last place)
    if (a.resigned && b.resigned) return (b.resignedAt ?? 0) - (a.resignedAt ?? 0);
    const vpDiff = getVictoryPoints(state, b.id) - getVictoryPoints(state, a.id);
    if (vpDiff !== 0) return vpDiff;
    // Tiebreaker: total resources, then buildings
    return tieScore(b) - tieScore(a);
  });

  // Assign placements — tied players (same VP + tiebreaker score) share placement
  const players: { userId: string; placement: number }[] = [];
  let winnerUserId: string | null = null;

  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    const authId = playerAuthIds[p.id];
    console.log('[Elo] Player', p.id, p.name, '-> authId:', authId);
    if (!authId) continue; // Skip players without auth (not signed in)
    if (p.id === winnerId) winnerUserId = authId;

    // Determine placement: share with previous if same VP + tiebreaker + same resigned status
    let myPlacement = i + 1;
    if (i > 0 && p.id !== winnerId) {
      const prev = sorted[i - 1];
      const sameResigned = p.resigned === prev.resigned;
      const sameVP = !p.resigned && !prev.resigned && getVictoryPoints(state, p.id) === getVictoryPoints(state, prev.id);
      const sameTie = sameVP && tieScore(p) === tieScore(prev);
      const sameResignOrder = p.resigned && prev.resigned && p.resignedAt === prev.resignedAt;
      if (sameResigned && (sameTie || sameResignOrder)) {
        // Find the placement of the previous player in our list
        const prevAuth = playerAuthIds[prev.id];
        const prevEntry = players.find(e => e.userId === prevAuth);
        if (prevEntry) myPlacement = prevEntry.placement;
      }
    }

    players.push({ userId: authId, placement: myPlacement });
  }

  console.log('[Elo] Final players list:', players, 'winnerUserId:', winnerUserId);
  if (players.length < 1 || !winnerUserId) return;

  // If only 1 authenticated player (e.g. vs AI), update their stats directly
  if (players.length === 1) {
    console.log('[Elo] Solo authenticated player vs AI - updating stats directly');
    const { supabase } = await import('@/integrations/supabase/client');
    const userId = players[0].userId;
    const isWinner = userId === winnerUserId;
    const { data: profile } = await supabase
      .from('profiles')
      .select('elo, games_played, games_won, losses')
      .eq('id', userId)
      .single();
    if (!profile) { console.warn('[Elo] Profile not found for', userId); return; }
    
    // Small Elo change for AI games (reduced K-factor)
    const eloChange = isWinner ? 8 : -8;
    const newElo = Math.max(0, profile.elo + eloChange);
    const { error } = await supabase
      .from('profiles')
      .update({
        elo: newElo,
        games_played: profile.games_played + 1,
        games_won: profile.games_won + (isWinner ? 1 : 0),
        losses: profile.losses + (isWinner ? 0 : 1),
      })
      .eq('id', userId);
    console.log('[Elo] Solo update result:', error ? error : `elo ${profile.elo} -> ${newElo}`);

    // Record game history
    await supabase.from('game_history').insert({
      user_id: userId,
      placement: players[0].placement,
      player_count: sorted.length,
      elo_before: profile.elo,
      elo_after: newElo,
      elo_change: eloChange,
      is_winner: isWinner,
      map_size: state.mapSize || null,
    } as any);

    return { [userId]: eloChange };
  }

  try {
    console.log('[Elo] Calling update-elo edge function with:', JSON.stringify({ players, winnerUserId }));
    const res = await fetch(`${SUPABASE_URL}/functions/v1/update-elo`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`,
      },
      body: JSON.stringify({ players, winnerUserId, mapSize: state.mapSize }),
    });
    const result = await res.json();
    console.log('[Elo] update-elo response:', res.status, result);
    if (result.eloChanges) return result.eloChanges as Record<string, number>;
  } catch (e) {
    console.warn('[Elo] Elo update failed:', e);
  }
  return undefined;
}

type Mode = 'none' | 'setup_settlement' | 'setup_road' | 'place_road' | 'place_settlement' | 'place_city' | 'move_robber' | 'road_building';

interface LobbyPlayer { name: string; color: string; clientId?: string; isAi?: boolean; aiDifficulty?: AiDifficulty }

interface TradeOffer {
  fromPlayer: number;
  offer: Record<ResourceType, number>;
  want: Record<ResourceType, number>;
}

export interface Ping {
  id: number;
  x: number;
  y: number;
  color: string;
}

interface GameStore {
  state: GameState | null;
  mode: Mode;
  validTargets: string[];
  pendingPlacement: string | null;
  networkMode: 'local' | 'host' | 'client';
  session: GameSession | null;
  localPlayerId: number;
  roomCode: string | null;
  lobbyPlayers: LobbyPlayer[];
  clientId: string | null;
  awaitingReconnect: boolean;
  tradeOffer: TradeOffer | null;
  turnTimerSeconds: number | null;
  mapSize: MapSize;
  vpTarget: number;
  lobbyError: string | null;
  pings: Ping[];
  gameSessionId: string | null;
  isSpectator: boolean;
  isRanked: boolean;
  playerAuthIds: Record<number, string>;
  hideNumbers: boolean;
  sixSevenMode: boolean;
  pieceLimits: { settlements: number; cities: number; roads: number };
  eloChanges: Record<string, number> | null; // authId -> elo delta
  aiPlayers: Record<number, AiDifficulty>; // playerIndex -> difficulty
  addAiPlayer: (difficulty: AiDifficulty) => void;
  removeAiPlayer: (index: number) => void;
  setAiPlayerName: (index: number, name: string) => void;
  setIsRanked: (ranked: boolean) => void;
  setPlayerAuthId: (playerIndex: number, authId: string) => void;
  startGame: (names: string[], colors?: string[], timerSeconds?: number | null, mapSize?: MapSize) => void;
  createRoom: (hostName: string, opts?: { isPublic?: boolean; isRanked?: boolean; lobbyName?: string }) => Promise<void>;
  joinRoom: (code: string, playerName: string, authId?: string) => Promise<void>;
  startNetworkGame: () => void;
  leaveRoom: () => void;
  kickPlayer: (index: number) => void;
  setLobbyTimerSeconds: (seconds: number | null) => void;
  setLobbyPlayerColor: (playerIndex: number, color: string) => void;
  setMapSize: (size: MapSize) => void;
  setVpTarget: (vp: number) => void;
  setPieceLimits: (limits: { settlements: number; cities: number; roads: number }) => void;
  onVertexClick: (key: string) => void;
  onEdgeClick: (key: string) => void;
  onHexClick: (key: string, fromHexKey?: string) => void;
  confirmPlacement: () => void;
  claimDesertReward: (resource: ResourceType) => void;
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
  proposeTrade: (offer: Record<ResourceType, number>, want: Record<ResourceType, number>) => void;
  acceptTrade: (acceptingPlayerId: number) => void;
  rejectTrade: () => void;
  resign: () => void;
  voteMap: (vote: 'keep' | 'reroll') => void;
  
  setHideNumbers: (hide: boolean) => void;
  setSixSevenMode: (enabled: boolean) => void;
  addPing: (x: number, y: number) => void;
  startCancelVote: () => void;
  voteCancelGame: (approve: boolean) => void;
  spectateRoom: (code: string) => Promise<void>;
}

  let pingTimestamps: number[] = [];
  let pingCooldownUntil = 0;
  let aiTimeout: ReturnType<typeof setTimeout> | null = null;
  const _finalStateSaved = new Set<string>();

  // These will be set inside the store closure
  let _scheduleAiTurn: () => void = () => {};

  export const useGameStore = create<GameStore>()((set, get) => {
  const broadcastCompressed = () => {
    const { session, networkMode, state } = get();
    if (networkMode === 'host' && session && state) {
      session.send('state_update', compressState(state));
    }
  };

  const deriveMode = (state: GameState, pid: number): { mode: Mode; validTargets: string[] } => {
    if (state.phase === 'finished') return { mode: 'none', validTargets: [] };
    if (state.phase === 'map_vote') return { mode: 'none', validTargets: [] };
    if (state.currentPlayer !== pid && state.phase !== 'robber_discard') {
      return { mode: 'none', validTargets: [] };
    }
    switch (state.phase) {
      case 'setup_settlement':
        return { mode: 'setup_settlement', validTargets: Engine.getValidSetupVertices(state) };
      case 'setup_road':
        return { mode: 'setup_road', validTargets: state.setupPlacedVertex ? Engine.getValidSetupEdges(state, state.setupPlacedVertex) : [] };
      case 'robber_move':
        return { mode: 'move_robber', validTargets: [] };
      default:
        if (state.roadBuildingLeft > 0 && state.currentPlayer === pid) {
          return { mode: 'road_building', validTargets: Engine.getValidRoadEdges(state, pid) };
        }
        return { mode: 'none', validTargets: [] };
    }
  };

  const deriveModeForLocal = (state: GameState): { mode: Mode; validTargets: string[] } => {
    return deriveMode(state, state.currentPlayer);
  };

  const handleFinishedGame = (state: GameState) => {
    if (state.phase !== 'finished') return;

    const gsId = get().gameSessionId;
    const aiCount = Object.keys(get().aiPlayers).length;
    const winnerName = state.winner !== undefined && state.winner !== null ? state.players[state.winner]?.name : undefined;
    if (gsId) {
      // Avoid double-saving the snapshot if checkWinner triggers handleFinishedGame multiple times.
      if (!_finalStateSaved.has(gsId)) {
        _finalStateSaved.add(gsId);
        updateGameStatus(gsId, 'finished', { winnerName, aiPlayerCount: aiCount });
        // Persist compressed final state so admins can review stats after everyone leaves.
        try {
          const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
          const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
          const payload = JSON.stringify({ game_session_id: gsId, final_state: compressState(state) });
          console.log('[FinalState] Saving snapshot for game', gsId, 'payload bytes:', payload.length);
          fetch(`${SUPABASE_URL}/functions/v1/admin?action=save_final_state`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY },
            body: payload,
            keepalive: true,
          })
            .then(r => r.json().then(j => console.log('[FinalState] Save result:', r.status, j)))
            .catch(e => console.warn('[FinalState] save_final_state failed:', e));
        } catch (e) {
          console.warn('[FinalState] save_final_state error:', e);
        }
      }
    } else {
      console.warn('[FinalState] No gameSessionId — snapshot not saved.');
    }

    const { isRanked, playerAuthIds } = get();
    // Only count ranked games that completed setup + one full round of turns
    const minTurns = state.players.length;
    const isValidGame = state.turnNumber > minTurns;
    console.log('[Elo] Host: Game finished. isRanked:', isRanked, 'winner:', state.winner, 'turnNumber:', state.turnNumber, 'minTurns:', minTurns, 'isValidGame:', isValidGame, 'playerAuthIds:', playerAuthIds);
    if (isRanked && isValidGame && state.winner !== null && state.winner !== undefined) {
      get().session?.send('elo_update_info', { playerAuthIds, isRanked });
      updateEloAfterGame(state, playerAuthIds).then(changes => {
        if (changes) {
          set({ eloChanges: changes });
          // Broadcast elo changes to clients
          get().session?.send('elo_changes', changes);
        }
      });
    } else if (isRanked && !isValidGame) {
      console.log('[Elo] Game cancelled — too few turns, no Elo changes applied');
    }
  };

  const scheduleAiTurn = () => {
    if (aiTimeout) { clearTimeout(aiTimeout); aiTimeout = null; }
    const { state, aiPlayers, networkMode } = get();
    if (!state || state.phase === 'finished') return;
    if (networkMode !== 'host' && networkMode !== 'local') return;

    const currentPid = state.currentPlayer;
    const difficulty = aiPlayers[currentPid];

    // AI discards during robber_discard — handle ALL pending AI discards
    if (state.phase === 'robber_discard') {
      const aiDiscarder = state.pendingDiscards.find(id => aiPlayers[id] !== undefined);
      if (aiDiscarder !== undefined) {
        const diff = aiPlayers[aiDiscarder];
        aiTimeout = setTimeout(() => {
          const s = get().state;
          if (!s || s.phase !== 'robber_discard') return;
          // Make sure this AI player is still in pendingDiscards
          if (!s.pendingDiscards.includes(aiDiscarder)) { scheduleAiTurn(); return; }
          // Directly perform the discard for this specific AI player (not state.currentPlayer)
          const player = s.players[aiDiscarder];
          const total = Object.values(player.resources).reduce((a, b) => a + b, 0);
          const needed = Math.floor(total / 2);
          const cards: Record<string, number> = { wood: 0, wheat: 0, sheep: 0, brick: 0, ore: 0 };
          let remaining = needed;
          const sorted = (['wood', 'wheat', 'sheep', 'brick', 'ore'] as const)
            .map(r => ({ r, count: player.resources[r] }))
            .sort((a, b) => b.count - a.count);
          for (const { r, count } of sorted) {
            if (remaining <= 0) break;
            const d = Math.min(count, remaining);
            cards[r] = d;
            remaining -= d;
          }
          const ns = Engine.discardHalf(s, aiDiscarder, cards as never);
          if (ns) applyAiState(ns);
        }, getAiDelay(diff));
        return;
      }
    }

    // AI does NOT vote during map_vote — they auto-vote via engine
    // So skip scheduling for vote phases entirely

    if (state.phase === 'map_vote') return;
    if (difficulty === undefined) return;

    aiTimeout = setTimeout(() => {
      const s = get().state;
      if (!s || s.phase === 'finished') return;
      const ns = aiStep(s, difficulty);
      if (ns) applyAiState(ns);
    }, getAiDelay(difficulty));
  };

  const applyAiState = (ns: GameState) => {
    const { networkMode, localPlayerId, session } = get();
    const pid = networkMode === 'local' ? ns.currentPlayer : localPlayerId;
    const dm = networkMode === 'local'
      ? deriveMode(ns, ns.currentPlayer)
      : deriveMode(ns, pid);
    set({ state: ns, ...dm });
    if (session && networkMode === 'host') {
      session.send('state_update', compressState(ns));
    }
    handleFinishedGame(ns);
    scheduleAiTurn();
  };

  _scheduleAiTurn = scheduleAiTurn;

  /* eslint-disable @typescript-eslint/no-explicit-any */
  const handleIntent = (intent: any) => {
    const { state } = get();
    if (!state || state.phase === 'finished') return;
    const pid = intent.playerId as number;
    let ns: GameState | null = null;

    switch (intent.action) {
      case 'voteMap':
        ns = Engine.voteMap(state, pid, intent.vote, new Set(Object.keys(get().aiPlayers).map(Number)));
        break;
      case 'rollDice':
        if (state.currentPlayer === pid && state.phase === 'roll') ns = Engine.rollDice(state);
        break;
      case 'placeSetupSettlement':
        if (state.currentPlayer === pid) ns = Engine.placeSetupSettlement(state, intent.key);
        break;
      case 'placeSetupRoad':
        if (state.currentPlayer === pid) ns = Engine.placeSetupRoad(state, intent.key);
        break;
      case 'buildRoad': ns = Engine.buildRoad(state, pid, intent.key, !!intent.free); break;
      case 'buildSettlement': ns = Engine.buildSettlement(state, pid, intent.key); break;
      case 'buildCity': ns = Engine.buildCity(state, pid, intent.key); break;
      case 'buyDevCard': ns = Engine.buyDevCard(state, pid); break;
      case 'playKnight': ns = Engine.playKnight(state, pid); break;
      case 'playRoadBuilding': ns = Engine.playRoadBuilding(state, pid); break;
      case 'playYearOfPlenty': ns = Engine.playYearOfPlenty(state, pid, intent.r1, intent.r2); break;
      case 'playMonopoly': ns = Engine.playMonopoly(state, pid, intent.resource); break;
      case 'bankTrade': ns = Engine.bankTrade(state, pid, intent.give, intent.recv); break;
      case 'endTurn': if (state.currentPlayer === pid && (state.phase === 'main' || state.phase === 'roll')) {
        let cur = state;
        if (cur.phase === 'roll') {
          cur = Engine.rollDice(cur);
          if (cur.phase !== 'main') { ns = cur; break; }
        }
        ns = Engine.endTurn(cur);
      } break;
      case 'moveRobber': ns = Engine.moveRobber(state, intent.hexKey, intent.fromHexKey); break;
      case 'claimDesertReward': ns = Engine.claimDesertReward(state, pid, intent.resource); break;
      case 'submitDiscard': ns = Engine.discardHalf(state, pid, intent.cards); break;
      case 'selectStealTarget': ns = Engine.stealFromPlayer(state, intent.targetId); break;
      case 'resign': ns = Engine.resignPlayer(state, pid); break;
      case 'startCancelVote': {
        const used = state.cancelVote?.initiationsUsed ?? {};
        if ((used[pid] ?? 0) >= 2 || state.cancelVote?.active) return;
        const cvVotes: Record<number, boolean> = { [pid]: true };
        // AI bots auto-vote yes
        const aiP = get().aiPlayers;
        for (const [idStr] of Object.entries(aiP)) {
          const aiId = Number(idStr);
          if (!state.players[aiId]?.resigned) cvVotes[aiId] = true;
        }
        ns = { ...state, cancelVote: { active: true, votes: cvVotes, initiator: pid, initiationsUsed: { ...used, [pid]: (used[pid] ?? 0) + 1 }, startedAt: Date.now() } };
        ns.log = [...ns.log, `🗳️ ${state.players[pid].name} started a cancel vote`];
        // Check if already passes
        const cvActives = ns.players.filter((p: any) => !p.resigned);
        const cvNeed = Math.ceil(cvActives.length * 0.6);
        const cvYes = Object.values(ns.cancelVote!.votes).filter((v: any) => v).length;
        if (cvYes >= cvNeed) {
          ns.phase = 'finished' as any;
          ns.winner = null;
          ns.log = [...ns.log, '🗳️ Vote passed — game cancelled. No Elo changes.'];
          ns.cancelVote = { ...ns.cancelVote!, active: false };
        }
        break;
      }
      case 'voteCancelGame': {
        if (!state.cancelVote?.active || pid in state.cancelVote.votes) return;
        ns = { ...state, cancelVote: { ...state.cancelVote, votes: { ...state.cancelVote.votes, [pid]: intent.approve } } };
        const actives = ns.players.filter((p: any) => !p.resigned);
        const total = actives.length;
        const need = Math.ceil(total * 0.6);
        const yes = Object.values(ns.cancelVote!.votes).filter((v: any) => v).length;
        const no = Object.values(ns.cancelVote!.votes).filter((v: any) => !v).length;
        const maxYes = yes + (total - Object.keys(ns.cancelVote!.votes).length);
        if (yes >= need) {
          ns.phase = 'finished' as any;
          ns.winner = null;
          ns.log = [...ns.log, '🗳️ Vote passed — game cancelled. No Elo changes.'];
          ns.cancelVote = { ...ns.cancelVote!, active: false };
        } else if (no > total - need || maxYes < need) {
          ns.log = [...ns.log, '🗳️ Cancel vote failed — game continues.'];
          ns.cancelVote = { ...ns.cancelVote!, active: false };
        }
        break;
      }
      case 'proposeTrade': {
        const offer: TradeOffer = { fromPlayer: pid, offer: intent.offer, want: intent.want };
        set({ tradeOffer: offer });
        get().session?.send('trade_offer', offer);
        return;
      }
      case 'acceptTrade': {
        const trade = get().tradeOffer;
        if (!trade) return;
        ns = Engine.playerTrade(state, trade.fromPlayer, intent.acceptingPlayerId, trade.offer, trade.want);
        if (ns) {
          set({ tradeOffer: null });
          get().session?.send('trade_clear', {});
        }
        break;
      }
      case 'rejectTrade': {
        set({ tradeOffer: null });
        get().session?.send('trade_clear', {});
        return;
      }
    }

    if (ns) {
      const dm = deriveMode(ns, get().localPlayerId);
      set({ state: ns, ...dm });
      get().session?.send('state_update', compressState(ns));
      handleFinishedGame(ns);
      scheduleAiTurn();
    }
  };

  const handleMessage = (type: string, data: any) => {
    const store = get();

    if (store.networkMode === 'host') {
      if (type === 'join_request') {
        const existingIndex = store.lobbyPlayers.findIndex(p => p.name === data.name);
        
        if (store.state) {
          const playerIndex = store.state.players.findIndex(p => p.name === data.name);
          if (playerIndex === -1) {
            store.session?.send('join_error', { clientId: data.clientId, error: 'No player with that name in this game' });
            return;
          }
          const updatedLobby = store.lobbyPlayers.map((p, i) => 
            i === playerIndex ? { ...p, clientId: data.clientId } : p
          );
          set({ lobbyPlayers: updatedLobby });
          store.session?.send('reconnect', { clientId: data.clientId, playerIndex, state: store.state });
          // Share gameSessionId so reconnecting client can mark game finished if it ends up last to leave.
          const gsId = get().gameSessionId;
          if (gsId) store.session?.send('game_session_id', { gameSessionId: gsId });
          return;
        }
        
        if (existingIndex >= 0) {
          // Check if this is a reconnect (same clientId) or duplicate name
          const existing = store.lobbyPlayers[existingIndex];
          if (existing.clientId && existing.clientId !== data.clientId) {
            // Different client trying to use same name
            store.session?.send('join_error', { clientId: data.clientId, error: 'A player with that name is already in the lobby' });
            return;
          }
          const players = store.lobbyPlayers.map((p, i) =>
            i === existingIndex ? { ...p, clientId: data.clientId } : p
          );
          set({ lobbyPlayers: players });
          // Track auth ID for ranked Elo
          if (data.authId) {
            set(s => ({ playerAuthIds: { ...s.playerAuthIds, [existingIndex]: data.authId } }));
          }
          store.session?.send('lobby_update', players);
           store.session?.send('lobby_timer', { seconds: get().turnTimerSeconds });
           store.session?.send('lobby_map_size', { mapSize: get().mapSize });
           store.session?.send('lobby_vp_target', { vpTarget: get().vpTarget });
           store.session?.send('lobby_hide_numbers', { hideNumbers: get().hideNumbers });
           store.session?.send('lobby_six_seven', { sixSevenMode: get().sixSevenMode });
           store.session?.send('lobby_piece_limits', { pieceLimits: get().pieceLimits });
           { const gsId = get().gameSessionId; if (gsId) store.session?.send('game_session_id', { gameSessionId: gsId }); }
        } else {
          if (store.lobbyPlayers.length >= 8) return;
          // Reject guests from ranked lobbies
          if (get().isRanked && !data.authId) {
            store.session?.send('join_error', { clientId: data.clientId, error: 'Ranked lobbies require a signed-in account' });
            return;
          }
          // Check if name matches host
          if (store.lobbyPlayers[0]?.name === data.name) {
            store.session?.send('join_error', { clientId: data.clientId, error: 'A player with that name is already in the lobby' });
            return;
          }
          const newIndex = store.lobbyPlayers.length;
          const players = [...store.lobbyPlayers, { name: data.name, color: PLAYER_COLORS[newIndex], clientId: data.clientId }];
          set({ lobbyPlayers: players });
          // Track auth ID for ranked Elo
          if (data.authId) {
            set(s => ({ playerAuthIds: { ...s.playerAuthIds, [newIndex]: data.authId } }));
          }
          store.session?.send('lobby_update', players);
          store.session?.send('lobby_timer', { seconds: get().turnTimerSeconds });
          store.session?.send('lobby_map_size', { mapSize: get().mapSize });
          store.session?.send('lobby_vp_target', { vpTarget: get().vpTarget });
          store.session?.send('lobby_hide_numbers', { hideNumbers: get().hideNumbers });
          store.session?.send('lobby_six_seven', { sixSevenMode: get().sixSevenMode });
          store.session?.send('lobby_piece_limits', { pieceLimits: get().pieceLimits });
          { const gsId = get().gameSessionId; if (gsId) store.session?.send('game_session_id', { gameSessionId: gsId }); }
        }
      } else if (type === 'lobby_color_change') {
        const { playerIndex, color } = data;
        // Validate color isn't already taken by another player
        const isTaken = store.lobbyPlayers.some((p, i) => i !== playerIndex && p.color === color);
        if (isTaken) return;
        const updated = store.lobbyPlayers.map((p, i) => i === playerIndex ? { ...p, color } : p);
        set({ lobbyPlayers: updated });
        store.session?.send('lobby_update', updated);
      } else if (type === 'lobby_leave') {
        // Client gracefully left the lobby pre-game — remove them so they can rejoin.
        if (store.state) return; // Game already started; ignore (use resign instead)
        const idx = store.lobbyPlayers.findIndex(p => p.clientId === data.clientId);
        if (idx <= 0) return; // 0 = host, can't leave themselves via this path
        const players = store.lobbyPlayers.filter((_, i) => i !== idx);
        // Re-index playerAuthIds to match new positions
        const oldAuth = get().playerAuthIds;
        const newAuth: Record<number, string> = {};
        Object.entries(oldAuth).forEach(([k, v]) => {
          const ki = Number(k);
          if (ki < idx) newAuth[ki] = v;
          else if (ki > idx) newAuth[ki - 1] = v;
        });
        // Re-index aiPlayers similarly
        const oldAi = get().aiPlayers;
        const newAi: Record<number, AiDifficulty> = {};
        Object.entries(oldAi).forEach(([k, v]) => {
          const ki = Number(k);
          if (ki < idx) newAi[ki] = v;
          else if (ki > idx) newAi[ki - 1] = v;
        });
        set({ lobbyPlayers: players, playerAuthIds: newAuth, aiPlayers: newAi });
        store.session?.send('lobby_update', players);
      } else if (type === 'intent') {
        handleIntent(data);
      }
    }

    if (store.networkMode === 'client') {
      if (type === 'lobby_update') {
        const players = data as LobbyPlayer[];
        const myIdx = players.findIndex((p: LobbyPlayer) => p.clientId === store.clientId);
        set({ lobbyPlayers: players, localPlayerId: myIdx >= 0 ? myIdx : store.localPlayerId, awaitingReconnect: false });
      } else if (type === 'lobby_timer') {
        set({ turnTimerSeconds: data.seconds });
      } else if (type === 'lobby_map_size') {
        set({ mapSize: data.mapSize });
      } else if (type === 'lobby_vp_target') {
        set({ vpTarget: data.vpTarget });
      } else if (type === 'lobby_hide_numbers') {
        set({ hideNumbers: data.hideNumbers });
      } else if (type === 'lobby_six_seven') {
        set({ sixSevenMode: data.sixSevenMode });
      } else if (type === 'lobby_piece_limits') {
        set({ pieceLimits: data.pieceLimits });
      } else if (type === 'game_session_id') {
        // Track the session id so any client can mark it finished if they end up last to leave.
        set({ gameSessionId: data.gameSessionId });
      } else if (type === 'host_migrate') {
        // Host has gracefully left the game. The designated client takes over as host;
        // everyone else just keeps playing (the new host will continue broadcasting state).
        const payload = data as {
          newHostClientId: string;
          state: GameState;
          lobbyPlayers: LobbyPlayer[];
          aiPlayers: Record<number, AiDifficulty>;
          playerAuthIds: Record<number, string>;
          turnTimerSeconds: number | null;
          mapSize: MapSize;
          vpTarget: number;
          hideNumbers: boolean;
          sixSevenMode: boolean;
          pieceLimits: { settlements: number; cities: number; roads: number };
          gameSessionId: string | null;
          isRanked: boolean;
        };
        if (payload.newHostClientId === store.clientId) {
          // I am the new host — switch authority.
          const myNewIdx = payload.lobbyPlayers.findIndex(p => p.clientId === store.clientId);
          const dm = deriveMode(payload.state, myNewIdx >= 0 ? myNewIdx : store.localPlayerId);
          set({
            networkMode: 'host',
            state: payload.state,
            lobbyPlayers: payload.lobbyPlayers,
            aiPlayers: payload.aiPlayers,
            playerAuthIds: payload.playerAuthIds,
            turnTimerSeconds: payload.turnTimerSeconds,
            mapSize: payload.mapSize,
            vpTarget: payload.vpTarget,
            hideNumbers: payload.hideNumbers,
            sixSevenMode: payload.sixSevenMode,
            pieceLimits: payload.pieceLimits,
            gameSessionId: payload.gameSessionId,
            isRanked: payload.isRanked,
            localPlayerId: myNewIdx >= 0 ? myNewIdx : store.localPlayerId,
            ...dm,
          });
          // Re-broadcast state so any late-joiners and the in-flight clients all converge.
          store.session?.send('state_update', compressState(payload.state));
          if (payload.gameSessionId) store.session?.send('game_session_id', { gameSessionId: payload.gameSessionId });
          // Append a system log entry so players see the migration.
          const ns = { ...payload.state, log: [...payload.state.log, '👑 Host left — host migrated to ' + payload.lobbyPlayers[myNewIdx]?.name] };
          set({ state: ns });
          store.session?.send('state_update', compressState(ns));
          // Resume AI scheduling if it's an AI's turn.
          scheduleAiTurn();
        } else {
          // I'm just a regular client — keep my client mode but track the new state/session id.
          const dm = deriveMode(payload.state, store.localPlayerId);
          set({
            state: payload.state,
            gameSessionId: payload.gameSessionId,
            lobbyPlayers: payload.lobbyPlayers,
            ...dm,
          });
        }
      } else if (type === 'join_error') {
        if (data.clientId === store.clientId) {
          set({ lobbyError: data.error });
          // Disconnect and reset
          store.session?.disconnect();
          set({ session: null, roomCode: null, networkMode: 'local', lobbyPlayers: [], clientId: null });
        }
      } else if (type === 'kicked') {
        if (data.clientId === store.clientId) {
          set({ lobbyError: 'You were kicked from the lobby by the host.' });
          store.session?.disconnect();
          set({ session: null, roomCode: null, networkMode: 'local', lobbyPlayers: [], clientId: null, state: null, mode: 'none', validTargets: [] });
        }
      } else if (type === 'reconnect') {
        if (data.clientId !== store.clientId) return;
        const state = data.state as GameState;
        const dm = deriveMode(state, data.playerIndex);
        // Set lobbyPlayers so the 5-second "lobby doesn't exist" timeout gets cleared
        const lobbyPlayers = state.players.map(p => ({ name: p.name, color: p.color, clientId: undefined }));
        set({ state, localPlayerId: data.playerIndex, awaitingReconnect: false, lobbyPlayers, ...dm });
      } else if (type === 'state_update') {
        // Skip state updates until reconnect handshake completes
        if (store.awaitingReconnect) return;
        let state: GameState;
        if (isCompressed(data)) {
          const cached = store.state;
          if (!cached) return; // Need full state first
          state = decompressState(data, cached);
        } else {
          state = data as GameState;
        }
        const dm = deriveMode(state, get().localPlayerId);
        set({ state, ...dm });
      } else if (type === 'trade_offer') {
        set({ tradeOffer: data as TradeOffer });
      } else if (type === 'trade_clear') {
        set({ tradeOffer: null });
      } else if (type === 'ping') {
        const ping = data as Ping;
        set(s => ({ pings: [...s.pings, ping] }));
        playPing(ping.color);
        setTimeout(() => {
          set(s => ({ pings: s.pings.filter(p => p.id !== ping.id) }));
        }, 1500);
      } else if (type === 'elo_changes') {
        set({ eloChanges: data as Record<string, number> });
      } else if (type === 'elo_update_info') {
        const info = data as { playerAuthIds: Record<number, string>; isRanked: boolean };
        set({ playerAuthIds: info.playerAuthIds, isRanked: info.isRanked });
      } else if (type === 'lobby_ranked') {
        set({ isRanked: data.isRanked });
      }
    }

    // Host also receives pings directly via broadcast
    if (store.networkMode === 'host' && type === 'ping') {
      const ping = data as Ping;
      set(s => ({ pings: [...s.pings, ping] }));
      playPing(ping.color);
      setTimeout(() => {
        set(s => ({ pings: s.pings.filter(p => p.id !== ping.id) }));
      }, 1500);
    }
  };
  /* eslint-enable @typescript-eslint/no-explicit-any */

  return {
    state: null, mode: 'none' as Mode, validTargets: [] as string[],
    pendingPlacement: null as string | null,
    networkMode: 'local' as const, session: null, localPlayerId: 0,
    roomCode: null, lobbyPlayers: [] as LobbyPlayer[], clientId: null,
    awaitingReconnect: false,
    tradeOffer: null, turnTimerSeconds: null as number | null,
    mapSize: 'standard' as MapSize,
    lobbyError: null,
    vpTarget: 10,
    pings: [] as Ping[],
    gameSessionId: null as string | null,
    isSpectator: false,
    isRanked: false,
    playerAuthIds: {} as Record<number, string>,
    hideNumbers: false,
    sixSevenMode: false,
    pieceLimits: { settlements: 5, cities: 4, roads: 15 },
    eloChanges: null as Record<string, number> | null,
    aiPlayers: {} as Record<number, AiDifficulty>,

    addAiPlayer: (difficulty) => {
      const { lobbyPlayers, networkMode } = get();
      if (networkMode !== 'host' || lobbyPlayers.length >= 8) return;
      const aiIndex = lobbyPlayers.length;
      const aiCount = lobbyPlayers.filter(p => p.isAi).length;
      const name = getAiName(aiCount);
      const player: LobbyPlayer = { name, color: PLAYER_COLORS[aiIndex], isAi: true, aiDifficulty: difficulty };
      const updated = [...lobbyPlayers, player];
      set(s => ({
        lobbyPlayers: updated,
        aiPlayers: { ...s.aiPlayers, [aiIndex]: difficulty },
      }));
      get().session?.send('lobby_update', updated);
    },

    removeAiPlayer: (index) => {
      const { lobbyPlayers, networkMode, aiPlayers } = get();
      if (networkMode !== 'host') return;
      if (!lobbyPlayers[index]?.isAi) return;
      const updated = lobbyPlayers.filter((_, i) => i !== index);
      // Rebuild aiPlayers map with new indices
      const newAiPlayers: Record<number, AiDifficulty> = {};
      updated.forEach((p, i) => {
        if (p.isAi && p.aiDifficulty) newAiPlayers[i] = p.aiDifficulty;
      });
      set({ lobbyPlayers: updated, aiPlayers: newAiPlayers });
      get().session?.send('lobby_update', updated);
    },

    setAiPlayerName: (index, name) => {
      const { lobbyPlayers, networkMode } = get();
      if (networkMode !== 'host' || !lobbyPlayers[index]?.isAi) return;
      const trimmed = name.trim();
      if (!trimmed) return;
      const updated = lobbyPlayers.map((p, i) => i === index ? { ...p, name: trimmed } : p);
      set({ lobbyPlayers: updated });
      get().session?.send('lobby_update', updated);
    },

    setIsRanked: (ranked) => {
      if (ranked) {
        // Remove all AI players when switching to ranked
        const { lobbyPlayers, aiPlayers } = get();
        const aiIndices = Object.keys(aiPlayers).map(Number).sort((a, b) => b - a);
        let updated = [...lobbyPlayers];
        const newAi: Record<number, AiDifficulty> = {};
        for (const idx of aiIndices) {
          updated = updated.filter((_, i) => i !== idx);
        }
        set({ isRanked: ranked, lobbyPlayers: updated, aiPlayers: newAi });
      } else {
        set({ isRanked: ranked });
      }
    },
    setPlayerAuthId: (playerIndex, authId) => set(s => ({ playerAuthIds: { ...s.playerAuthIds, [playerIndex]: authId } })),
    setLobbyTimerSeconds: (seconds) => set({ turnTimerSeconds: seconds }),
    setMapSize: (size) => set({ mapSize: size }),
    setVpTarget: (vp) => set({ vpTarget: vp }),
    setHideNumbers: (hide) => set({ hideNumbers: hide }),
    setSixSevenMode: (enabled) => set({ sixSevenMode: enabled }),
    setPieceLimits: (limits) => {
      const clamped = {
        settlements: Math.max(3, Math.min(100, Math.floor(limits.settlements))),
        cities: Math.max(3, Math.min(100, Math.floor(limits.cities))),
        roads: Math.max(3, Math.min(100, Math.floor(limits.roads))),
      };
      set({ pieceLimits: clamped });
    },

    setLobbyPlayerColor: (playerIndex, color) => {
      const { lobbyPlayers, networkMode, session } = get();
      if (networkMode === 'client') {
        session?.send('lobby_color_change', { playerIndex, color });
        return;
      }
      const updated = lobbyPlayers.map((p, i) => i === playerIndex ? { ...p, color } : p);
      set({ lobbyPlayers: updated });
      session?.send('lobby_update', updated);
    },

    startGame: (names, colors, timerSeconds, mapSize) => {
      resetPingNotes();
      const ms = mapSize ?? get().mapSize;
      const state = Engine.createGame(names, colors, timerSeconds, ms, get().vpTarget, get().hideNumbers, get().sixSevenMode, get().pieceLimits);
      const dm = deriveModeForLocal(state);
      set({ state, ...dm, networkMode: 'local', localPlayerId: 0 });
    },

    createRoom: async (hostName, opts) => {
      // Check ban first
      const banCheck = await checkBan();
      if (banCheck.banned) {
        set({ lobbyError: 'You have been banned from this game.' });
        return;
      }
      const code = generateCode();
      const session = new GameSession(code, handleMessage, {
        onAllLeft: () => {
          const { gameSessionId: gsId } = get();
          if (gsId) updateGameStatus(gsId, 'finished');
        },
      });
      await session.connect();
      const gsId = await trackGameCreated(code, hostName, get().mapSize, undefined, { isPublic: opts?.isPublic, isRanked: opts?.isRanked, lobbyName: opts?.lobbyName });
      set({ roomCode: code, session, networkMode: 'host', localPlayerId: 0, lobbyPlayers: [{ name: hostName, color: PLAYER_COLORS[0] }], clientId: null, lobbyError: null, gameSessionId: gsId, isRanked: opts?.isRanked ?? false });
    },

    joinRoom: async (code, playerName, authId?) => {
      // Check ban first
      const banCheck = await checkBan();
      if (banCheck.banned) {
        set({ lobbyError: 'You have been banned from this game.' });
        return;
      }
      const cid = crypto.randomUUID();
      const session = new GameSession(code, handleMessage, {
        onAllLeft: () => {
          const { gameSessionId: gsId } = get();
          if (gsId) updateGameStatus(gsId, 'finished');
        },
      });
      await session.connect();
      set({ roomCode: code, session, networkMode: 'client', lobbyPlayers: [], clientId: cid, lobbyError: null, awaitingReconnect: true });
      session.send('join_request', { name: playerName, clientId: cid, authId: authId || null });
      // Track this player's join from their own browser (so IP is theirs)
      trackPlayerJoined(code, playerName, cid);
      
      // Wait for response - if no lobby_update within 5 seconds, lobby doesn't exist
      const timeout = setTimeout(() => {
        const current = get();
        if (current.networkMode === 'client' && current.lobbyPlayers.length === 0 && current.roomCode === code) {
          set({ lobbyError: "Lobby doesn't exist" });
          session.disconnect();
          set({ session: null, roomCode: null, networkMode: 'local', lobbyPlayers: [], clientId: null });
        }
      }, 5000);
      
      // Store timeout cleanup
      const unsubscribe = useGameStore.subscribe((state) => {
        if (state.lobbyPlayers.length > 0 || state.lobbyError) {
          clearTimeout(timeout);
          unsubscribe();
        }
      });
    },

    startNetworkGame: () => {
      const { lobbyPlayers, session, networkMode, turnTimerSeconds, mapSize, gameSessionId, aiPlayers } = get();
      if (networkMode !== 'host' || lobbyPlayers.length < 2) return;
      const state = Engine.createGame(lobbyPlayers.map(p => p.name), lobbyPlayers.map(p => p.color), turnTimerSeconds, mapSize, get().vpTarget, get().hideNumbers, get().sixSevenMode, get().pieceLimits);
      const dm = deriveMode(state, 0);
      set({ state, ...dm });
      session?.send('state_update', state);
      // Broadcast ranked status and player auth IDs to clients
      const { isRanked, playerAuthIds } = get();
      if (isRanked) {
        session?.send('elo_update_info', { playerAuthIds, isRanked });
      }
      // Share gameSessionId so clients can mark finished if they become the last to leave
      if (gameSessionId) session?.send('game_session_id', { gameSessionId });
      if (gameSessionId) updateGameStatus(gameSessionId, 'playing', { playerCount: lobbyPlayers.length, mapSize, aiPlayerCount: Object.keys(aiPlayers).length });
      scheduleAiTurn();
    },

    leaveRoom: () => {
      if (aiTimeout) { clearTimeout(aiTimeout); aiTimeout = null; }
      const { session, networkMode, state, gameSessionId, lobbyPlayers, localPlayerId, aiPlayers, playerAuthIds, turnTimerSeconds, mapSize, vpTarget, hideNumbers, sixSevenMode, pieceLimits, isRanked } = get();

      const isInLobby = !state;
      const isFinished = state?.phase === 'finished';
      const isHost = networkMode === 'host';

      // Identify human clients other than me — candidates to take over hosting.
      const humanClientIndices = lobbyPlayers
        .map((p, i) => ({ p, i }))
        .filter(({ p, i }) => i !== localPlayerId && !p.isAi && p.clientId);

      if (isHost && !isInLobby && !isFinished && humanClientIndices.length > 0) {
        // Host is leaving an in-progress game with other humans still present → migrate host.
        const next = humanClientIndices[0];
        session?.send('host_migrate', {
          newHostClientId: next.p.clientId,
          state,
          lobbyPlayers,
          aiPlayers,
          playerAuthIds,
          turnTimerSeconds,
          mapSize,
          vpTarget,
          hideNumbers,
          sixSevenMode,
          pieceLimits,
          gameSessionId,
          isRanked,
        });
      } else if (isHost && gameSessionId) {
        // Host leaving an empty/finished/lobby session — mark finished (no humans to continue).
        updateGameStatus(gameSessionId, 'finished');
      } else if (!isHost && session && gameSessionId) {
        // Client leaving — if pre-game, notify host so they can remove me from lobby.
        if (isInLobby) {
          session.send('lobby_leave', { clientId: get().clientId });
        }
        // If I'm the last presence on the channel, mark finished.
        const presence = session.getPresenceCount();
        if (presence <= 1) {
          updateGameStatus(gameSessionId, 'finished');
        }
      }

      session?.disconnect();
      set({ session: null, roomCode: null, networkMode: 'local', lobbyPlayers: [], state: null, mode: 'none', validTargets: [], pendingPlacement: null, clientId: null, tradeOffer: null, lobbyError: null, gameSessionId: null, isSpectator: false, isRanked: false, playerAuthIds: {}, awaitingReconnect: false, aiPlayers: {}, eloChanges: null });
    },

    kickPlayer: (index) => {
      const { networkMode, session, lobbyPlayers, state, aiPlayers, playerAuthIds } = get();
      if (networkMode !== 'host') return;
      if (state) return; // Only allowed pre-game
      if (index <= 0 || index >= lobbyPlayers.length) return; // Can't kick host or invalid
      const target = lobbyPlayers[index];
      if (target.isAi) return; // Use removeAiPlayer for AI
      const targetClientId = target.clientId;
      const players = lobbyPlayers.filter((_, i) => i !== index);
      // Re-index playerAuthIds and aiPlayers
      const newAuth: Record<number, string> = {};
      Object.entries(playerAuthIds).forEach(([k, v]) => {
        const ki = Number(k);
        if (ki < index) newAuth[ki] = v;
        else if (ki > index) newAuth[ki - 1] = v;
      });
      const newAi: Record<number, AiDifficulty> = {};
      Object.entries(aiPlayers).forEach(([k, v]) => {
        const ki = Number(k);
        if (ki < index) newAi[ki] = v;
        else if (ki > index) newAi[ki - 1] = v;
      });
      set({ lobbyPlayers: players, playerAuthIds: newAuth, aiPlayers: newAi });
      if (targetClientId) session?.send('kicked', { clientId: targetClientId });
      session?.send('lobby_update', players);
    },

    voteMap: (vote) => {
      const { state, networkMode, session, localPlayerId } = get();
      if (!state || state.phase !== 'map_vote') return;

      if (networkMode === 'client') {
        session?.send('intent', { action: 'voteMap', playerId: localPlayerId, vote });
        return;
      }

      const aiIds = new Set(Object.keys(get().aiPlayers).map(Number));
      const pid = networkMode === 'local' ? 
        state.players.find(p => !aiIds.has(p.id) && state.mapVotes[p.id] === undefined)?.id ?? 0 
        : localPlayerId;
      const ns = Engine.voteMap(state, pid, vote, aiIds);
      const dm = networkMode === 'local' ? deriveModeForLocal(ns) : deriveMode(ns, localPlayerId);
      set({ state: ns, ...dm });
      broadcastCompressed();
      scheduleAiTurn();
    },

    onVertexClick: (key) => {
      const { state, validTargets } = get();
      if (!state || state.phase === 'finished' || !validTargets.includes(key)) return;
      // Just set as pending — user must confirm
      set({ pendingPlacement: key });
    },

    onEdgeClick: (key) => {
      const { state, validTargets } = get();
      if (!state || state.phase === 'finished' || !validTargets.includes(key)) return;
      // Just set as pending — user must confirm
      set({ pendingPlacement: key });
    },

    confirmPlacement: () => {
      const { state, mode, pendingPlacement, networkMode, session, localPlayerId } = get();
      if (!state || !pendingPlacement) return;
      const key = pendingPlacement;

      // --- Vertex placements ---
      if (['setup_settlement', 'place_settlement', 'place_city'].includes(mode)) {
        if (networkMode === 'client') {
          const action = mode === 'setup_settlement' ? 'placeSetupSettlement' : mode === 'place_settlement' ? 'buildSettlement' : 'buildCity';
          session?.send('intent', { action, key, playerId: localPlayerId });
          set({ mode: 'none', validTargets: [], pendingPlacement: null });
          return;
        }

        if (mode === 'setup_settlement') {
          const ns = Engine.placeSetupSettlement(state, key);
          if (networkMode === 'local' && ns.phase === 'setup_road') {
            set({ state: ns, mode: 'setup_road', validTargets: Engine.getValidSetupEdges(ns, key), pendingPlacement: null });
          } else {
            const dm = deriveMode(ns, localPlayerId);
            set({ state: ns, ...dm, pendingPlacement: null });
          }
          broadcastCompressed();
        } else if (mode === 'place_settlement') {
          const ns2 = Engine.buildSettlement(state, state.currentPlayer, key);
          set({ state: ns2, mode: 'none', validTargets: [], pendingPlacement: null });
          broadcastCompressed();
          handleFinishedGame(ns2);
        } else if (mode === 'place_city') {
          const ns2 = Engine.buildCity(state, state.currentPlayer, key);
          set({ state: ns2, mode: 'none', validTargets: [], pendingPlacement: null });
          broadcastCompressed();
          handleFinishedGame(ns2);
        }
        return;
      }

      // --- Edge placements ---
      if (['setup_road', 'place_road', 'road_building'].includes(mode)) {
        if (networkMode === 'client') {
          const action = mode === 'setup_road' ? 'placeSetupRoad' : 'buildRoad';
          session?.send('intent', { action, key, playerId: localPlayerId, free: mode === 'road_building' });
          set({ mode: 'none', validTargets: [], pendingPlacement: null });
          return;
        }

        if (mode === 'setup_road') {
          const ns = Engine.placeSetupRoad(state, key);
          if (networkMode === 'local') {
            const dm = deriveModeForLocal(ns);
            set({ state: ns, ...dm, pendingPlacement: null });
          } else {
            const dm = deriveMode(ns, localPlayerId);
            set({ state: ns, ...dm, pendingPlacement: null });
          }
          broadcastCompressed();
        } else if (mode === 'place_road' || mode === 'road_building') {
          const free = mode === 'road_building';
          const ns = Engine.buildRoad(state, state.currentPlayer, key, free);
          if (ns.roadBuildingLeft > 0) {
            set({ state: ns, mode: 'road_building', validTargets: Engine.getValidRoadEdges(ns, ns.currentPlayer), pendingPlacement: null });
          } else {
            set({ state: ns, mode: 'none', validTargets: [], pendingPlacement: null });
          }
          broadcastCompressed();
          handleFinishedGame(ns);
        }
      }
    },

    onHexClick: (key, fromHexKey?) => {
      const { state, mode, networkMode, session, localPlayerId } = get();
      if (!state || state.phase === 'finished' || mode !== 'move_robber') return;

      const from = fromHexKey ?? state.hexes.filter(h => h.hasRobber).map(h => `${h.q},${h.r}`)[0];
      if (!from || from === key) return;
      const targetHex = state.hexes.find(h => `${h.q},${h.r}` === key);
      if (!targetHex || targetHex.hasRobber) return;

      if (networkMode === 'client') {
        session?.send('intent', { action: 'moveRobber', hexKey: key, fromHexKey: from, playerId: localPlayerId });
        set({ mode: 'none' });
        return;
      }

      const ns = Engine.moveRobber(state, key, from);
      const dm = networkMode === 'local' ? deriveModeForLocal(ns) : deriveMode(ns, localPlayerId);
      set({ state: ns, ...dm });
      broadcastCompressed();
    },

    claimDesertReward: (resource) => {
      const { state, networkMode, session, localPlayerId } = get();
      if (!state || state.phase !== 'robber_desert_reward') return;
      if (networkMode === 'client') {
        session?.send('intent', { action: 'claimDesertReward', playerId: localPlayerId, resource });
        return;
      }
      const ns = Engine.claimDesertReward(state, state.currentPlayer, resource);
      const dm = networkMode === 'local' ? deriveModeForLocal(ns) : deriveMode(ns, localPlayerId);
      set({ state: ns, ...dm });
      broadcastCompressed();
    },

    rollDice: () => {
      const { state, networkMode, session, localPlayerId } = get();
      if (!state || state.phase !== 'roll') return;
      if (networkMode === 'client') { session?.send('intent', { action: 'rollDice', playerId: localPlayerId }); return; }
      const ns = Engine.rollDice(state);
      set({ state: ns, mode: ns.phase === 'robber_move' ? 'move_robber' : 'none', validTargets: [] });
      broadcastCompressed();
    },

    endTurn: () => {
      const { state, networkMode, session, localPlayerId } = get();
      if (!state || (state.phase !== 'main' && state.phase !== 'roll')) return;
      if (networkMode === 'client') { session?.send('intent', { action: 'endTurn', playerId: localPlayerId }); return; }
      // If in roll phase, roll dice first then end turn
      let current = state;
      if (current.phase === 'roll') {
        current = Engine.rollDice(current);
        // If rolling triggered robber phases, just set that state and don't end turn
        if (current.phase !== 'main') {
          const dm = networkMode === 'local' ? deriveModeForLocal(current) : deriveMode(current, localPlayerId);
          set({ state: current, ...dm });
          broadcastCompressed();
          return;
        }
      }
      const ns = Engine.endTurn(current);
      const dm = networkMode === 'local' ? deriveModeForLocal(ns) : deriveMode(ns, localPlayerId);
      set({ state: ns, ...dm, tradeOffer: null });
      broadcastCompressed();
      handleFinishedGame(ns);
    },

    enterBuildRoad: () => {
      const { state, networkMode, localPlayerId } = get();
      if (!state || state.phase === 'finished') return;
      const pid = networkMode === 'local' ? state.currentPlayer : localPlayerId;
      set({ mode: 'place_road', validTargets: Engine.getValidRoadEdges(state, pid) });
    },

    enterBuildSettlement: () => {
      const { state, networkMode, localPlayerId } = get();
      if (!state || state.phase === 'finished') return;
      const pid = networkMode === 'local' ? state.currentPlayer : localPlayerId;
      set({ mode: 'place_settlement', validTargets: Engine.getValidSettlementVertices(state, pid) });
    },

    enterBuildCity: () => {
      const { state, networkMode, localPlayerId } = get();
      if (!state || state.phase === 'finished') return;
      const pid = networkMode === 'local' ? state.currentPlayer : localPlayerId;
      set({ mode: 'place_city', validTargets: Engine.getValidCityVertices(state, pid) });
    },

    cancelMode: () => {
      const { state, networkMode, localPlayerId } = get();
      if (state && ['setup_settlement', 'setup_road'].includes(state.phase)) {
        // Re-derive mode so the player can still place during setup
        const pid = networkMode === 'local' ? state.currentPlayer : localPlayerId;
        const dm = deriveMode(state, pid);
        set({ ...dm, pendingPlacement: null });
      } else {
        set({ mode: 'none', validTargets: [], pendingPlacement: null });
      }
    },

    buyDevCard: () => {
      const { state, networkMode, session, localPlayerId } = get();
      if (!state || state.phase === 'finished') return;
      if (networkMode === 'client') { session?.send('intent', { action: 'buyDevCard', playerId: localPlayerId }); return; }
      const ns = Engine.buyDevCard(state, state.currentPlayer);
      set({ state: ns });
      broadcastCompressed();
      handleFinishedGame(ns);
    },

    playDevCard: (card, params) => {
      const { state, networkMode, session, localPlayerId } = get();
      if (!state || state.phase === 'finished') return;

      if (networkMode === 'client') {
        if (card === 'knight') session?.send('intent', { action: 'playKnight', playerId: localPlayerId });
        else if (card === 'road_building') session?.send('intent', { action: 'playRoadBuilding', playerId: localPlayerId });
        else if (card === 'year_of_plenty') session?.send('intent', { action: 'playYearOfPlenty', playerId: localPlayerId, r1: params?.r1, r2: params?.r2 });
        else if (card === 'monopoly') session?.send('intent', { action: 'playMonopoly', playerId: localPlayerId, resource: params?.resource });
        return;
      }

      if (card === 'knight') {
        const nsK = Engine.playKnight(state, state.currentPlayer);
        set({ state: nsK, mode: 'move_robber', validTargets: [] });
        handleFinishedGame(nsK);
      } else if (card === 'road_building') {
        const ns = Engine.playRoadBuilding(state, state.currentPlayer);
        set({ state: ns, mode: 'road_building', validTargets: Engine.getValidRoadEdges(ns, ns.currentPlayer) });
      } else if (card === 'year_of_plenty' && params?.r1 && params?.r2) {
        set({ state: Engine.playYearOfPlenty(state, state.currentPlayer, params.r1 as ResourceType, params.r2 as ResourceType) });
      } else if (card === 'monopoly' && params?.resource) {
        set({ state: Engine.playMonopoly(state, state.currentPlayer, params.resource as ResourceType) });
      }
      broadcastCompressed();
    },

    bankTrade: (give, recv) => {
      const { state, networkMode, session, localPlayerId } = get();
      if (!state || state.phase === 'finished') return;
      if (networkMode === 'client') { session?.send('intent', { action: 'bankTrade', playerId: localPlayerId, give, recv }); return; }
      set({ state: Engine.bankTrade(state, state.currentPlayer, give, recv) });
      broadcastCompressed();
    },

    submitDiscard: (playerId, cards) => {
      const { state, networkMode, session } = get();
      if (!state) return;
      if (networkMode === 'client') { session?.send('intent', { action: 'submitDiscard', playerId, cards }); return; }
      const ns = Engine.discardHalf(state, playerId, cards);
      set({ state: ns, mode: ns.phase === 'robber_move' ? 'move_robber' : get().mode, validTargets: [] });
      broadcastCompressed();
    },

    selectStealTarget: (targetId) => {
      const { state, networkMode, session, localPlayerId } = get();
      if (!state) return;
      if (networkMode === 'client') { session?.send('intent', { action: 'selectStealTarget', playerId: localPlayerId, targetId }); return; }
      set({ state: Engine.stealFromPlayer(state, targetId), mode: 'none', validTargets: [] });
      broadcastCompressed();
    },

    proposeTrade: (offer, want) => {
      const { state, networkMode, session, localPlayerId } = get();
      if (!state || state.phase === 'finished') return;
      const pid = networkMode === 'local' ? state.currentPlayer : localPlayerId;
      if (networkMode === 'client') {
        session?.send('intent', { action: 'proposeTrade', playerId: pid, offer, want });
        return;
      }
      const tradeOffer: TradeOffer = { fromPlayer: pid, offer, want };
      set({ tradeOffer });
      session?.send('trade_offer', tradeOffer);
    },

    acceptTrade: (acceptingPlayerId) => {
      const { state, tradeOffer, networkMode, session, localPlayerId } = get();
      if (!state || !tradeOffer || state.phase === 'finished') return;
      if (networkMode === 'client') {
        session?.send('intent', { action: 'acceptTrade', playerId: localPlayerId, acceptingPlayerId });
        return;
      }
      const ns = Engine.playerTrade(state, tradeOffer.fromPlayer, acceptingPlayerId, tradeOffer.offer, tradeOffer.want);
      if (ns) {
        set({ state: ns, tradeOffer: null });
        session?.send('trade_clear', {});
        broadcastCompressed();
      }
    },

    rejectTrade: () => {
      const { networkMode, session, localPlayerId } = get();
      if (networkMode === 'client') {
        session?.send('intent', { action: 'rejectTrade', playerId: localPlayerId });
        return;
      }
      set({ tradeOffer: null });
      session?.send('trade_clear', {});
    },

    resign: () => {
      const { state, networkMode, session, localPlayerId } = get();
      if (!state || state.phase === 'finished') return;
      const pid = networkMode === 'local' ? state.currentPlayer : localPlayerId;
      if (networkMode === 'client') { session?.send('intent', { action: 'resign', playerId: localPlayerId }); return; }
      const ns = Engine.resignPlayer(state, pid);
      const dm = networkMode === 'local' ? deriveModeForLocal(ns) : deriveMode(ns, localPlayerId);
      set({ state: ns, ...dm });
      session?.send('state_update', compressState(ns));
      handleFinishedGame(ns);
    },

    addPing: (x: number, y: number) => {
      const { state, networkMode, localPlayerId, session } = get();
      if (!state) return;

      // Rate limiting: max 10 pings in 5 seconds, then 10s cooldown
      const now = Date.now();
      const recentPings = pingTimestamps.filter(t => now - t < 5000);
      if (pingCooldownUntil > now) return; // in cooldown
      if (recentPings.length >= 10) {
        pingCooldownUntil = now + 5000;
        return;
      }
      pingTimestamps = [...recentPings, now];

      const playerColor = networkMode === 'local'
        ? state.players[state.currentPlayer]?.color ?? '#fbbf24'
        : state.players[localPlayerId]?.color ?? '#fbbf24';
      const id = Date.now() + Math.random();
      const ping: Ping = { id, x, y, color: playerColor };

      // Add locally
      set(s => ({ pings: [...s.pings, ping] }));
      playPing(ping.color);
      setTimeout(() => {
        set(s => ({ pings: s.pings.filter(p => p.id !== id) }));
      }, 1500);

      // Broadcast to others
      if (session && networkMode !== 'local') {
        session.send('ping', ping);
      }
    },

    startCancelVote: () => {
      const { state, networkMode, session, localPlayerId, aiPlayers } = get();
      if (!state || state.phase === 'finished') return;
      const pid = networkMode === 'local' ? state.currentPlayer : localPlayerId;
      if (networkMode === 'client') { session?.send('intent', { action: 'startCancelVote', playerId: pid }); return; }

      // Check initiation limit (2 per player)
      const used = state.cancelVote?.initiationsUsed ?? {};
      if ((used[pid] ?? 0) >= 2) return;
      if (state.cancelVote?.active) return; // vote already in progress

      const votes: Record<number, boolean> = { [pid]: true };
      // AI bots auto-vote yes
      for (const [idStr] of Object.entries(aiPlayers)) {
        const aiId = Number(idStr);
        if (!state.players[aiId]?.resigned) votes[aiId] = true;
      }

      const ns: GameState = { ...state, cancelVote: { active: true, votes, initiator: pid, initiationsUsed: { ...used, [pid]: (used[pid] ?? 0) + 1 }, startedAt: Date.now() } };
      ns.log = [...ns.log, `🗳️ ${state.players[pid].name} started a cancel vote`];

      // Check if vote already passes with bot votes
      const activePlayers = ns.players.filter(p => !p.resigned);
      const totalVoters = activePlayers.length;
      const needed = Math.ceil(totalVoters * 0.6);
      const yesCount = Object.values(ns.cancelVote!.votes).filter(v => v).length;
      if (yesCount >= needed) {
        ns.phase = 'finished' as any;
        ns.winner = null;
        ns.log = [...ns.log, '🗳️ Vote passed — game cancelled. No Elo changes.'];
        ns.cancelVote = { ...ns.cancelVote!, active: false };
        const gsId = get().gameSessionId;
        if (gsId) { updateGameStatus(gsId, 'cancelled'); }
      }

      set({ state: ns });
      broadcastCompressed();
    },

    voteCancelGame: (approve: boolean) => {
      const { state, networkMode, session, localPlayerId, isRanked, playerAuthIds } = get();
      if (!state || !state.cancelVote?.active) return;
      const pid = networkMode === 'local' ? state.currentPlayer : localPlayerId;
      if (networkMode === 'client') { session?.send('intent', { action: 'voteCancelGame', playerId: pid, approve }); return; }
      if (pid in state.cancelVote.votes) return; // already voted

      const ns = { ...state, cancelVote: { ...state.cancelVote, votes: { ...state.cancelVote.votes, [pid]: approve } } };
      const activePlayers = ns.players.filter(p => !p.resigned);
      const totalVoters = activePlayers.length;
      const needed = Math.ceil(totalVoters * 0.6);
      const yesCount = Object.values(ns.cancelVote.votes).filter(v => v).length;
      const noCount = Object.values(ns.cancelVote.votes).filter(v => !v).length;
      const maxPossibleYes = yesCount + (totalVoters - Object.keys(ns.cancelVote.votes).length);

      if (yesCount >= needed) {
        // Vote passed - cancel the game without elo changes
        ns.phase = 'finished' as any;
        ns.winner = null;
        ns.log = [...ns.log, '🗳️ Vote passed — game cancelled. No Elo changes.'];
        ns.cancelVote = { ...ns.cancelVote, active: false };
        set({ state: ns });
        broadcastCompressed();
        // Update game session status without elo
        const gsId = get().gameSessionId;
        if (gsId) { updateGameStatus(gsId, 'cancelled'); }
      } else if (noCount > totalVoters - needed || maxPossibleYes < needed) {
        // Vote failed
        ns.log = [...ns.log, '🗳️ Cancel vote failed — game continues.'];
        ns.cancelVote = { ...ns.cancelVote, active: false };
        set({ state: ns });
        broadcastCompressed();
      } else {
        set({ state: ns });
        broadcastCompressed();
      }
    },

    spectateRoom: async (code: string) => {
      const session = new GameSession(code, (type: string, data: unknown) => {
        if (type === 'state_update') {
          set({ state: data as GameState });
        }
      });
      await session.connect();
      set({ roomCode: code, session, networkMode: 'client', isSpectator: true, localPlayerId: -1, lobbyPlayers: [], clientId: null, lobbyError: null });
    },
  };
});

// Subscribe to state changes and schedule AI turns automatically
useGameStore.subscribe((state, prevState) => {
  if (state.state !== prevState.state && state.state) {
    _scheduleAiTurn();
  }
});
