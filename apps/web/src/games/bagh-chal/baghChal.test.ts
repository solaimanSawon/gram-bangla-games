import assert from 'node:assert/strict';
import { chooseAiMove } from './ai';
import { BAGH_CHAL_BOARD, getPointIdByCoord } from './board';
import {
  DRAW_NO_CAPTURE_PLIES,
  TIGER_WIN_CAPTURES,
  TOTAL_GOATS,
  applyMove,
  countOnBoard,
  createInitialState,
  getAllLegalMoves,
  getBlockedTigerPoints,
} from './rules';
import type { BaghChalState, CellValue } from './types';

function pt(x: number, y: number): number {
  const id = getPointIdByCoord(x, y);
  assert.notEqual(id, undefined, `Expected point at (${x},${y})`);
  return id as number;
}

function customState(overrides: Partial<BaghChalState>): BaghChalState {
  const base = createInitialState(777);
  return {
    ...base,
    board: new Array<CellValue>(25).fill(null),
    positionCounts: {},
    ...overrides,
  };
}

// =========================================================================
// 1. Board geometry (25 points, symmetric adjacency, even-parity diagonals)
// =========================================================================
assert.equal(BAGH_CHAL_BOARD.points.length, 25, 'Board must have 25 points');
for (let u = 0; u < 25; u++) {
  for (const v of BAGH_CHAL_BOARD.adjacency[u]) {
    assert.notEqual(u, v);
    assert.ok(BAGH_CHAL_BOARD.adjacency[v].includes(u), `Adjacency must be symmetric: ${u}-${v}`);
  }
}
// Corner (0,0) is even -> 3 neighbors: (1,0), (0,1), (1,1)
assert.equal(BAGH_CHAL_BOARD.adjacency[pt(0, 0)].length, 3);
// Edge midpoint (1,0) is odd -> 3 neighbors (no diagonals): (0,0), (2,0), (1,1)
assert.equal(BAGH_CHAL_BOARD.adjacency[pt(1, 0)].length, 3);
// Center (2,2) is even -> 8 neighbors
assert.equal(BAGH_CHAL_BOARD.adjacency[pt(2, 2)].length, 8);
// Odd interior (1,2) -> 4 orthogonal neighbors only
assert.equal(BAGH_CHAL_BOARD.adjacency[pt(1, 2)].length, 4);

// =========================================================================
// 2. Initial setup: 4 tigers on corners, 0 goats on board, 20 to place, goats first
// =========================================================================
const init = createInitialState(2026);
assert.equal(countOnBoard(init.board, 'tiger'), 4);
assert.equal(countOnBoard(init.board, 'goat'), 0);
assert.equal(init.board[pt(0, 0)], 'tiger');
assert.equal(init.board[pt(4, 0)], 'tiger');
assert.equal(init.board[pt(0, 4)], 'tiger');
assert.equal(init.board[pt(4, 4)], 'tiger');
assert.equal(init.turn, 'goat');
assert.equal(init.phase, 'placement');
assert.equal(init.goatsPlaced, 0);
assert.equal(init.goatsCaptured, 0);
assert.equal(getAllLegalMoves(init).length, 21, '21 empty intersections on turn 1');

// =========================================================================
// 3. Placement rules, illegal move rejections, and transition to movement phase
// =========================================================================
{
  // Illegal: placing on occupied tiger corner
  assert.throws(() => applyMove(init, { kind: 'place', side: 'goat', to: pt(0, 0) }));
  // Illegal: tiger moving on goat's turn
  assert.throws(() => applyMove(init, { kind: 'step', side: 'tiger', from: pt(0, 0), to: pt(1, 0) }));

  // Place first goat on (1,0)
  const s1 = applyMove(init, { kind: 'place', side: 'goat', to: pt(1, 0) });
  assert.equal(s1.board[pt(1, 0)], 'goat');
  assert.equal(s1.goatsPlaced, 1);
  assert.equal(s1.turn, 'tiger');
  assert.equal(s1.phase, 'placement');

  // Tiger steps from (4,4) to (3,3) (diagonal on even corner)
  const s2 = applyMove(s1, { kind: 'step', side: 'tiger', from: pt(4, 4), to: pt(3, 3) });
  assert.equal(s2.board[pt(4, 4)], null);
  assert.equal(s2.board[pt(3, 3)], 'tiger');
  assert.equal(s2.turn, 'goat');

  // Illegal: goat tries to step during placement phase!
  assert.throws(() => applyMove(s2, { kind: 'step', side: 'goat', from: pt(1, 0), to: pt(2, 0) }));

  // Transition to movement phase on 20th goat placement
  const almostDone = customState({
    turn: 'goat',
    phase: 'placement',
    goatsPlaced: 19,
  });
  almostDone.board[pt(0, 0)] = 'tiger';
  almostDone.board[pt(4, 0)] = 'tiger';
  almostDone.board[pt(0, 4)] = 'tiger';
  almostDone.board[pt(4, 4)] = 'tiger';
  almostDone.board[pt(2, 2)] = 'goat';

  const enteredMovement = applyMove(almostDone, { kind: 'place', side: 'goat', to: pt(2, 1) });
  assert.equal(enteredMovement.goatsPlaced, TOTAL_GOATS);
  assert.equal(enteredMovement.phase, 'movement');
  assert.equal(enteredMovement.pliesWithoutCapture, 0, 'Placement ply must not tick 50-move counter');

  // Illegal: goat tries to place a 21st goat in movement phase
  const goatMoveTurn = applyMove(enteredMovement, {
    kind: 'step',
    side: 'tiger',
    from: pt(0, 0),
    to: pt(1, 0),
  });
  assert.throws(() => applyMove(goatMoveTurn, { kind: 'place', side: 'goat', to: pt(0, 0) }));

  // Legal goat step in movement phase
  const afterGoatStep = applyMove(goatMoveTurn, {
    kind: 'step',
    side: 'goat',
    from: pt(2, 2),
    to: pt(3, 2),
  });
  assert.equal(afterGoatStep.board[pt(2, 2)], null);
  assert.equal(afterGoatStep.board[pt(3, 2)], 'goat');
  assert.equal(afterGoatStep.turn, 'tiger');
}

// =========================================================================
// 4. Tiger single capture (removes goat, no chain, illegal jumps rejected)
// =========================================================================
{
  const st = customState({ turn: 'tiger', phase: 'placement', goatsPlaced: 3 });
  st.board[pt(0, 0)] = 'tiger';
  st.board[pt(1, 1)] = 'goat'; // jumpable to (2,2)
  st.board[pt(3, 3)] = 'goat'; // second goat further along diagonal — NO chain capture allowed!
  st.board[pt(1, 0)] = 'tiger'; // friendly tiger -> cannot jump to (2,0)
  st.board[pt(4, 0)] = 'tiger';
  st.board[pt(0, 4)] = 'tiger';

  // Illegal: jumping over own tiger
  assert.throws(() =>
    applyMove(st, { kind: 'capture', side: 'tiger', from: pt(0, 0), over: pt(1, 0), to: pt(2, 0) }),
  );
  // Illegal: jumping over empty point
  assert.throws(() =>
    applyMove(st, { kind: 'capture', side: 'tiger', from: pt(0, 0), over: pt(0, 1), to: pt(0, 2) }),
  );

  const afterCap = applyMove(st, {
    kind: 'capture',
    side: 'tiger',
    from: pt(0, 0),
    over: pt(1, 1),
    to: pt(2, 2),
  });
  assert.equal(afterCap.board[pt(0, 0)], null);
  assert.equal(afterCap.board[pt(1, 1)], null, 'Jumped goat must be removed');
  assert.equal(afterCap.board[pt(2, 2)], 'tiger');
  assert.equal(afterCap.board[pt(3, 3)], 'goat', 'Second goat remains (single capture only, no chain)');
  assert.equal(afterCap.goatsCaptured, 1);
  assert.equal(afterCap.turn, 'goat', 'Turn immediately passes to goat after single capture');
}

// =========================================================================
// 5. Tigers win at 5 captured goats
// =========================================================================
{
  const st = customState({ turn: 'tiger', phase: 'movement', goatsPlaced: 20, goatsCaptured: 4 });
  st.board[pt(0, 0)] = 'tiger';
  st.board[pt(4, 0)] = 'tiger';
  st.board[pt(0, 4)] = 'tiger';
  st.board[pt(4, 4)] = 'tiger';
  st.board[pt(1, 0)] = 'goat';
  st.board[pt(2, 2)] = 'goat';

  const won = applyMove(st, {
    kind: 'capture',
    side: 'tiger',
    from: pt(0, 0),
    over: pt(1, 0),
    to: pt(2, 0),
  });
  assert.equal(won.goatsCaptured, TIGER_WIN_CAPTURES);
  assert.equal(won.status, 'won');
  assert.equal(won.winner, 'tiger');
  assert.equal(won.winReason, 'five_captured');
}

// =========================================================================
// 6. Goats win by blocking all 4 tigers (and getBlockedTigerPoints reports trapped tigers)
// =========================================================================
{
  const st = customState({ turn: 'goat', phase: 'placement', goatsPlaced: 12 });
  // Pack all 4 tigers in top-left corner cluster: (0,0), (1,0), (0,1), (1,1)
  st.board[pt(0, 0)] = 'tiger';
  st.board[pt(1, 0)] = 'tiger';
  st.board[pt(0, 1)] = 'tiger';
  st.board[pt(1, 1)] = 'tiger';
  // Surround every adjacent step and jump landing with goats, leaving ONLY (2,2) open
  const wall: Array<[number, number]> = [
    [2, 0],
    [3, 0],
    [2, 1],
    [3, 1],
    [0, 2],
    [1, 2],
    [0, 3],
    [1, 3],
    [3, 2],
    [2, 3],
    [3, 3],
  ];
  for (const [x, y] of wall) {
    st.board[pt(x, y)] = 'goat';
  }
  // Before placing on (2,2), (0,0) & (1,0) & (0,1) are blocked while (1,1) can step to (2,2)
  assert.equal(getBlockedTigerPoints(st.board).length, 3);

  const winState = applyMove(st, { kind: 'place', side: 'goat', to: pt(2, 2) });
  assert.equal(getBlockedTigerPoints(winState.board).length, 4);
  assert.equal(winState.status, 'won');
  assert.equal(winState.winner, 'goat');
  assert.equal(winState.winReason, 'tigers_blocked');
}

// =========================================================================
// 7. Draw rule A: 50 plies without capture AFTER placement ends
// =========================================================================
{
  // Place tigers & goats with plenty of unique moves to avoid 3-fold repetition before 50 plies
  let st = customState({
    turn: 'goat',
    phase: 'movement',
    goatsPlaced: 20,
    goatsCaptured: 0,
    pliesWithoutCapture: 48,
  });
  st.board[pt(0, 0)] = 'tiger';
  st.board[pt(4, 0)] = 'tiger';
  st.board[pt(0, 4)] = 'tiger';
  st.board[pt(4, 4)] = 'tiger';
  st.board[pt(2, 2)] = 'goat';
  st.board[pt(2, 3)] = 'goat';

  // Ply 49 -> still playing
  st = applyMove(st, { kind: 'step', side: 'goat', from: pt(2, 2), to: pt(2, 1) });
  assert.equal(st.pliesWithoutCapture, 49);
  assert.equal(st.status, 'playing');

  // Ply 50 -> draw!
  st = applyMove(st, { kind: 'step', side: 'tiger', from: pt(4, 4), to: pt(3, 4) });
  assert.equal(st.pliesWithoutCapture, DRAW_NO_CAPTURE_PLIES);
  assert.equal(st.status, 'draw');
  assert.equal(st.drawReason, 'fifty_moves');
}

// =========================================================================
// 8. Draw rule B: Threefold position repetition
// =========================================================================
{
  let st = customState({
    turn: 'goat',
    phase: 'movement',
    goatsPlaced: 20,
    goatsCaptured: 0,
  });
  st.board[pt(0, 0)] = 'tiger';
  st.board[pt(4, 0)] = 'tiger';
  st.board[pt(0, 4)] = 'tiger';
  st.board[pt(4, 4)] = 'tiger';
  st.board[pt(2, 2)] = 'goat';

  // Move 1 cycle -> seen 1st time after cycle 1 (count=1), cycle 2 (count=2), cycle 3 (count=3 -> draw!)
  // Start by oscillating goat (2,2)<->(2,1) and tiger (4,4)<->(3,4)
  let drew = false;
  for (let cycle = 0; cycle < 4; cycle++) {
    st = applyMove(st, { kind: 'step', side: 'goat', from: pt(2, 2), to: pt(2, 1) });
    if (st.status === 'draw') { drew = true; break; }
    st = applyMove(st, { kind: 'step', side: 'tiger', from: pt(4, 4), to: pt(3, 4) });
    if (st.status === 'draw') { drew = true; break; }
    st = applyMove(st, { kind: 'step', side: 'goat', from: pt(2, 1), to: pt(2, 2) });
    if (st.status === 'draw') { drew = true; break; }
    st = applyMove(st, { kind: 'step', side: 'tiger', from: pt(3, 4), to: pt(4, 4) });
    if (st.status === 'draw') { drew = true; break; }
  }
  assert.equal(drew, true, 'Threefold repetition must trigger a draw');
  assert.equal(st.drawReason, 'threefold_repetition');
}

// =========================================================================
// 9. Dual-side Seeded AI determinism, tactics & Hard latency < 1000ms
// =========================================================================
{
  // Goat AI on turn 1 (branching factor 21) -> must be deterministic & < 1000ms on Hard
  const t0 = performance.now();
  const goatHard1 = chooseAiMove(init, 'hard');
  const goatHardMs = performance.now() - t0;
  const goatHard2 = chooseAiMove(init, 'hard');
  assert.deepEqual(goatHard1, goatHard2, 'Goat Hard AI must be deterministic for same seed');
  assert.ok(goatHard1.move && goatHard1.move.kind === 'place');
  assert.ok(goatHardMs < 1000, `Goat Hard AI took ${goatHardMs.toFixed(1)}ms (must be < 1000ms)`);

  // Tiger AI after first placement -> deterministic & < 1000ms on Hard
  const afterGoat1 = applyMove(init, goatHard1.move!);
  const t1 = performance.now();
  const tigerHard1 = chooseAiMove(afterGoat1, 'hard');
  const tigerHardMs = performance.now() - t1;
  const tigerHard2 = chooseAiMove(afterGoat1, 'hard');
  assert.deepEqual(tigerHard1, tigerHard2, 'Tiger Hard AI must be deterministic for same seed');
  assert.ok(tigerHard1.move !== null);
  assert.ok(tigerHardMs < 1000, `Tiger Hard AI took ${tigerHardMs.toFixed(1)}ms (must be < 1000ms)`);

  // Tactical check: Tiger Hard AI must immediately take a winning 5th capture!
  const winCapSt = customState({ turn: 'tiger', phase: 'movement', goatsPlaced: 20, goatsCaptured: 4 });
  winCapSt.board[pt(0, 0)] = 'tiger';
  winCapSt.board[pt(4, 0)] = 'tiger';
  winCapSt.board[pt(0, 4)] = 'tiger';
  winCapSt.board[pt(4, 4)] = 'tiger';
  winCapSt.board[pt(1, 0)] = 'goat';
  winCapSt.board[pt(2, 2)] = 'goat';
  const winningTigerMove = chooseAiMove(winCapSt, 'hard').move;
  assert.ok(winningTigerMove && winningTigerMove.kind === 'capture', 'Hard Tiger AI must take winning 5th capture');

  // Easy & Medium return valid moves for both sides
  assert.ok(chooseAiMove(init, 'easy').move !== null);
  assert.ok(chooseAiMove(init, 'medium').move !== null);
  assert.ok(chooseAiMove(afterGoat1, 'easy').move !== null);
  assert.ok(chooseAiMove(afterGoat1, 'medium').move !== null);

  console.log(
    `BAGH_CHAL_UNIT_TESTS_PASSED (9/9 suites) | Hard AI timing: Goat=${goatHardMs.toFixed(1)}ms, Tiger=${tigerHardMs.toFixed(1)}ms`,
  );
}
