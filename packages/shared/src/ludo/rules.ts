import {
  CLOCKWISE_COLORS,
  HOME_PROGRESS,
  LAST_MAIN_TRACK_PROGRESS,
  LUDO_COLOR_META,
  MAIN_TRACK_LENGTH,
  getGlobalTrackIndex,
  getStepProgressPath,
  isSafeTrackIndex,
} from './board.js';
import { nextSeededRandom, normalizeSeed, rollSeededDie } from './rng.js';
import type {
  CapturedTokenInfo,
  LudoColor,
  LudoConfig,
  LudoMoveRecord,
  LudoOnlineSeatInput,
  LudoPlayer,
  LudoRanking,
  LudoSetupMode,
  LudoState,
  LudoToken,
} from './types.js';

export const TOKENS_PER_PLAYER = 4;
export const MAX_CONSECUTIVE_SIXES = 3;

const AI_NUM_BN = ['০', '১', '২', '৩', '৪'] as const;

function selectPlayerColors(mode: LudoSetupMode, humanColor: LudoColor): LudoColor[] {
  const startIdx = CLOCKWISE_COLORS.indexOf(humanColor);
  const rotated = [0, 1, 2, 3].map((offset) => CLOCKWISE_COLORS[(startIdx + offset) % 4]);

  if (mode === 'ai_1' || mode === 'pvp_2') {
    return [rotated[0], rotated[2]];
  }
  if (mode === 'ai_2') {
    return [rotated[0], rotated[1], rotated[2]];
  }
  return rotated;
}

function makeFreshTokens(): [LudoToken, LudoToken, LudoToken, LudoToken] {
  return [
    { id: 0, progress: -1 },
    { id: 1, progress: -1 },
    { id: 2, progress: -1 },
    { id: 3, progress: -1 },
  ];
}

export function getPlayerTotalProgress(player: LudoPlayer): number {
  let total = 0;
  for (const token of player.tokens) {
    if (token.progress >= 0) {
      total += token.progress + 1;
    }
  }
  return total;
}

export function computeRankings(players: readonly LudoPlayer[]): LudoRanking[] {
  const unsorted = players.map((p, playerIndex) => ({
    playerIndex,
    color: p.color,
    nameBn: p.nameBn,
    isAi: p.isAi,
    tokensHome: p.finishedCount,
    totalProgress: getPlayerTotalProgress(p),
    captures: p.captures,
  }));

  unsorted.sort((a, b) => {
    if (b.tokensHome !== a.tokensHome) return b.tokensHome - a.tokensHome;
    if (b.totalProgress !== a.totalProgress) return b.totalProgress - a.totalProgress;
    if (b.captures !== a.captures) return b.captures - a.captures;
    return a.playerIndex - b.playerIndex;
  });

  return unsorted.map((entry, idx) => ({
    rank: idx + 1,
    ...entry,
  }));
}

export function createLudoState(config: LudoConfig): LudoState {
  const colors = selectPlayerColors(config.mode, config.humanColor);
  const players: LudoPlayer[] = colors.map((color, idx) => {
    const colorName = LUDO_COLOR_META[color].nameBn;
    if (config.mode === 'pvp_2') {
      return {
        color,
        nameBn: idx === 0 ? `খেলোয়াড় ১ (${colorName})` : `খেলোয়াড় ২ (${colorName})`,
        isAi: false,
        tokens: makeFreshTokens(),
        captures: 0,
        finishedCount: 0,
      };
    }

    const isAi = idx > 0;
    return {
      color,
      nameBn: isAi ? `এআই ${AI_NUM_BN[idx] ?? idx} (${colorName})` : `আপনি (${colorName})`,
      isAi,
      tokens: makeFreshTokens(),
      captures: 0,
      finishedCount: 0,
    };
  });

  return {
    players,
    turnIndex: 0,
    turnPhase: 'awaiting_roll',
    currentDice: null,
    consecutiveSixes: 0,
    status: 'playing',
    winnerIndex: null,
    rankings: computeRankings(players),
    moveCount: 0,
    lastRoll: null,
    lastMove: null,
    rngState: normalizeSeed(config.seed),
  };
}

/**
 * Initializes an online authoritative LudoState directly from ordered room seats (2-4 players).
 */
export function createOnlineLudoState(
  seats: readonly LudoOnlineSeatInput[],
  seed: number,
): LudoState {
  if (seats.length < 2 || seats.length > 4) {
    throw new Error('Online Ludo requires 2 to 4 seats');
  }

  const players: LudoPlayer[] = seats.map((seat) => ({
    color: seat.color,
    nameBn: seat.nameBn,
    isAi: seat.isAi,
    tokens: makeFreshTokens(),
    captures: 0,
    finishedCount: 0,
  }));

  return {
    players,
    turnIndex: 0,
    turnPhase: 'awaiting_roll',
    currentDice: null,
    consecutiveSixes: 0,
    status: 'playing',
    winnerIndex: null,
    rankings: computeRankings(players),
    moveCount: 0,
    lastRoll: null,
    lastMove: null,
    rngState: normalizeSeed(seed),
  };
}

export function canTokenMoveWithDice(token: LudoToken, dice: number): boolean {
  if (dice < 1 || dice > 6) return false;
  if (token.progress === -1) {
    return dice === 6;
  }
  if (token.progress >= HOME_PROGRESS) {
    return false;
  }
  return token.progress + dice <= HOME_PROGRESS;
}

export function getLegalTokenIdsForPlayer(player: LudoPlayer, dice: number): number[] {
  const ids: number[] = [];
  for (const token of player.tokens) {
    if (canTokenMoveWithDice(token, dice)) {
      ids.push(token.id);
    }
  }
  return ids;
}

export function getLegalTokenIds(state: LudoState): number[] {
  if (state.status !== 'playing' || state.turnPhase !== 'awaiting_move' || state.currentDice === null) {
    return [];
  }
  return getLegalTokenIdsForPlayer(state.players[state.turnIndex], state.currentDice);
}

/**
 * Picks a random legal token using the deterministic seeded RNG (for server turn-timeout auto-move).
 */
export function pickSeededRandomLegalToken(
  state: LudoState,
): { tokenId: number | null; nextRngState: number } {
  const legal = getLegalTokenIds(state);
  if (legal.length === 0) {
    return { tokenId: null, nextRngState: state.rngState };
  }
  const { value, nextState } = nextSeededRandom(state.rngState);
  const idx = Math.floor(value * legal.length);
  return { tokenId: legal[idx], nextRngState: nextState };
}

export function rollDice(state: LudoState, forcedValue?: number): LudoState {
  if (state.status !== 'playing' || state.turnPhase !== 'awaiting_roll') {
    throw new Error('Cannot roll dice in current Ludo state');
  }

  let value: number;
  let nextRngState = state.rngState;
  if (forcedValue !== undefined) {
    if (!Number.isInteger(forcedValue) || forcedValue < 1 || forcedValue > 6) {
      throw new Error('Forced dice value must be an integer between 1 and 6');
    }
    value = forcedValue;
  } else {
    const rolled = rollSeededDie(state.rngState);
    value = rolled.value;
    nextRngState = rolled.nextState;
  }

  const activePlayer = state.players[state.turnIndex];
  const nextPlayerIndex = (state.turnIndex + 1) % state.players.length;

  if (value === 6 && state.consecutiveSixes >= MAX_CONSECUTIVE_SIXES - 1) {
    return {
      ...state,
      rngState: nextRngState,
      turnIndex: nextPlayerIndex,
      turnPhase: 'awaiting_roll',
      currentDice: null,
      consecutiveSixes: 0,
      lastRoll: {
        playerIndex: state.turnIndex,
        color: activePlayer.color,
        value: 6,
        outcome: 'three_sixes',
      },
    };
  }

  const legalIds = getLegalTokenIdsForPlayer(activePlayer, value);

  if (legalIds.length === 0) {
    return {
      ...state,
      rngState: nextRngState,
      turnIndex: nextPlayerIndex,
      turnPhase: 'awaiting_roll',
      currentDice: null,
      consecutiveSixes: 0,
      lastRoll: {
        playerIndex: state.turnIndex,
        color: activePlayer.color,
        value,
        outcome: 'no_moves',
      },
    };
  }

  return {
    ...state,
    rngState: nextRngState,
    turnPhase: 'awaiting_move',
    currentDice: value,
    consecutiveSixes: value === 6 ? state.consecutiveSixes + 1 : 0,
    lastRoll: {
      playerIndex: state.turnIndex,
      color: activePlayer.color,
      value,
      outcome: 'legal_moves',
    },
  };
}

export function applyTokenMove(state: LudoState, tokenId: number): LudoState {
  if (state.status !== 'playing' || state.turnPhase !== 'awaiting_move' || state.currentDice === null) {
    throw new Error('No active dice roll to apply a token move');
  }

  const dice = state.currentDice;
  const playerIdx = state.turnIndex;
  const activePlayer = state.players[playerIdx];
  const token = activePlayer.tokens[tokenId];

  if (!token || !canTokenMoveWithDice(token, dice)) {
    throw new Error('Illegal Ludo token move');
  }

  const fromProgress = token.progress;
  const toProgress = fromProgress === -1 ? 0 : fromProgress + dice;
  const pathSteps = getStepProgressPath(fromProgress, toProgress);
  const reachedHome = toProgress === HOME_PROGRESS;

  const nextPlayers: LudoPlayer[] = state.players.map((p) => ({
    ...p,
    tokens: p.tokens.map((t) => ({ ...t })) as [LudoToken, LudoToken, LudoToken, LudoToken],
  }));

  nextPlayers[playerIdx].tokens[tokenId].progress = toProgress;
  if (reachedHome) {
    nextPlayers[playerIdx].finishedCount += 1;
  }

  const captured: CapturedTokenInfo[] = [];
  const targetTrackIndex = getGlobalTrackIndex(activePlayer.color, toProgress);
  if (targetTrackIndex !== null && !isSafeTrackIndex(targetTrackIndex)) {
    for (let oppIdx = 0; oppIdx < nextPlayers.length; oppIdx++) {
      if (oppIdx === playerIdx) continue;
      const opp = nextPlayers[oppIdx];
      for (const oppToken of opp.tokens) {
        const oppTrack = getGlobalTrackIndex(opp.color, oppToken.progress);
        if (oppTrack !== null && oppTrack === targetTrackIndex) {
          oppToken.progress = -1;
          captured.push({
            playerIndex: oppIdx,
            color: opp.color,
            tokenId: oppToken.id,
            fromTrackIndex: targetTrackIndex,
          });
        }
      }
    }
    if (captured.length > 0) {
      nextPlayers[playerIdx].captures += captured.length;
    }
  }

  const hasWon = nextPlayers[playerIdx].finishedCount >= TOKENS_PER_PLAYER;
  const extraTurn = !hasWon && (dice === 6 || captured.length > 0 || reachedHome);
  const nextTurnIndex = hasWon
    ? playerIdx
    : extraTurn
      ? playerIdx
      : (playerIdx + 1) % nextPlayers.length;

  const rankings = computeRankings(nextPlayers);

  const moveRecord: LudoMoveRecord = {
    playerIndex: playerIdx,
    color: activePlayer.color,
    tokenId,
    dice,
    fromProgress,
    toProgress,
    pathSteps,
    captured,
    reachedHome,
    extraTurn,
  };

  return {
    ...state,
    players: nextPlayers,
    turnIndex: nextTurnIndex,
    turnPhase: 'awaiting_roll',
    currentDice: null,
    consecutiveSixes: extraTurn && dice === 6 ? state.consecutiveSixes : 0,
    status: hasWon ? 'finished' : 'playing',
    winnerIndex: hasWon ? playerIdx : null,
    rankings,
    moveCount: state.moveCount + 1,
    lastMove: moveRecord,
  };
}

export function getDangerTokenKeys(state: LudoState): Set<string> {
  const danger = new Set<string>();
  if (state.status !== 'playing') return danger;

  for (let pIdx = 0; pIdx < state.players.length; pIdx++) {
    const player = state.players[pIdx];
    for (const token of player.tokens) {
      const myTrack = getGlobalTrackIndex(player.color, token.progress);
      if (myTrack === null || isSafeTrackIndex(myTrack)) continue;

      let threatened = false;
      for (let oppIdx = 0; oppIdx < state.players.length; oppIdx++) {
        if (oppIdx === pIdx) continue;
        const opp = state.players[oppIdx];
        for (const oppToken of opp.tokens) {
          const oppTrack = getGlobalTrackIndex(opp.color, oppToken.progress);
          if (oppTrack === null) continue;
          const dist = (myTrack - oppTrack + MAIN_TRACK_LENGTH) % MAIN_TRACK_LENGTH;
          if (dist >= 1 && dist <= 6 && oppToken.progress + dist <= LAST_MAIN_TRACK_PROGRESS) {
            threatened = true;
            break;
          }
        }
        if (threatened) break;
      }

      if (threatened) {
        danger.add(`${pIdx}:${token.id}`);
      }
    }
  }

  return danger;
}
