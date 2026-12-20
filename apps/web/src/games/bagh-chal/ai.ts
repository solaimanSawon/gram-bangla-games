import { BAGH_CHAL_BOARD } from './board';
import { nextSeededRandom } from './rng';
import { applyMove, getAllLegalMoves, getBlockedTigerPoints } from './rules';
import type { AiDifficulty, BaghChalMove, BaghChalState, Side } from './types';

export interface BaghChalAiPreset {
  labelBn: string;
  depth: number;
  /** Extra ply used when branching factor is small (<= 14 legal moves) so Hard stays < 1s. */
  narrowBranchDepth: number;
  mistakeRate: number;
}

export const BAGH_CHAL_AI_CONFIG: Record<AiDifficulty, BaghChalAiPreset> = {
  easy: { labelBn: 'সহজ', depth: 1, narrowBranchDepth: 1, mistakeRate: 0.36 },
  medium: { labelBn: 'মাঝারি', depth: 2, narrowBranchDepth: 2, mistakeRate: 0.14 },
  hard: { labelBn: 'কঠিন', depth: 3, narrowBranchDepth: 4, mistakeRate: 0.0 },
} as const;

const WIN_SCORE = 100_000;

// Positional value of each intersection (higher degree / central intersections are stronger)
const POINT_STRENGTH: readonly number[] = BAGH_CHAL_BOARD.points.map((pt) => {
  const degree = BAGH_CHAL_BOARD.adjacency[pt.id].length;
  const isCornerOrEdge = pt.x === 0 || pt.x === 4 || pt.y === 0 || pt.y === 4;
  return degree * 2 + (isCornerOrEdge ? 1 : 4);
});

/**
 * Heuristic evaluation from Tiger's perspective (+ favors Tigers, - favors Goats):
 * 1. Captured goats (dominant, scales steeply toward 5)
 * 2. Tiger mobility & blocked tigers (trapped tigers heavily favor Goats)
 * 3. Goat grouping / cluster cohesion & immediate capture vulnerabilities
 */
function evaluateForTiger(state: BaghChalState, depthRemaining: number): number {
  if (state.status === 'won') {
    return state.winner === 'tiger' ? WIN_SCORE + depthRemaining : -(WIN_SCORE + depthRemaining);
  }
  if (state.status === 'draw') {
    return 0;
  }

  const { board } = state;

  // 1. Captured goats (massive tiger advantage, exponential pressure near 5)
  let score = state.goatsCaptured * 260 + state.goatsCaptured * state.goatsCaptured * 35;

  // 2. Tiger mobility, blocked tigers, and active capture threats
  let tigerMobility = 0;
  let tigerCaptureThreats = 0;
  let blockedTigers = 0;

  // Track which goats are currently threatened by a tiger jump
  const threatenedGoats = new Set<number>();

  for (let id = 0; id < board.length; id++) {
    if (board[id] !== 'tiger') continue;

    let steps = 0;
    for (const nb of BAGH_CHAL_BOARD.adjacency[id]) {
      if (board[nb] === null) steps += 1;
    }

    let caps = 0;
    for (const j of BAGH_CHAL_BOARD.jumpsFrom[id]) {
      if (board[j.over] === 'goat' && board[j.to] === null) {
        caps += 1;
        threatenedGoats.add(j.over);
      }
    }

    if (steps === 0 && caps === 0) {
      blockedTigers += 1;
    } else {
      tigerMobility += steps + caps * 2;
      tigerCaptureThreats += caps;
      score += POINT_STRENGTH[id] * 1.4;
    }
  }

  score += tigerMobility * 11;
  score += tigerCaptureThreats * 48;
  // Blocked tigers strongly favor goats (escalating sharply as 3-4 tigers get boxed in)
  score -= blockedTigers * 145 + blockedTigers * blockedTigers * 38;

  // 3. Goat grouping (friendly neighbor cohesion + safe edge backing + avoiding hanging goats)
  let goatCohesion = 0;
  let safeEdgeGoats = 0;
  for (let id = 0; id < board.length; id++) {
    if (board[id] !== 'goat') continue;
    const pt = BAGH_CHAL_BOARD.points[id];
    const onOuterRim = pt.x === 0 || pt.x === 4 || pt.y === 0 || pt.y === 4;
    if (onOuterRim) safeEdgeGoats += 1;

    let friendlyNeighbors = 0;
    for (const nb of BAGH_CHAL_BOARD.adjacency[id]) {
      if (board[nb] === 'goat') friendlyNeighbors += 1;
    }
    goatCohesion += friendlyNeighbors;
  }

  score -= goatCohesion * 7.5;
  score -= safeEdgeGoats * 5;
  score += threatenedGoats.size * 34;

  return score;
}

function orderMoves(state: BaghChalState, moves: BaghChalMove[]): BaghChalMove[] {
  const blockedBefore = getBlockedTigerPoints(state.board).length;
  return moves.slice().sort((a, b) => {
    const priority = (m: BaghChalMove): number => {
      if (m.kind === 'capture') return 2000 + POINT_STRENGTH[m.to];
      if (m.kind === 'place') {
        let p = POINT_STRENGTH[m.to];
        // Prioritize placements adjacent to tigers (blocking) or goats (grouping)
        for (const nb of BAGH_CHAL_BOARD.adjacency[m.to]) {
          if (state.board[nb] === 'tiger') p += 18;
          else if (state.board[nb] === 'goat') p += 8;
        }
        // Extra bonus if landing blocks an active tiger capture
        for (let id = 0; id < state.board.length; id++) {
          if (state.board[id] !== 'tiger') continue;
          for (const j of BAGH_CHAL_BOARD.jumpsFrom[id]) {
            if (j.to === m.to && state.board[j.over] === 'goat') {
              p += 65;
            }
          }
        }
        return 500 + p;
      }
      // Step move
      let p = POINT_STRENGTH[m.to] - POINT_STRENGTH[m.from] * 0.3;
      if (m.side === 'goat') {
        for (const nb of BAGH_CHAL_BOARD.adjacency[m.to]) {
          if (state.board[nb] === 'tiger') p += 14 + blockedBefore * 4;
          else if (state.board[nb] === 'goat') p += 6;
        }
      }
      return 300 + p;
    };
    return priority(b) - priority(a);
  });
}

function alphaBeta(
  state: BaghChalState,
  depth: number,
  alpha: number,
  beta: number,
  perspective: Side,
): number {
  if (depth === 0 || state.status !== 'playing') {
    const tigerScore = evaluateForTiger(state, depth);
    return perspective === 'tiger' ? tigerScore : -tigerScore;
  }

  const moves = orderMoves(state, getAllLegalMoves(state));
  if (moves.length === 0) {
    const tigerScore = evaluateForTiger(state, depth);
    return perspective === 'tiger' ? tigerScore : -tigerScore;
  }

  const maximizing = state.turn === perspective;

  if (maximizing) {
    let best = -Infinity;
    for (const move of moves) {
      const next = applyMove(state, move);
      const val = alphaBeta(next, depth - 1, alpha, beta, perspective);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  }

  let best = Infinity;
  for (const move of moves) {
    const next = applyMove(state, move);
    const val = alphaBeta(next, depth - 1, alpha, beta, perspective);
    if (val < best) best = val;
    if (best < beta) beta = best;
    if (beta <= alpha) break;
  }
  return best;
}

/**
 * Pure deterministic AI move selector supporting BOTH sides (Goats & Tigers).
 * Uses Minimax + Alpha-Beta pruning and a seeded RNG for tie-breaking / mistakes.
 */
export function chooseAiMove(
  state: BaghChalState,
  difficulty: AiDifficulty,
): { move: BaghChalMove | null; nextRngState: number } {
  if (state.status !== 'playing') {
    return { move: null, nextRngState: state.rngState };
  }

  const preset = BAGH_CHAL_AI_CONFIG[difficulty];
  const ordered = orderMoves(state, getAllLegalMoves(state));
  if (ordered.length === 0) {
    return { move: null, nextRngState: state.rngState };
  }

  const searchDepth =
    ordered.length <= 14 ? preset.narrowBranchDepth : preset.depth;

  let rngState = state.rngState;
  const draw = () => {
    const r = nextSeededRandom(rngState);
    rngState = r.nextState;
    return r.value;
  };

  const perspective = state.turn;
  const scored: Array<{ move: BaghChalMove; score: number }> = [];

  for (const move of ordered) {
    const next = applyMove(state, move);
    const score = alphaBeta(next, searchDepth - 1, -Infinity, Infinity, perspective);
    scored.push({ move, score });
  }

  scored.sort((a, b) => b.score - a.score);

  // Controlled mistake rate for easy / medium difficulties (seeded)
  if (preset.mistakeRate > 0 && scored.length > 1 && draw() < preset.mistakeRate) {
    const poolSize = Math.min(scored.length, difficulty === 'easy' ? 6 : 3);
    const pickIndex = Math.floor(draw() * poolSize);
    return { move: scored[pickIndex].move, nextRngState: rngState };
  }

  // Deterministic seeded tie-breaking among equally optimal moves
  const bestScore = scored[0].score;
  const bestMoves = scored.filter((item) => Math.abs(item.score - bestScore) < 1e-6);
  const chosenIndex = Math.floor(draw() * bestMoves.length);
  return { move: bestMoves[chosenIndex].move, nextRngState: rngState };
}
