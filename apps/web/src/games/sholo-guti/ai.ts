import { SHOLO_GUTI_BOARD } from './board';
import { nextSeededRandom } from './rng';
import { applyMove, countPieces, getAllLegalMoves, getOpponent } from './rules';
import type { AiDifficulty, Player, SholoGutiMove, SholoGutiState } from './types';

export interface SholoGutiAiPreset {
  labelBn: string;
  depth: number;
  mistakeRate: number;
}

export const SHOLO_GUTI_AI_CONFIG: Record<AiDifficulty, SholoGutiAiPreset> = {
  easy: { labelBn: 'সহজ', depth: 1, mistakeRate: 0.35 },
  medium: { labelBn: 'মাঝারি', depth: 2, mistakeRate: 0.12 },
  hard: { labelBn: 'কঠিন', depth: 3, mistakeRate: 0.0 },
} as const;

const WIN_SCORE = 100_000;

// Precomputed positional weights (favor center grid control & active intersections)
const POSITIONAL_WEIGHTS: readonly number[] = SHOLO_GUTI_BOARD.points.map((pt) => {
  const degreeBonus = SHOLO_GUTI_BOARD.adjacency[pt.id].length * 1.4;
  if (pt.region !== 'grid') return degreeBonus * 0.5;
  const distFromCenter = Math.abs(pt.x - 2) + Math.abs(pt.y - 4);
  return (4 - distFromCenter) * 3.5 + degreeBonus;
});

function evaluateState(state: SholoGutiState, perspective: Player, depthRemaining: number): number {
  if (state.status === 'won') {
    return state.winner === perspective ? WIN_SCORE + depthRemaining : -(WIN_SCORE + depthRemaining);
  }
  if (state.status === 'draw') {
    return 0;
  }

  const enemy = getOpponent(perspective);
  const myPieces = countPieces(state.board, perspective);
  const enemyPieces = countPieces(state.board, enemy);

  let score = (myPieces - enemyPieces) * 120;

  // Positional control & immediate tactical mobility
  for (let id = 0; id < state.board.length; id++) {
    const cell = state.board[id];
    if (cell === null) continue;
    const sign = cell === perspective ? 1 : -1;
    score += sign * POSITIONAL_WEIGHTS[id];

    // Count free adjacent steps for mobility
    let openNeighbors = 0;
    for (const nb of SHOLO_GUTI_BOARD.adjacency[id]) {
      if (state.board[nb] === null) openNeighbors += 1;
    }
    score += sign * openNeighbors * 1.5;
  }

  return score;
}

/**
 * Order moves for strong alpha-beta pruning cutoffs:
 * multi-captures first, then single captures, then central steps.
 */
function orderMoves(moves: SholoGutiMove[]): SholoGutiMove[] {
  return moves.slice().sort((a, b) => {
    const scoreA =
      a.kind === 'capture'
        ? 1000 + a.captured.length * 200 + POSITIONAL_WEIGHTS[a.path[a.path.length - 1]]
        : POSITIONAL_WEIGHTS[a.to];
    const scoreB =
      b.kind === 'capture'
        ? 1000 + b.captured.length * 200 + POSITIONAL_WEIGHTS[b.path[b.path.length - 1]]
        : POSITIONAL_WEIGHTS[b.to];
    return scoreB - scoreA;
  });
}

function alphaBeta(
  state: SholoGutiState,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  perspective: Player,
): number {
  if (depth === 0 || state.status !== 'playing') {
    return evaluateState(state, perspective, depth);
  }

  const moves = orderMoves(getAllLegalMoves(state));
  if (moves.length === 0) {
    return evaluateState(state, perspective, depth);
  }

  if (maximizing) {
    let best = -Infinity;
    for (const move of moves) {
      const next = applyMove(state, move);
      const val = alphaBeta(next, depth - 1, alpha, beta, false, perspective);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  }

  let best = Infinity;
  for (const move of moves) {
    const next = applyMove(state, move);
    const val = alphaBeta(next, depth - 1, alpha, beta, true, perspective);
    if (val < best) best = val;
    if (best < beta) beta = best;
    if (beta <= alpha) break;
  }
  return best;
}

/**
 * Selects a legal Sholo Guti move (including multi-jump capture chains as single moves)
 * using Minimax with Alpha-Beta pruning and a pure seeded RNG for tie-breaking / mistakes.
 */
export function chooseAiMove(
  state: SholoGutiState,
  difficulty: AiDifficulty,
): { move: SholoGutiMove | null; nextRngState: number } {
  if (state.status !== 'playing') {
    return { move: null, nextRngState: state.rngState };
  }

  const preset = SHOLO_GUTI_AI_CONFIG[difficulty];
  const ordered = orderMoves(getAllLegalMoves(state));
  if (ordered.length === 0) {
    return { move: null, nextRngState: state.rngState };
  }

  let rngState = state.rngState;
  const draw = () => {
    const r = nextSeededRandom(rngState);
    rngState = r.nextState;
    return r.value;
  };

  const perspective = state.turn;
  const scored: Array<{ move: SholoGutiMove; score: number }> = [];

  for (const move of ordered) {
    const next = applyMove(state, move);
    const score = alphaBeta(next, preset.depth - 1, -Infinity, Infinity, false, perspective);
    scored.push({ move, score });
  }

  scored.sort((a, b) => b.score - a.score);

  // Controlled mistake rate for easy / medium difficulties (seeded)
  if (preset.mistakeRate > 0 && scored.length > 1 && draw() < preset.mistakeRate) {
    const poolSize = Math.min(scored.length, difficulty === 'easy' ? 6 : 3);
    const pickIndex = Math.floor(draw() * poolSize);
    return { move: scored[pickIndex].move, nextRngState: rngState };
  }

  // Tie-break among equally best moves using seeded RNG
  const bestScore = scored[0].score;
  const bestMoves = scored.filter((item) => Math.abs(item.score - bestScore) < 1e-6);
  const chosenIndex = Math.floor(draw() * bestMoves.length);
  return { move: bestMoves[chosenIndex].move, nextRngState: rngState };
}
