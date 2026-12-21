import assert from 'node:assert/strict';
import {
  CARROM_CONFIG as CFG,
  computeCarromStateHash,
  createCarromMatch,
  isStrikerPositionValid,
  planCarromAiShot,
  replayCarromMatch,
  simulateCarromShotToSettle,
  startNextBoard,
  type CarromShotInput,
  type CarromState,
} from '@gram-bangla/shared/carrom';

function clearBoardExcept(
  state: CarromState,
  keep: { id: string; x: number; y: number }[],
): void {
  const keepMap = new Map(keep.map((k) => [k.id, k]));
  for (const c of state.coins) {
    const spec = keepMap.get(c.id);
    if (spec) {
      c.pocketed = false;
      c.x = spec.x;
      c.y = spec.y;
      c.vx = 0;
      c.vy = 0;
    } else {
      c.pocketed = true;
      c.vx = 0;
      c.vy = 0;
    }
  }
}

// ============================================================================
// Suite 1: Initial 19-coin center rack (9W + 9B + 1Q), zero overlap, zero jitter
// ============================================================================
{
  const s1 = createCarromMatch({ seed: 111, mode: 'pvp', difficulty: 'medium' }, false);
  const s2 = createCarromMatch({ seed: 99999, mode: 'pvp', difficulty: 'hard' }, false);

  assert.equal(s1.coins.length, 19, 'Must have 19 coins total');
  assert.equal(s1.coins.filter((c) => c.kind === 'white').length, 9, 'Must have 9 white coins');
  assert.equal(s1.coins.filter((c) => c.kind === 'black').length, 9, 'Must have 9 black coins');
  assert.equal(s1.coins.filter((c) => c.kind === 'queen').length, 1, 'Must have 1 red queen');

  const queen = s1.coins.find((c) => c.kind === 'queen')!;
  assert.equal(queen.x, CFG.CENTER);
  assert.equal(queen.y, CFG.CENTER);

  // Zero placement jitter across different seeds
  for (let i = 0; i < s1.coins.length; i++) {
    assert.equal(s1.coins[i].x, s2.coins[i].x, `Zero jitter X for coin ${s1.coins[i].id}`);
    assert.equal(s1.coins[i].y, s2.coins[i].y, `Zero jitter Y for coin ${s1.coins[i].id}`);
  }

  // Zero pairwise overlap
  for (let i = 0; i < s1.coins.length; i++) {
    for (let j = i + 1; j < s1.coins.length; j++) {
      const a = s1.coins[i];
      const b = s1.coins[j];
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      assert.ok(dist >= a.radius + b.radius, `Coins ${a.id} & ${b.id} overlap (${dist})`);
    }
  }
}

// ============================================================================
// Suite 2: Direct shot pockets own coin (+10 points, keep turn)
// ============================================================================
{
  const state = createCarromMatch({ seed: 42, mode: 'pvp', difficulty: 'medium' }, false);
  const topRight = CFG.POCKETS[1]; // (652, 68)
  const strikerX = 360;
  const strikerY = CFG.BASELINE_Y[0]; // 584

  // Place white coin w1 directly on the straight line from striker to topRight pocket
  const dx = topRight.x - strikerX;
  const dy = topRight.y - strikerY;
  const angle = Math.atan2(dy, dx);
  const coinX = strikerX + dx * 0.72;
  const coinY = strikerY + dy * 0.72;

  // Keep a second white & black coin safely aside so board does not end immediately
  clearBoardExcept(state, [
    { id: 'w1', x: coinX, y: coinY },
    { id: 'w2', x: 180, y: 360 },
    { id: 'b1', x: 180, y: 260 },
    { id: 'queen', x: 180, y: 180 },
  ]);

  const res = simulateCarromShotToSettle(state, {
    turn: 0,
    strikerX,
    angle,
    power: 0.72,
  });

  const w1 = state.coins.find((c) => c.id === 'w1')!;
  assert.equal(w1.pocketed, true, 'Direct shot must pocket w1');
  assert.equal(state.scores[0], 10, 'Pocketing own coin must award 10 points');
  assert.equal(state.turn, 0, 'Pocketing own coin must grant extra turn');
  assert.ok(
    res.events.some((e) => e.type === 'pocket' && e.kind === 'white'),
    'Must emit pocket event for white coin',
  );
}

// ============================================================================
// Suite 3: Cushion bounce reflects striker cleanly inside board boundaries
// ============================================================================
{
  const state = createCarromMatch({ seed: 7, mode: 'pvp', difficulty: 'medium' }, false);
  clearBoardExcept(state, [
    { id: 'w1', x: 150, y: 360 },
    { id: 'b1', x: 150, y: 260 },
  ]);

  // Shoot striker up-right into right cushion (reaches opposite half -> legal non-foul shot)
  const res = simulateCarromShotToSettle(state, {
    turn: 0,
    strikerX: 460,
    angle: -Math.PI / 4,
    power: 0.75,
  });

  assert.ok(
    res.events.some((e) => e.type === 'cushion_hit'),
    'Must emit cushion_hit event',
  );
  assert.ok(
    state.striker.x >= CFG.PLAY_MIN && state.striker.x <= CFG.PLAY_MAX,
    'Striker X must remain within playable bounds',
  );
  assert.ok(
    state.striker.y >= CFG.PLAY_MIN && state.striker.y <= CFG.PLAY_MAX,
    'Striker Y must remain within playable bounds',
  );
  assert.equal(state.lastFoulBn, null, 'Reaching opposite half with cushion bounce is not a foul');
  assert.equal(state.turn, 1, 'Turn passes after non-pocketing legal shot');
}

// ============================================================================
// Suite 4: Striker pocket foul (-10 points + return previously pocketed coin + foul-shot coin)
// ============================================================================
{
  const state = createCarromMatch({ seed: 12, mode: 'pvp', difficulty: 'medium' }, false);
  // Give player 0 one previously pocketed coin and +10 score
  clearBoardExcept(state, [
    { id: 'w1', x: 360, y: 360 },
    { id: 'b1', x: 500, y: 360 },
  ]);
  state.scores[0] = 10;
  state.boardScores[0] = 10;
  state.pocketedOwnCount[0] = 1;

  // Aim striker straight into top-left pocket (68, 68)
  const topLeft = CFG.POCKETS[0];
  const sx = 240;
  const sy = CFG.BASELINE_Y[0];
  const angle = Math.atan2(topLeft.y - sy, topLeft.x - sx);

  const res = simulateCarromShotToSettle(state, {
    turn: 0,
    strikerX: sx,
    angle,
    power: 0.85,
  });

  assert.ok(
    res.events.some((e) => e.type === 'pocket' && e.kind === 'striker'),
    'Must emit striker pocket event',
  );
  assert.ok(
    res.events.some((e) => e.type === 'foul' && e.owner === 0),
    'Must emit foul event for player 0',
  );
  assert.equal(state.scores[0], 0, 'Striker pocket foul must deduct 10 points (10 -> 0)');
  assert.equal(state.pocketedOwnCount[0], 0, 'One previously pocketed coin must be returned');
  const activeWhites = state.coins.filter((c) => c.kind === 'white' && !c.pocketed).length;
  assert.equal(activeWhites, 2, 'Returned white coin must be back on the board near center');
  assert.equal(state.turn, 1, 'Foul must end turn');
}

// ============================================================================
// Suite 5: No-touch / non-crossing baseline shot foul ends turn
// ============================================================================
{
  const state = createCarromMatch({ seed: 13, mode: 'pvp', difficulty: 'medium' }, false);
  clearBoardExcept(state, [
    { id: 'w1', x: 360, y: 220 },
    { id: 'b1', x: 460, y: 220 },
  ]);

  // Gentle horizontal flick along own baseline (never touches coin, never reaches y < 360)
  const res = simulateCarromShotToSettle(state, {
    turn: 0,
    strikerX: 250,
    angle: 0,
    power: 0.14,
  });

  assert.ok(
    res.events.some((e) => e.type === 'foul' && e.owner === 0),
    'Non-crossing no-touch shot must trigger foul',
  );
  assert.equal(state.turn, 1, 'Foul must pass turn');
}

// ============================================================================
// Suite 6: Queen Cover (+50 on next shot) AND Queen Return (if not covered)
// ============================================================================
{
  // 6A: Queen pocketed on shot 1, covered by own white coin on shot 2 -> +50 (+10 coin = +60)
  const state = createCarromMatch({ seed: 21, mode: 'pvp', difficulty: 'medium' }, false);
  const topLeft = CFG.POCKETS[0];
  const topRight = CFG.POCKETS[1];
  const sy = CFG.BASELINE_Y[0];

  const sx1 = 360;
  const ang1 = Math.atan2(topLeft.y - sy, topLeft.x - sx1);
  const qx = sx1 + (topLeft.x - sx1) * 0.72;
  const qy = sy + (topLeft.y - sy) * 0.72;

  const sx2 = 360;
  const ang2 = Math.atan2(topRight.y - sy, topRight.x - sx2);
  const w1x = sx2 + (topRight.x - sx2) * 0.72;
  const w1y = sy + (topRight.y - sy) * 0.72;

  clearBoardExcept(state, [
    { id: 'queen', x: qx, y: qy },
    { id: 'w1', x: w1x, y: w1y },
    { id: 'w2', x: 360, y: 360 },
    { id: 'b1', x: 200, y: 420 },
  ]);

  simulateCarromShotToSettle(state, { turn: 0, strikerX: sx1, angle: ang1, power: 0.72 });
  assert.equal(state.queenStatus, 'pending_cover', 'Queen must await cover on next shot');
  assert.equal(state.scores[0], 0, 'Queen points must NOT be awarded before cover');
  assert.equal(state.turn, 0, 'Player gets cover shot');

  const coverRes = simulateCarromShotToSettle(state, {
    turn: 0,
    strikerX: sx2,
    angle: ang2,
    power: 0.72,
  });
  assert.equal(state.queenStatus, 'covered', 'Queen must be marked covered');
  assert.equal(state.scores[0], 60, 'Cover shot must award 10 (own coin) + 50 (queen) = 60');
  assert.ok(
    coverRes.events.some((e) => e.type === 'queen_covered' && e.owner === 0),
    'Must emit queen_covered event',
  );
  assert.equal(state.turn, 0, 'Pocketing own cover coin continues turn');
}

{
  // 6B: Queen pocketed on shot 1, missed on shot 2 -> Queen returns to center, 0 points
  const state = createCarromMatch({ seed: 22, mode: 'pvp', difficulty: 'medium' }, false);
  const topLeft = CFG.POCKETS[0];
  const sy = CFG.BASELINE_Y[0];
  const sx1 = 360;
  const ang1 = Math.atan2(topLeft.y - sy, topLeft.x - sx1);
  const qx = sx1 + (topLeft.x - sx1) * 0.72;
  const qy = sy + (topLeft.y - sy) * 0.72;

  clearBoardExcept(state, [
    { id: 'queen', x: qx, y: qy },
    { id: 'w1', x: 560, y: 360 },
    { id: 'b1', x: 560, y: 420 },
  ]);

  simulateCarromShotToSettle(state, { turn: 0, strikerX: sx1, angle: ang1, power: 0.72 });
  assert.equal(state.queenStatus, 'pending_cover');

  // Legal miss shot into opposite half (straight up center)
  const missRes = simulateCarromShotToSettle(state, {
    turn: 0,
    strikerX: 300,
    angle: -Math.PI / 2,
    power: 0.55,
  });

  const queen = state.coins.find((c) => c.id === 'queen')!;
  assert.equal(state.queenStatus, 'returned', 'Uncovered queen must have status returned');
  assert.equal(queen.pocketed, false, 'Uncovered queen must return to the board');
  assert.equal(state.scores[0], 0, 'Uncovered queen awards 0 points');
  assert.ok(
    missRes.events.some((e) => e.type === 'queen_returned'),
    'Must emit queen_returned event',
  );
  assert.equal(state.turn, 1, 'Turn passes after failing to cover queen');
}

// ============================================================================
// Suite 7: Opponent coin pocket (+10 to opponent, ends shooter's turn)
// ============================================================================
{
  const state = createCarromMatch({ seed: 30, mode: 'pvp', difficulty: 'medium' }, false);
  const topRight = CFG.POCKETS[1];
  const sx = 360;
  const sy = CFG.BASELINE_Y[0];
  const ang = Math.atan2(topRight.y - sy, topRight.x - sx);

  clearBoardExcept(state, [
    { id: 'b1', x: sx + (topRight.x - sx) * 0.72, y: sy + (topRight.y - sy) * 0.72 },
    { id: 'b2', x: 180, y: 260 },
    { id: 'w1', x: 180, y: 360 },
  ]);

  simulateCarromShotToSettle(state, { turn: 0, strikerX: sx, angle: ang, power: 0.72 });
  assert.equal(state.scores[0], 0);
  assert.equal(state.scores[1], 10, 'Opponent coin must give 10 points to opponent');
  assert.equal(state.turn, 1, 'Pocketing opponent coin must end shooter turn');
}

// ============================================================================
// Suite 8: Board end & Best-of-3 match progression with carried score
// ============================================================================
{
  const state = createCarromMatch({ seed: 55, mode: 'pvp', difficulty: 'medium' }, false);
  const topRight = CFG.POCKETS[1];
  const sx = 360;
  const sy = CFG.BASELINE_Y[0];
  const ang = Math.atan2(topRight.y - sy, topRight.x - sx);

  // Board 1: Only 1 white coin left -> P0 clears white -> wins Board 1
  clearBoardExcept(state, [
    { id: 'w1', x: sx + (topRight.x - sx) * 0.72, y: sy + (topRight.y - sy) * 0.72 },
    { id: 'b1', x: 180, y: 260 },
  ]);
  simulateCarromShotToSettle(state, { turn: 0, strikerX: sx, angle: ang, power: 0.72 });
  assert.equal(state.phase, 'board_end');
  assert.deepEqual(state.boardsWon, [1, 0]);
  assert.equal(state.scores[0], 10);

  // Advance to Board 2 -> carried score remains 10, all 19 coins re-racked
  startNextBoard(state);
  assert.equal(state.boardNumber, 2);
  assert.equal(state.scores[0], 10, 'Carried score must persist into Board 2');
  assert.equal(state.coins.filter((c) => !c.pocketed).length, 19, 'All 19 coins reset on new board');

  // Force P0 turn & clear last white coin on Board 2 -> P0 wins 2-0 (Best of 3 match win!)
  state.turn = 0;
  state.phase = 'place_and_aim';
  clearBoardExcept(state, [
    { id: 'w1', x: sx + (topRight.x - sx) * 0.72, y: sy + (topRight.y - sy) * 0.72 },
    { id: 'b1', x: 180, y: 260 },
  ]);
  simulateCarromShotToSettle(state, { turn: 0, strikerX: sx, angle: ang, power: 0.72 });
  assert.equal(state.phase, 'match_end');
  assert.deepEqual(state.boardsWon, [2, 0]);
  assert.equal(state.scores[0], 20, 'Carried total score must be 20');
  assert.equal(state.matchWinner, 0);
}

// ============================================================================
// Suite 9: Replay determinism (same shots run twice -> bit-for-bit identical)
// ============================================================================
{
  const config = { seed: 20261221, mode: 'pvp' as const, difficulty: 'medium' as const };
  const scriptShots: CarromShotInput[] = [
    // Break shot from P0 straight into center rack
    { turn: 0, strikerX: 360, angle: -Math.PI / 2 + 0.04, power: 0.92 },
  ];

  // Dynamically build a 6-shot deterministic rally transcript respecting whose turn it is
  const probe = createCarromMatch(config, false);
  simulateCarromShotToSettle(probe, scriptShots[0]);
  for (let i = 1; i < 6; i++) {
    const t = probe.turn;
    const shot: CarromShotInput = {
      turn: t,
      strikerX: 280 + ((i * 53) % 180),
      angle: t === 0 ? -Math.PI / 2 + (i - 3) * 0.12 : Math.PI / 2 + (i - 3) * 0.12,
      power: 0.55 + (i % 3) * 0.14,
    };
    scriptShots.push(shot);
    simulateCarromShotToSettle(probe, shot);
  }

  const runA = replayCarromMatch(config, scriptShots);
  const runB = replayCarromMatch(config, scriptShots);

  assert.equal(
    computeCarromStateHash(runA),
    computeCarromStateHash(runB),
    'Replay state hashes must be identical',
  );
  assert.deepEqual(runA.scores, runB.scores);
  assert.equal(runA.turn, runB.turn);
  assert.equal(runA.queenStatus, runB.queenStatus);
  assert.equal(runA.coins.length, runB.coins.length);
  for (let i = 0; i < runA.coins.length; i++) {
    assert.equal(runA.coins[i].x, runB.coins[i].x);
    assert.equal(runA.coins[i].y, runB.coins[i].y);
    assert.equal(runA.coins[i].pocketed, runB.coins[i].pocketed);
  }
}

// ============================================================================
// Suite 10: AI shot planning across all 3 difficulties uses same physics cleanly
// ============================================================================
{
  for (const difficulty of ['easy', 'medium', 'hard'] as const) {
    const state = createCarromMatch({ seed: 777, mode: 'ai', difficulty }, false);
    // Simulate a break shot by P0 first
    simulateCarromShotToSettle(state, {
      turn: 0,
      strikerX: 360,
      angle: -Math.PI / 2 + 0.05,
      power: 0.9,
    });
    // Ensure it's AI's turn to plan
    state.turn = 1;
    state.phase = 'ai_thinking';
    const aiShot = planCarromAiShot(state);
    assert.equal(aiShot.turn, 1);
    assert.ok(isStrikerPositionValid(state, aiShot.strikerX, 1), `AI (${difficulty}) strikerX valid`);
    assert.ok(Number.isFinite(aiShot.angle), `AI (${difficulty}) angle finite`);
    assert.ok(
      aiShot.power >= CFG.MIN_SHOT_POWER && aiShot.power <= CFG.MAX_SHOT_POWER,
      `AI (${difficulty}) power in range`,
    );
    const res = simulateCarromShotToSettle(state, aiShot);
    assert.ok(res.steps > 0, `AI (${difficulty}) shot simulated cleanly`);
  }
}

console.log(
  'CARROM_UNIT_TESTS_PASSED (10/10 suites: rack, direct-pocket, cushion-bounce, striker-foul, no-cross-foul, queen-cover+return, opp-coin, best-of-3, replay-determinism, 3-level-AI)',
);
