import assert from 'node:assert/strict';
import {
  createMatchState,
  replayMatch,
  type MatchConfig,
  type ShotInput,
} from '@gram-bangla/shared/pen-fight';

const BASE_CONFIG: MatchConfig = {
  seed: 20260420,
  mode: 'pvp',
  arena: 'open',
  difficulty: 'medium',
  penStyle: 'balanced',
  eraserEnabled: true,
  winScore: 3,
};

// Multi-shot sequence exercising off-center spin, center eraser, pen collisions, and edge saves
const SAMPLE_SHOTS: readonly ShotInput[] = [
  { turn: 0, grabLocalOffset: -24, angle: 0.08, power: 0.85 },
  { turn: 1, grabLocalOffset: 18, angle: Math.PI - 0.14, power: 0.92 },
  { turn: 0, grabLocalOffset: 12, angle: -0.05, power: 0.98 },
  { turn: 1, grabLocalOffset: -15, angle: Math.PI + 0.09, power: 0.78 },
  { turn: 0, grabLocalOffset: 0, angle: 0.02, power: 1.0 },
  { turn: 1, grabLocalOffset: 22, angle: Math.PI - 0.03, power: 0.88 },
];

function snapshotResult(state: ReturnType<typeof replayMatch>) {
  return {
    phase: state.phase,
    turn: state.turn,
    round: state.round,
    rally: state.rally,
    scores: [...state.scores],
    stats: { ...state.stats },
    rngState: state.rngState,
    pens: state.pens.map((p) => ({
      owner: p.owner,
      x: p.x,
      y: p.y,
      theta: p.theta,
      vx: p.vx,
      vy: p.vy,
      omega: p.omega,
      edgeSavesLeft: p.edgeSavesLeft,
      falling: p.falling,
      out: p.out,
    })),
  };
}

// 1. Same seed + same shots run twice => identical final pen positions, angles, and score
const run1 = snapshotResult(replayMatch(BASE_CONFIG, SAMPLE_SHOTS));
const run2 = snapshotResult(replayMatch(BASE_CONFIG, SAMPLE_SHOTS));
assert.deepEqual(run1, run2, 'Two identical replays must yield bit-for-bit identical final state');

// 2. Refresh-rate invariance: 60Hz frame cadence vs 120Hz frame cadence => identical final state
const run60Hz = snapshotResult(replayMatch(BASE_CONFIG, SAMPLE_SHOTS, { frameDt: 1 / 60 }));
const run120Hz = snapshotResult(replayMatch(BASE_CONFIG, SAMPLE_SHOTS, { frameDt: 1 / 120 }));
assert.deepEqual(
  run60Hz,
  run120Hz,
  '60Hz and 120Hz frame cadences must produce identical deterministic physics results',
);

// 3. Seed sensitivity: different seeds must produce different round-start placements
const seedA = createMatchState({ ...BASE_CONFIG, seed: 1001 }, false);
const seedB = createMatchState({ ...BASE_CONFIG, seed: 2002 }, false);
assert.notEqual(
  seedA.pens[0].y,
  seedB.pens[0].y,
  'Different seeds must produce different initial pen placement',
);

// 4. Deterministic AI mode replay: same seed + same player shots => identical AI responses & outcome
const aiConfig: MatchConfig = {
  ...BASE_CONFIG,
  mode: 'ai',
  difficulty: 'hard',
  arena: 'rails',
};
const aiPlayerShots: readonly ShotInput[] = [
  { turn: 0, grabLocalOffset: -10, angle: 0.05, power: 0.82 },
  { turn: 0, grabLocalOffset: 16, angle: -0.1, power: 0.9 },
];
const aiRun1 = snapshotResult(replayMatch(aiConfig, aiPlayerShots));
const aiRun2 = snapshotResult(replayMatch(aiConfig, aiPlayerShots));
assert.deepEqual(aiRun1, aiRun2, 'AI mode replay must also be 100% deterministic from seed');

// 5. Knockout scoring replay: verify score & round progression are identical across runs
const koConfig: MatchConfig = {
  ...BASE_CONFIG,
  arena: 'quick',
  eraserEnabled: false,
};
const koShots: readonly ShotInput[] = [
  { turn: 0, grabLocalOffset: 0, angle: Math.PI, power: 1.0 }, // P1 knocks self off left edge -> P2 scores!
  { turn: 1, grabLocalOffset: 0, angle: 0, power: 1.0 },       // Next round P2 knocks self off right edge -> P1 scores!
];
const koRun1 = snapshotResult(replayMatch(koConfig, koShots));
const koRun2 = snapshotResult(replayMatch(koConfig, koShots));
assert.deepEqual(koRun1, koRun2, 'Knockout & round transition replay must be identical');
assert.ok(koRun1.scores[0] + koRun1.scores[1] >= 1, 'Expected at least 1 knockout point scored');

console.log('PEN_FIGHT_REPLAY_DETERMINISM_PASSED (5/5 assertions)');
console.log(
  'Final state sample:',
  JSON.stringify({
    rallyRun: {
      scores: run1.scores,
      round: run1.round,
      rally: run1.rally,
      p0: { x: Number(run1.pens[0].x.toFixed(4)), y: Number(run1.pens[0].y.toFixed(4)), theta: Number(run1.pens[0].theta.toFixed(4)) },
      p1: { x: Number(run1.pens[1].x.toFixed(4)), y: Number(run1.pens[1].y.toFixed(4)), theta: Number(run1.pens[1].theta.toFixed(4)) },
    },
    koRun: {
      scores: koRun1.scores,
      round: koRun1.round,
    },
  }),
);
