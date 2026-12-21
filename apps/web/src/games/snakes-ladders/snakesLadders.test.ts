import assert from 'node:assert/strict';
import {
  SNAKES_LADDERS_CONFIG as CFG,
  computeSnakesLaddersHash,
  createSnakesLaddersState,
  getSquareCoords,
  rollAndApplyTurn,
} from '@gram-bangla/shared/snakes-ladders';

// Suite 1: Boustrophedon zig-zag coordinates (1 bottom-left, 10 bottom-right, 11 above 10, 100 top-left)
{
  const s1 = getSquareCoords(1);
  const s10 = getSquareCoords(10);
  const s11 = getSquareCoords(11);
  const s100 = getSquareCoords(100);
  assert.deepEqual({ row: s1.row, col: s1.col }, { row: 9, col: 0 });
  assert.deepEqual({ row: s10.row, col: s10.col }, { row: 9, col: 9 });
  assert.deepEqual({ row: s11.row, col: s11.col }, { row: 8, col: 9 });
  assert.deepEqual({ row: s100.row, col: s100.col }, { row: 0, col: 0 });
}

// Suite 2: Ladder climb (0 + 4 -> square 4 -> climbs to 25)
{
  const state = createSnakesLaddersState({
    seed: 101,
    players: [
      { color: 'red', nameBn: 'আপনি', isAi: false },
      { color: 'green', nameBn: 'এআই', isAi: true },
    ],
  });
  const roll = rollAndApplyTurn(state, 4)!;
  assert.equal(roll.landedSquare, 4);
  assert.equal(roll.jumpKind, 'ladder');
  assert.equal(roll.to, 25);
  assert.equal(state.players[0].position, 25);
  assert.equal(state.players[0].laddersClimbed, 1);
  assert.equal(state.currentTurn, 1);
}

// Suite 3: Iconic 99 -> 41 Snake bite
{
  const state = createSnakesLaddersState({
    seed: 102,
    players: [
      { color: 'red', nameBn: 'আপনি', isAi: false },
      { color: 'green', nameBn: 'এআই', isAi: true },
    ],
  });
  state.players[0].position = 96;
  const roll = rollAndApplyTurn(state, 3)!;
  assert.equal(roll.landedSquare, 99);
  assert.equal(roll.jumpKind, 'snake');
  assert.equal(roll.to, 41);
  assert.equal(state.players[0].position, 41);
  assert.equal(state.players[0].snakesHit, 1);
}

// Suite 4: Exact 100 rule (overshoot cannot move; exact roll wins)
{
  const state = createSnakesLaddersState({
    seed: 103,
    players: [
      { color: 'red', nameBn: 'আপনি', isAi: false },
      { color: 'green', nameBn: 'এআই', isAi: true },
    ],
  });
  state.players[0].position = 97;
  const over = rollAndApplyTurn(state, 5)!;
  assert.equal(over.overshoot, true);
  assert.equal(state.players[0].position, 97);
  assert.equal(state.currentTurn, 1);

  state.currentTurn = 0;
  const winRoll = rollAndApplyTurn(state, 3)!;
  assert.equal(winRoll.won, true);
  assert.equal(state.phase, 'finished');
  assert.equal(state.winnerIndex, 0);
  assert.equal(state.players[0].position, 100);
}

// Suite 5: Extra turn on 6 + 3 consecutive sixes cancel turn
{
  const state = createSnakesLaddersState({
    seed: 104,
    players: [
      { color: 'red', nameBn: 'আপনি', isAi: false },
      { color: 'green', nameBn: 'এআই', isAi: true },
    ],
  });
  const r1 = rollAndApplyTurn(state, 6)!;
  assert.equal(r1.extraTurn, true);
  assert.equal(state.currentTurn, 0);
  assert.equal(state.players[0].position, 6);

  const r2 = rollAndApplyTurn(state, 6)!;
  assert.equal(r2.extraTurn, true);
  assert.equal(state.currentTurn, 0);
  assert.equal(state.players[0].position, 12);

  const r3 = rollAndApplyTurn(state, 6)!;
  assert.equal(r3.threeSixesCancelled, true);
  assert.equal(state.players[0].position, 12, '3rd six cancels move');
  assert.equal(state.currentTurn, 1, 'Turn passes after 3rd six');
}

// Suite 6: Optional requireSixToStart rule
{
  const state = createSnakesLaddersState({
    seed: 105,
    requireSixToStart: true,
    players: [
      { color: 'red', nameBn: 'আপনি', isAi: false },
      { color: 'green', nameBn: 'এআই', isAi: true },
    ],
  });
  const blocked = rollAndApplyTurn(state, 4)!;
  assert.equal(blocked.blockedNeedSix, true);
  assert.equal(state.players[0].position, 0);
  assert.equal(state.currentTurn, 1);

  state.currentTurn = 0;
  const entered = rollAndApplyTurn(state, 6)!;
  assert.equal(entered.blockedNeedSix, false);
  assert.equal(state.players[0].position, 1);
  assert.equal(entered.extraTurn, true);
}

// Suite 7: Full seeded 4P match determinism & completion
{
  const runMatch = (seed: number) => {
    const s = createSnakesLaddersState({
      seed,
      players: CFG.COLOR_ORDER.map((c, idx) => ({
        color: c,
        nameBn: `P${idx + 1}`,
        isAi: true,
      })),
    });
    let guard = 0;
    while (s.phase === 'playing' && guard < 1200) {
      rollAndApplyTurn(s);
      guard++;
    }
    return s;
  };

  const a = runMatch(20261221);
  const b = runMatch(20261221);
  assert.equal(a.phase, 'finished', 'Seeded 4P match must complete');
  assert.equal(computeSnakesLaddersHash(a), computeSnakesLaddersHash(b), 'Seeded match deterministic');
  assert.equal(a.winnerIndex, b.winnerIndex);
  assert.equal(a.turnCount, b.turnCount);
}

console.log(
  'SNAKES_LADDERS_UNIT_TESTS_PASSED (7/7 suites: coords, ladder, 99-snake, exact-100, 3-sixes, start-on-6, 4P-determinism)',
);
