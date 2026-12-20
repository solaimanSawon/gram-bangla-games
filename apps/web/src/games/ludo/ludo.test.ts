import assert from 'node:assert/strict';
import { chooseLudoAiMove } from './ai';
import {
  HOME_PROGRESS,
  MAIN_TRACK_COORDS,
  SAFE_TRACK_INDICES,
  STAR_TRACK_INDICES,
  START_TRACK_INDEX,
  getGlobalTrackIndex,
} from './board';
import {
  applyTokenMove,
  createLudoState,
  getDangerTokenKeys,
  getLegalTokenIds,
  rollDice,
} from './rules';

// =========================================================================
// 1. Board path integrity: 52 unique main track squares + 8 safe squares
// =========================================================================
assert.equal(MAIN_TRACK_COORDS.length, 52, 'Main track must have exactly 52 squares');
const uniqueKeys = new Set(MAIN_TRACK_COORDS.map((c) => `${c.col},${c.row}`));
assert.equal(uniqueKeys.size, 52, 'All 52 main track coordinates must be unique');
assert.equal(SAFE_TRACK_INDICES.size, 8, 'Must have 8 safe squares (4 starts + 4 stars)');
assert.equal(STAR_TRACK_INDICES.length, 4);
assert.equal(START_TRACK_INDEX.red, 0);
assert.equal(START_TRACK_INDEX.green, 13);
assert.equal(START_TRACK_INDEX.yellow, 26);
assert.equal(START_TRACK_INDEX.blue, 39);

// =========================================================================
// 2. Leave base ONLY on 6 & no-move auto-pass
// =========================================================================
{
  const st = createLudoState({ mode: 'ai_1', humanColor: 'red', difficulty: 'medium', seed: 101 });
  // All tokens in base (-1); rolling 4 cannot move -> auto-passes to player 1
  const after4 = rollDice(st, 4);
  assert.equal(after4.lastRoll?.outcome, 'no_moves');
  assert.equal(after4.lastRoll?.value, 4);
  assert.equal(after4.turnIndex, 1, 'Turn must auto-pass when no legal move exists');
  assert.equal(after4.turnPhase, 'awaiting_roll');

  // Rolling 6 allows all 4 base tokens to leave base
  const after6 = rollDice(st, 6);
  assert.equal(after6.lastRoll?.outcome, 'legal_moves');
  assert.deepEqual(getLegalTokenIds(after6), [0, 1, 2, 3]);

  const leftBase = applyTokenMove(after6, 0);
  assert.equal(leftBase.players[0].tokens[0].progress, 0, 'Token enters start square (progress 0)');
  assert.equal(leftBase.turnIndex, 0, 'Rolling 6 grants an extra turn');
  assert.equal(leftBase.lastMove?.extraTurn, true);
}

// =========================================================================
// 3. Capture sends opponent home & grants extra turn; safe squares block capture
// =========================================================================
{
  const st = createLudoState({ mode: 'pvp_2', humanColor: 'red', difficulty: 'medium', seed: 202 });
  // Red (player 0) starts at track 0; Yellow (player 1) starts at track 26.
  // Place Red token 0 at progress 2 (track 2) and Yellow token 0 at progress 31 -> track (26+31)%52 = 5 (NOT safe!)
  st.players[0].tokens[0].progress = 2; // track 2
  st.players[1].tokens[0].progress = 31; // track 5

  assert.equal(getGlobalTrackIndex('yellow', 31), 5);
  const rolled3 = rollDice(st, 3); // Red lands on track 5!
  const afterCap = applyTokenMove(rolled3, 0);
  assert.equal(afterCap.players[0].tokens[0].progress, 5);
  assert.equal(afterCap.players[1].tokens[0].progress, -1, 'Captured opponent token must return to base');
  assert.equal(afterCap.players[0].captures, 1);
  assert.equal(afterCap.lastMove?.captured.length, 1);
  assert.equal(afterCap.turnIndex, 0, 'Capture grants an extra turn even on a non-6 roll');
  assert.equal(afterCap.lastMove?.extraTurn, true);

  // Safe square (star index 8) must BLOCK capture!
  // Yellow progress 34 -> track (26+34)%52 = 8 (star safe square!)
  const safeSt = createLudoState({ mode: 'pvp_2', humanColor: 'red', difficulty: 'medium', seed: 203 });
  safeSt.players[0].tokens[0].progress = 5; // track 5
  safeSt.players[1].tokens[0].progress = 34; // track 8 (star safe!)
  assert.equal(getGlobalTrackIndex('yellow', 34), 8);

  const rolledSafe = rollDice(safeSt, 3); // Red lands on track 8
  const afterSafe = applyTokenMove(rolledSafe, 0);
  assert.equal(afterSafe.players[0].tokens[0].progress, 8);
  assert.equal(afterSafe.players[1].tokens[0].progress, 34, 'Safe star square must protect opponent token');
  assert.equal(afterSafe.players[0].captures, 0);
  assert.equal(afterSafe.turnIndex, 1, 'No capture -> turn passes on roll 3');

  // Start square safe check (Yellow start square track 26)
  const startSafeSt = createLudoState({ mode: 'pvp_2', humanColor: 'red', difficulty: 'medium', seed: 204 });
  startSafeSt.players[0].tokens[0].progress = 23; // track 23
  startSafeSt.players[1].tokens[0].progress = 0; // track 26 (Yellow start safe!)
  const rolledStartSafe = rollDice(startSafeSt, 3);
  const afterStartSafe = applyTokenMove(rolledStartSafe, 0);
  assert.equal(afterStartSafe.players[1].tokens[0].progress, 0, 'Start square must protect opponent token');
  assert.equal(afterStartSafe.players[0].captures, 0);
}

// =========================================================================
// 4. Exact-roll home rule (overshoot cannot move) & extra turn on reaching home
// =========================================================================
{
  const st = createLudoState({ mode: 'pvp_2', humanColor: 'red', difficulty: 'medium', seed: 303 });
  st.players[0].tokens[0].progress = 54; // needs exact 2 to enter home (56)

  // Overshoot (roll 3 -> 57 > 56): no legal moves -> auto-pass
  const overshoot = rollDice(st, 3);
  assert.equal(overshoot.lastRoll?.outcome, 'no_moves');
  assert.equal(overshoot.turnIndex, 1, 'Overshoot cannot move -> turn passes');

  // Exact roll (roll 2 -> 56): reaches home + extra turn!
  const exact = rollDice(st, 2);
  assert.deepEqual(getLegalTokenIds(exact), [0]);
  const homed = applyTokenMove(exact, 0);
  assert.equal(homed.players[0].tokens[0].progress, HOME_PROGRESS);
  assert.equal(homed.players[0].finishedCount, 1);
  assert.equal(homed.lastMove?.reachedHome, true);
  assert.equal(homed.lastMove?.extraTurn, true);
  assert.equal(homed.turnIndex, 0, 'Reaching home grants an extra turn');
}

// =========================================================================
// 5. Three consecutive 6s cancel the turn (no move on 3rd 6)
// =========================================================================
{
  let st = createLudoState({ mode: 'pvp_2', humanColor: 'red', difficulty: 'medium', seed: 404 });
  // 1st six
  st = rollDice(st, 6);
  assert.equal(st.consecutiveSixes, 1);
  st = applyTokenMove(st, 0);
  assert.equal(st.turnIndex, 0);
  // 2nd six
  st = rollDice(st, 6);
  assert.equal(st.consecutiveSixes, 2);
  st = applyTokenMove(st, 0);
  assert.equal(st.turnIndex, 0);
  assert.equal(st.players[0].tokens[0].progress, 6);
  // 3rd consecutive six -> cancelled! No move, turn passes to player 1
  st = rollDice(st, 6);
  assert.equal(st.lastRoll?.outcome, 'three_sixes');
  assert.equal(st.turnIndex, 1, '3rd consecutive 6 must cancel turn and pass to next player');
  assert.equal(st.turnPhase, 'awaiting_roll');
  assert.equal(st.consecutiveSixes, 0);
  assert.equal(st.players[0].tokens[0].progress, 6, 'Token must not move on 3rd 6');
}

// =========================================================================
// 6. Win detection & rankings (tokens home, then total progress)
// =========================================================================
{
  const st = createLudoState({ mode: 'ai_3', humanColor: 'red', difficulty: 'medium', seed: 505 });
  // Player 0 has 3 home, 4th token at 55 (needs 1 to win)
  st.players[0].tokens[0].progress = HOME_PROGRESS;
  st.players[0].tokens[1].progress = HOME_PROGRESS;
  st.players[0].tokens[2].progress = HOME_PROGRESS;
  st.players[0].tokens[3].progress = 55;
  st.players[0].finishedCount = 3;

  // Player 2 has 2 tokens home, Player 1 has 1 token home, Player 3 has 0 home
  st.players[2].tokens[0].progress = HOME_PROGRESS;
  st.players[2].tokens[1].progress = HOME_PROGRESS;
  st.players[2].finishedCount = 2;
  st.players[1].tokens[0].progress = HOME_PROGRESS;
  st.players[1].finishedCount = 1;
  st.players[3].tokens[0].progress = 15;

  const rolled = rollDice(st, 1);
  const won = applyTokenMove(rolled, 3);
  assert.equal(won.status, 'finished');
  assert.equal(won.winnerIndex, 0);
  assert.deepEqual(
    won.rankings.map((r) => r.playerIndex),
    [0, 2, 1, 3],
    'Rankings must sort by tokens home then total progress',
  );
}

// =========================================================================
// 7. Seeded dice repeatability & complete deterministic 4-player AI match
// =========================================================================
{
  function simulateSeededMatch(seed: number) {
    let st = createLudoState({ mode: 'ai_3', humanColor: 'red', difficulty: 'hard', seed });
    const diceSeq: number[] = [];
    let guard = 0;
    while (st.status === 'playing' && guard < 4000) {
      guard += 1;
      st = rollDice(st);
      if (st.lastRoll) diceSeq.push(st.lastRoll.value);
      if (st.turnPhase === 'awaiting_move') {
        const { tokenId, nextRngState } = chooseLudoAiMove(st, 'hard');
        assert.notEqual(tokenId, null);
        st = applyTokenMove({ ...st, rngState: nextRngState }, tokenId as number);
      }
    }
    return { status: st.status, winnerIndex: st.winnerIndex, moveCount: st.moveCount, diceSeq, rankings: st.rankings };
  }

  const run1 = simulateSeededMatch(987654);
  const run2 = simulateSeededMatch(987654);
  assert.equal(run1.status, 'finished', 'Full 4-player match must finish cleanly');
  assert.deepEqual(run1, run2, 'Same seed must produce identical dice sequence and final match outcome');

  // =========================================================================
  // 8. Danger detection (opponent within 6 behind on non-safe track square)
  // =========================================================================
  {
    const st = createLudoState({ mode: 'ai_1', humanColor: 'red', difficulty: 'medium', seed: 777 });
    // Red token 0 at progress 30 -> global track 30 (not safe). Yellow starts at 26.
    // Yellow token 0 at progress 1 -> global track 27 (3 squares behind Red 30).
    st.players[0].tokens[0].progress = 30;
    st.players[1].tokens[0].progress = 1;
    // Red token 1 at progress 8 -> global track 8 (star safe square) with Yellow behind it
    st.players[0].tokens[1].progress = 8;
    const danger = getDangerTokenKeys(st);
    assert.equal(danger.has('0:0'), true, 'Vulnerable token within 6 squares ahead of opponent must be flagged');
    assert.equal(danger.has('0:1'), false, 'Token on safe star square must not be flagged as in danger');
  }

  console.log(
    `LUDO_UNIT_TESTS_PASSED (8/8 suites) | Full 4P seeded match finished in ${run1.moveCount} moves (winner idx=${run1.winnerIndex})`,
  );
}
