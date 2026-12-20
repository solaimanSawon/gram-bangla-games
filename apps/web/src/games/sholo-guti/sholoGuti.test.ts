import assert from 'node:assert/strict';
import { chooseAiMove } from './ai';
import { SHOLO_GUTI_BOARD, getPointIdByCoord } from './board';
import {
  DRAW_NO_CAPTURE_PLIES,
  applyChainJump,
  applyMove,
  applySingleStep,
  countPieces,
  createInitialState,
  endCaptureChain,
  getAllLegalMoves,
  getCaptureChainsFrom,
} from './rules';
import type { CellValue, SholoGutiState } from './types';

function pt(x: number, y: number): number {
  const id = getPointIdByCoord(x, y);
  assert.notEqual(id, undefined, `Expected point at (${x},${y})`);
  return id as number;
}

function emptyState(turn: 'bottom' | 'top' = 'bottom'): SholoGutiState {
  const base = createInitialState(12345);
  return {
    ...base,
    board: new Array<CellValue>(SHOLO_GUTI_BOARD.points.length).fill(null),
    turn,
  };
}

// =========================================================================
// 1. Board has 37 points & symmetric adjacency
// =========================================================================
assert.equal(SHOLO_GUTI_BOARD.points.length, 37, 'Board must have exactly 37 points');
assert.equal(
  SHOLO_GUTI_BOARD.points.filter((p) => p.region === 'top_triangle').length,
  6,
  'Top triangle must have 6 points',
);
assert.equal(
  SHOLO_GUTI_BOARD.points.filter((p) => p.region === 'grid').length,
  25,
  'Center 5x5 grid must have 25 points',
);
assert.equal(
  SHOLO_GUTI_BOARD.points.filter((p) => p.region === 'bottom_triangle').length,
  6,
  'Bottom triangle must have 6 points',
);

for (let u = 0; u < SHOLO_GUTI_BOARD.points.length; u++) {
  for (const v of SHOLO_GUTI_BOARD.adjacency[u]) {
    assert.notEqual(u, v, 'No self-loops allowed');
    assert.ok(
      SHOLO_GUTI_BOARD.adjacency[v].includes(u),
      `Adjacency must be symmetric between ${u} and ${v}`,
    );
  }
}

// Verify odd-parity grid point (1,2) has NO diagonals (degree 3: left, right, down)
assert.equal(SHOLO_GUTI_BOARD.adjacency[pt(1, 2)].length, 3);
// Verify center even-parity point (2,4) has all 8 directions
assert.equal(SHOLO_GUTI_BOARD.adjacency[pt(2, 4)].length, 8);
// Verify triangle tip (2,2) connects to top triangle (1,1),(2,1),(3,1) + grid (1,2),(3,2),(1,3),(2,3),(3,3) = 8
assert.equal(SHOLO_GUTI_BOARD.adjacency[pt(2, 2)].length, 8);
// Verify straight-line jump continues across triangle-grid junction: (1,1) over (2,2) -> (3,3)
assert.ok(
  SHOLO_GUTI_BOARD.jumpsFrom[pt(1, 1)].some((j) => j.over === pt(2, 2) && j.to === pt(3, 3)),
  'Jump across triangle side into grid diagonal must exist',
);

// =========================================================================
// 2. Setup is 16 vs 16 with middle row empty, bottom moves first, exactly 9 first moves
// =========================================================================
const initial = createInitialState(2026);
assert.equal(countPieces(initial.board, 'bottom'), 16, 'Bottom starts with 16 pieces');
assert.equal(countPieces(initial.board, 'top'), 16, 'Top starts with 16 pieces');
assert.equal(initial.turn, 'bottom', 'Bottom player must move first');
for (const midId of SHOLO_GUTI_BOARD.middleRowPoints) {
  assert.equal(initial.board[midId], null, 'Middle row must start empty');
}

const firstMoves = getAllLegalMoves(initial);
assert.equal(firstMoves.length, 9, `Expected exactly 9 legal first moves, got ${firstMoves.length}`);
assert.ok(
  firstMoves.every((m) => m.kind === 'step'),
  'All 9 initial moves must be step moves',
);

// =========================================================================
// 3. Single capture removes jumped enemy piece (cannot jump own or 2 pieces)
// =========================================================================
{
  const st = emptyState('bottom');
  st.board[pt(2, 4)] = 'bottom';
  st.board[pt(2, 3)] = 'top'; // enemy to jump over -> land on (2,2)
  st.board[pt(1, 4)] = 'bottom'; // own piece -> cannot jump to (0,4)
  st.board[pt(3, 4)] = 'top';
  st.board[pt(4, 4)] = 'top'; // two enemies in a row -> cannot jump
  st.board[pt(0, 0)] = 'top'; // keep enemy alive

  const chains = getCaptureChainsFrom(st.board, 'bottom', pt(2, 4));
  assert.equal(chains.length, 1);
  assert.deepEqual(chains[0].path, [pt(2, 4), pt(2, 2)]);
  assert.deepEqual(chains[0].captured, [pt(2, 3)]);

  const after = applyMove(st, chains[0]);
  assert.equal(after.board[pt(2, 4)], null);
  assert.equal(after.board[pt(2, 3)], null, 'Jumped enemy piece must be removed');
  assert.equal(after.board[pt(2, 2)], 'bottom');
  assert.equal(after.capturedBy.bottom, 1);
  assert.equal(after.pliesWithoutCapture, 0);
  assert.equal(after.turn, 'top');
}

// =========================================================================
// 4. Chain capture (changing direction) works AND can stop early
// =========================================================================
{
  const st = emptyState('bottom');
  // Bottom piece at (2,6) jumps UP over (2,5) to (2,4), then RIGHT over (3,4) to (4,4)
  st.board[pt(2, 6)] = 'bottom';
  st.board[pt(2, 5)] = 'top';
  st.board[pt(3, 4)] = 'top';
  st.board[pt(0, 0)] = 'top'; // keep top alive after both captures

  // 4A: Interactive jump 1 -> activeChain opens (because 2nd jump exists!)
  const afterJump1 = applyChainJump(st, pt(2, 6), pt(2, 4));
  assert.equal(afterJump1.turn, 'bottom', 'Turn stays bottom while chain continuation exists');
  assert.ok(afterJump1.activeChain !== null, 'activeChain must remain open for 2nd jump');
  assert.equal(afterJump1.activeChain?.pieceAt, pt(2, 4));
  assert.equal(afterJump1.capturedBy.bottom, 1);

  // 4B: Stopping early with endCaptureChain works!
  const stoppedEarly = endCaptureChain(afterJump1);
  assert.equal(stoppedEarly.activeChain, null);
  assert.equal(stoppedEarly.turn, 'top');
  assert.equal(stoppedEarly.board[pt(2, 4)], 'bottom');
  assert.equal(stoppedEarly.board[pt(3, 4)], 'top', 'Second enemy remains uncaptured when stopping early');
  assert.equal(stoppedEarly.capturedBy.bottom, 1);

  // 4C: Continuing the chain (changing direction: vertical -> horizontal) captures both!
  const afterJump2 = applyChainJump(afterJump1, pt(2, 4), pt(4, 4));
  assert.equal(afterJump2.activeChain, null, 'Chain auto-finishes when no more jumps exist');
  assert.equal(afterJump2.turn, 'top');
  assert.equal(afterJump2.board[pt(2, 5)], null);
  assert.equal(afterJump2.board[pt(3, 4)], null);
  assert.equal(afterJump2.board[pt(4, 4)], 'bottom');
  assert.equal(afterJump2.capturedBy.bottom, 2);
  assert.deepEqual(afterJump2.lastMove, {
    kind: 'capture',
    player: 'bottom',
    path: [pt(2, 6), pt(2, 4), pt(4, 4)],
    captured: [pt(2, 5), pt(3, 4)],
  });
}

// =========================================================================
// 5. Blockade loses (opponent has piece left but 0 legal moves)
// =========================================================================
{
  const st = emptyState('bottom');
  // Trap single top piece in top-left triangle corner (0,0).
  // Adjacent to (0,0) are (2,0) and (1,1). Jumps from (0,0) are over (2,0)->(4,0) and over (1,1)->(2,2).
  st.board[pt(0, 0)] = 'top';
  st.board[pt(2, 0)] = 'bottom';
  st.board[pt(4, 0)] = 'bottom'; // blocks jump over (2,0)
  st.board[pt(2, 2)] = 'bottom'; // blocks jump over (1,1)
  st.board[pt(2, 1)] = 'bottom'; // will step to (1,1) to seal the blockade!

  const afterBlock = applySingleStep(st, pt(2, 1), pt(1, 1));
  assert.equal(countPieces(afterBlock.board, 'top'), 1, 'Top still has 1 piece on board');
  assert.equal(afterBlock.status, 'won', 'Blockade must immediately end the game');
  assert.equal(afterBlock.winner, 'bottom');
  assert.equal(afterBlock.winReason, 'blockade');
}

// =========================================================================
// 6. 80-ply no-capture draw triggers at exact ply 80
// =========================================================================
{
  let st = emptyState('bottom');
  st.board[pt(0, 6)] = 'bottom';
  st.board[pt(4, 2)] = 'top';

  for (let ply = 1; ply <= DRAW_NO_CAPTURE_PLIES; ply++) {
    if (st.turn === 'bottom') {
      const from = st.board[pt(0, 6)] === 'bottom' ? pt(0, 6) : pt(1, 6);
      const to = from === pt(0, 6) ? pt(1, 6) : pt(0, 6);
      st = applySingleStep(st, from, to);
    } else {
      const from = st.board[pt(4, 2)] === 'top' ? pt(4, 2) : pt(3, 2);
      const to = from === pt(4, 2) ? pt(3, 2) : pt(4, 2);
      st = applySingleStep(st, from, to);
    }

    if (ply < DRAW_NO_CAPTURE_PLIES) {
      assert.equal(st.status, 'playing', `Should still be playing at ply ${ply}`);
    } else {
      assert.equal(st.status, 'draw', 'Must trigger draw at exactly 80 plies without capture');
      assert.equal(st.winner, null);
    }
  }
}

// =========================================================================
// 7. Seeded Alpha-Beta AI handles multi-jump chains as single moves & is deterministic
// =========================================================================
{
  const st = emptyState('top');
  // Top piece at (2,2) can chain-capture (2,3)->(2,4) and (3,4)->(4,4)
  st.board[pt(2, 2)] = 'top';
  st.board[pt(2, 3)] = 'bottom';
  st.board[pt(3, 4)] = 'bottom';
  st.board[pt(0, 8)] = 'bottom';

  const aiHard1 = chooseAiMove(st, 'hard');
  const aiHard2 = chooseAiMove(st, 'hard');
  assert.deepEqual(aiHard1, aiHard2, 'Seeded AI must be 100% deterministic for same state/seed');
  assert.ok(aiHard1.move && aiHard1.move.kind === 'capture', 'Hard AI should choose capture chain');
  if (aiHard1.move && aiHard1.move.kind === 'capture') {
    assert.equal(
      aiHard1.move.captured.length,
      2,
      'Hard AI should execute the full 2-capture chain as a single move',
    );
  }

  // Easy & Medium also return valid moves on initial board
  const startTop = applyMove(initial, firstMoves[0]);
  assert.ok(chooseAiMove(startTop, 'easy').move !== null);
  assert.ok(chooseAiMove(startTop, 'medium').move !== null);
  assert.ok(chooseAiMove(startTop, 'hard').move !== null);
}

console.log('SHOLO_GUTI_UNIT_TESTS_PASSED (7/7 suites)');
