import {
  HOME_PROGRESS,
  LAST_MAIN_TRACK_PROGRESS,
  MAIN_TRACK_LENGTH,
  getGlobalTrackIndex,
  isSafeTrackIndex,
} from './board';
import { nextSeededRandom } from './rng';
import { getLegalTokenIds } from './rules';
import type { AiDifficulty, LudoState } from './types';

export const LUDO_AI_LABELS_BN: Record<AiDifficulty, string> = {
  easy: 'সহজ',
  medium: 'মাঝারি',
  hard: 'কঠিন',
};

function countOpponentThreateningSquare(
  state: LudoState,
  selfIdx: number,
  trackIndex: number,
): number {
  if (isSafeTrackIndex(trackIndex)) return 0;

  let threats = 0;
  for (let oppIdx = 0; oppIdx < state.players.length; oppIdx++) {
    if (oppIdx === selfIdx) continue;
    const opp = state.players[oppIdx];
    for (const t of opp.tokens) {
      const oppTrack = getGlobalTrackIndex(opp.color, t.progress);
      if (oppTrack === null) continue;
      const dist = (trackIndex - oppTrack + MAIN_TRACK_LENGTH) % MAIN_TRACK_LENGTH;
      if (dist >= 1 && dist <= 6 && t.progress + dist <= LAST_MAIN_TRACK_PROGRESS) {
        threats += 1;
      }
    }
  }
  return threats;
}

function countOpponentsAheadInRange(
  state: LudoState,
  selfIdx: number,
  trackIndex: number,
): number {
  let targets = 0;
  for (let oppIdx = 0; oppIdx < state.players.length; oppIdx++) {
    if (oppIdx === selfIdx) continue;
    const opp = state.players[oppIdx];
    for (const t of opp.tokens) {
      const oppTrack = getGlobalTrackIndex(opp.color, t.progress);
      if (oppTrack === null || isSafeTrackIndex(oppTrack)) continue;
      const dist = (oppTrack - trackIndex + MAIN_TRACK_LENGTH) % MAIN_TRACK_LENGTH;
      if (dist >= 1 && dist <= 6) {
        targets += 1;
      }
    }
  }
  return targets;
}

function scoreMove(state: LudoState, tokenId: number, difficulty: AiDifficulty): number {
  const dice = state.currentDice ?? 0;
  const selfIdx = state.turnIndex;
  const player = state.players[selfIdx];
  const token = player.tokens[tokenId];

  const fromProgress = token.progress;
  const toProgress = fromProgress === -1 ? 0 : fromProgress + dice;
  const fromTrack = getGlobalTrackIndex(player.color, fromProgress);
  const toTrack = getGlobalTrackIndex(player.color, toProgress);

  let score = 0;

  // 1. Exact roll reaching final home triangle
  if (toProgress === HOME_PROGRESS) {
    score += 180;
  }

  // 2. Entering the safe colored home column
  if (fromProgress <= LAST_MAIN_TRACK_PROGRESS && toProgress > LAST_MAIN_TRACK_PROGRESS) {
    score += 95;
  }

  // 3. Leaving base on a 6
  if (fromProgress === -1 && dice === 6) {
    score += 90;
  }

  // 4. Capture evaluation (ignoring safe squares)
  if (toTrack !== null && !isSafeTrackIndex(toTrack)) {
    for (let oppIdx = 0; oppIdx < state.players.length; oppIdx++) {
      if (oppIdx === selfIdx) continue;
      const opp = state.players[oppIdx];
      for (const oppToken of opp.tokens) {
        if (getGlobalTrackIndex(opp.color, oppToken.progress) === toTrack) {
          score += 140 + (difficulty === 'hard' ? oppToken.progress * 1.4 : 0);
        }
      }
    }
  }

  // 5. Safe square preference
  if (toTrack !== null && isSafeTrackIndex(toTrack)) {
    score += 55;
  }

  // 6. General progress forward
  score += Math.max(0, toProgress) * 0.7;

  // 7. Hard AI tactical extras: danger avoidance, leaving safe penalty, and blocking/chasing opponents
  if (difficulty === 'hard') {
    if (fromTrack !== null) {
      const currentThreats = countOpponentThreateningSquare(state, selfIdx, fromTrack);
      if (currentThreats > 0) {
        score += 75 + currentThreats * 20; // Escape capture range!
      }
      if (isSafeTrackIndex(fromTrack) && toTrack !== null && !isSafeTrackIndex(toTrack)) {
        score -= 22; // Reluctant to leave a safe square unless worthwhile
      }
    }

    if (toTrack !== null) {
      const landingThreats = countOpponentThreateningSquare(state, selfIdx, toTrack);
      if (landingThreats > 0) {
        score -= 68 + landingThreats * 22 + toProgress * 0.5; // Avoid capture range!
      }
      const chaseTargets = countOpponentsAheadInRange(state, selfIdx, toTrack);
      score += chaseTargets * 24; // Pressure / block opponent tokens ahead
    }
  }

  return score;
}

/**
 * Pure seeded AI token selector for Ludo.
 * - Easy: mostly random (75% random legal move)
 * - Medium: capture / safe / leave-base / home heuristics
 * - Hard: adds danger avoidance & opponent blocking/pursuit
 */
export function chooseLudoAiMove(
  state: LudoState,
  difficulty: AiDifficulty,
): { tokenId: number | null; nextRngState: number } {
  const legal = getLegalTokenIds(state);
  if (legal.length === 0) {
    return { tokenId: null, nextRngState: state.rngState };
  }

  let rngState = state.rngState;
  const draw = () => {
    const r = nextSeededRandom(rngState);
    rngState = r.nextState;
    return r.value;
  };

  if (legal.length === 1) {
    return { tokenId: legal[0], nextRngState: rngState };
  }

  if (difficulty === 'easy' && draw() < 0.75) {
    const idx = Math.floor(draw() * legal.length);
    return { tokenId: legal[idx], nextRngState: rngState };
  }

  const scored = legal.map((tokenId) => ({
    tokenId,
    score: scoreMove(state, tokenId, difficulty),
  }));
  scored.sort((a, b) => b.score - a.score);

  const bestScore = scored[0].score;
  const tiedBest = scored.filter((item) => Math.abs(item.score - bestScore) < 1e-6);
  const pick = tiedBest[Math.floor(draw() * tiedBest.length)];
  return { tokenId: pick.tokenId, nextRngState: rngState };
}
