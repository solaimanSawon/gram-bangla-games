import { SNAKES_LADDERS_CONFIG as CFG } from './constants.js';
import type {
  SnakesLaddersConfig,
  SnakesLaddersPlayer,
  SnakesLaddersRollRecord,
  SnakesLaddersState,
} from './types.js';

const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

function bnNum(n: number): string {
  return String(n).replace(/\d/g, (d) => BANGLA_DIGITS[Number(d)] ?? d);
}

export function normalizeSeed(seed: number): number {
  return (seed >>> 0) || 0x9e3779b9;
}

export function nextSeededDice(rngState: number): { dice: number; nextState: number } {
  const nextState = (rngState + 0x6d2b79f5) >>> 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), 1 | nextState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const u = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  const dice = Math.min(6, Math.max(1, Math.floor(u * 6) + 1));
  return { dice, nextState };
}

/**
 * Returns the visual row (0=top .. 9=bottom), col (0=left .. 9=right), and
 * logical SVG center (x, y) in 0..1000 for any square 1..100 (boustrophedon zig-zag).
 */
export function getSquareCoords(square: number): {
  row: number;
  col: number;
  x: number;
  y: number;
} {
  const clamped = Math.max(1, Math.min(CFG.BOARD_CELLS, Math.floor(square)));
  const zeroIdx = clamped - 1;
  const rowFromBottom = Math.floor(zeroIdx / CFG.GRID_SIZE);
  const posInRow = zeroIdx % CFG.GRID_SIZE;
  const col = rowFromBottom % 2 === 0 ? posInRow : CFG.GRID_SIZE - 1 - posInRow;
  const row = CFG.GRID_SIZE - 1 - rowFromBottom;
  return {
    row,
    col,
    x: col * CFG.CELL_SIZE + CFG.CELL_SIZE / 2,
    y: row * CFG.CELL_SIZE + CFG.CELL_SIZE / 2,
  };
}

export function computeRankings(players: readonly SnakesLaddersPlayer[]): number[] {
  return [...players]
    .sort((a, b) => {
      if (b.position !== a.position) return b.position - a.position;
      if (b.laddersClimbed !== a.laddersClimbed) return b.laddersClimbed - a.laddersClimbed;
      return a.index - b.index;
    })
    .map((p) => p.index);
}

export function createSnakesLaddersState(config: SnakesLaddersConfig): SnakesLaddersState {
  const seed = normalizeSeed(config.seed);
  const players: SnakesLaddersPlayer[] = config.players.map((p, idx) => ({
    index: idx,
    color: p.color,
    nameBn: p.nameBn,
    isAi: p.isAi,
    position: 0,
    snakesHit: 0,
    laddersClimbed: 0,
    sixesRolled: 0,
  }));

  return {
    seed,
    rngState: seed,
    phase: 'playing',
    requireSixToStart: config.requireSixToStart ?? false,
    players,
    currentTurn: 0,
    consecutiveSixes: 0,
    turnCount: 0,
    winnerIndex: null,
    rankings: players.map((p) => p.index),
    lastRoll: null,
    messageBn: `${players[0]?.nameBn ?? 'খেলোয়াড় ১'}-এর চাল — ছক্কা চালুন!`,
  };
}

/**
 * Deterministically rolls the seeded dice and advances the current player's token,
 * applying exact-100, extra turn on 6, three-sixes cancel, ladder climbs, and snake slides.
 */
export function rollAndApplyTurn(
  state: SnakesLaddersState,
  forcedDice?: number,
): SnakesLaddersRollRecord | null {
  if (state.phase !== 'playing' || state.players.length === 0) return null;

  const player = state.players[state.currentTurn];
  if (!player) return null;

  let dice: number;
  if (forcedDice !== undefined && forcedDice >= 1 && forcedDice <= 6) {
    dice = Math.floor(forcedDice);
  } else {
    const rolled = nextSeededDice(state.rngState);
    state.rngState = rolled.nextState;
    dice = rolled.dice;
  }

  state.turnCount += 1;
  const from = player.position;

  if (dice === 6) {
    player.sixesRolled += 1;
    state.consecutiveSixes += 1;
  } else {
    state.consecutiveSixes = 0;
  }

  // Three consecutive 6s cancel the turn!
  if (state.consecutiveSixes >= CFG.MAX_CONSECUTIVE_SIXES) {
    state.consecutiveSixes = 0;
    const nextTurn = (state.currentTurn + 1) % state.players.length;
    const summaryBn = `🎲 টানা ৩ বার ছক্কা! ${player.nameBn}-এর এই চাল বাতিল।`;
    const record: SnakesLaddersRollRecord = {
      playerIndex: player.index,
      color: player.color,
      dice,
      from,
      landedSquare: from,
      to: from,
      stepPath: [],
      jumpKind: null,
      overshoot: false,
      blockedNeedSix: false,
      threeSixesCancelled: true,
      extraTurn: false,
      won: false,
      summaryBn,
    };
    state.currentTurn = nextTurn;
    state.lastRoll = record;
    state.messageBn = summaryBn;
    return record;
  }

  // Optional "Start on 6" rule when player is still at 0
  if (state.requireSixToStart && from === 0 && dice !== 6) {
    const nextTurn = (state.currentTurn + 1) % state.players.length;
    const summaryBn = `🎲 ${player.nameBn} তুলেছেন ${bnNum(dice)} — শুরু করতে ছক্কা (৬) লাগবে!`;
    const record: SnakesLaddersRollRecord = {
      playerIndex: player.index,
      color: player.color,
      dice,
      from,
      landedSquare: 0,
      to: 0,
      stepPath: [],
      jumpKind: null,
      overshoot: false,
      blockedNeedSix: true,
      threeSixesCancelled: false,
      extraTurn: false,
      won: false,
      summaryBn,
    };
    state.currentTurn = nextTurn;
    state.lastRoll = record;
    state.messageBn = summaryBn;
    return record;
  }

  // Exact-100 rule: overshoot cannot move
  const target = state.requireSixToStart && from === 0 && dice === 6 ? 1 : from + dice;
  if (target > CFG.BOARD_CELLS) {
    const extraTurn = dice === 6;
    const needed = CFG.BOARD_CELLS - from;
    const summaryBn = `🎲 ${player.nameBn} তুলেছেন ${bnNum(dice)} — ১০০-এ পৌঁছাতে ঠিক ${bnNum(needed)} দরকার!`;
    const record: SnakesLaddersRollRecord = {
      playerIndex: player.index,
      color: player.color,
      dice,
      from,
      landedSquare: from,
      to: from,
      stepPath: [],
      jumpKind: null,
      overshoot: true,
      blockedNeedSix: false,
      threeSixesCancelled: false,
      extraTurn,
      won: false,
      summaryBn,
    };
    if (!extraTurn) {
      state.currentTurn = (state.currentTurn + 1) % state.players.length;
    }
    state.lastRoll = record;
    state.messageBn = summaryBn;
    return record;
  }

  // Build step-by-step hop path
  const stepPath: number[] = [];
  const startStep = from === 0 ? 1 : from + 1;
  for (let sq = startStep; sq <= target; sq++) {
    stepPath.push(sq);
  }

  let finalSquare = target;
  let jumpKind: 'ladder' | 'snake' | null = null;

  const ladder = CFG.LADDERS.find((l) => l.from === target);
  const snake = CFG.SNAKES.find((s) => s.from === target);

  if (ladder) {
    finalSquare = ladder.to;
    jumpKind = 'ladder';
    player.laddersClimbed += 1;
  } else if (snake) {
    finalSquare = snake.to;
    jumpKind = 'snake';
    player.snakesHit += 1;
  }

  player.position = finalSquare;
  state.rankings = computeRankings(state.players);

  const won = finalSquare === CFG.BOARD_CELLS;
  const extraTurn = !won && dice === 6;

  let summaryBn: string;
  if (won) {
    summaryBn = `🏆 ${player.nameBn} ১০০ নম্বর ঘরে পৌঁছে বিজয়ী হয়েছেন!`;
  } else if (jumpKind === 'ladder') {
    summaryBn = `🪜 দারুণ! ${player.nameBn} মই বেয়ে ${bnNum(target)} → ${bnNum(finalSquare)} ঘরে উঠেছেন!${extraTurn ? ' (আবার চাল!)' : ''}`;
  } else if (jumpKind === 'snake') {
    summaryBn = `🐍 হায়! ${player.nameBn}-কে সাপে কেটেছে: ${bnNum(target)} → ${bnNum(finalSquare)}!${extraTurn ? ' (ছক্কায় আবার চাল!)' : ''}`;
  } else if (extraTurn) {
    summaryBn = `🎲 ছক্কা! ${player.nameBn} পৌঁছেছেন ${bnNum(finalSquare)} ঘরে — আবার চাল নিন!`;
  } else {
    summaryBn = `🎲 ${player.nameBn} তুলেছেন ${bnNum(dice)} → ঘর ${bnNum(finalSquare)}।`;
  }

  if (won) {
    state.phase = 'finished';
    state.winnerIndex = player.index;
  } else if (!extraTurn) {
    state.currentTurn = (state.currentTurn + 1) % state.players.length;
    state.consecutiveSixes = 0;
  }

  const record: SnakesLaddersRollRecord = {
    playerIndex: player.index,
    color: player.color,
    dice,
    from,
    landedSquare: target,
    to: finalSquare,
    stepPath,
    jumpKind,
    overshoot: false,
    blockedNeedSix: false,
    threeSixesCancelled: false,
    extraTurn,
    won,
    summaryBn,
  };

  state.lastRoll = record;
  state.messageBn = summaryBn;
  return record;
}

export function computeSnakesLaddersHash(state: SnakesLaddersState): string {
  const parts = [
    state.phase,
    state.currentTurn,
    state.consecutiveSixes,
    state.turnCount,
    state.rngState,
    state.winnerIndex ?? -1,
    ...state.players.map((p) => `${p.color}:${p.position}:${p.laddersClimbed}:${p.snakesHit}`),
  ];
  const str = parts.join('|');
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}
