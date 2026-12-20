import assert from 'node:assert/strict';
import {
  type LudoMovedEventPayload,
  type LudoRolledEventPayload,
  type LudoStateSyncPayload,
} from '@gram-bangla/shared';
import { LudoRoomManager } from './ludoRoomManager.js';
import { PenFightRoomManager } from './penFightRoomManager.js';
import { RoomRegistry } from './roomRegistry.js';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runTests() {
  // =========================================================================
  // 1. Generalized RoomRegistry + Lobby (2-4 players, host-only, fillWithAi)
  // =========================================================================
  {
    const registry = new RoomRegistry();
    const pfManager = new PenFightRoomManager(registry);
    const ludoManager = new LudoRoomManager({ registry });

    const pfRoom = pfManager.createRoom('pf-sock-1', 'রহিম');
    assert.equal(pfRoom.ok, true);
    if (!pfRoom.ok) throw new Error('expected ok');
    assert.equal(pfRoom.data.room.gameType, 'pen-fight');
    assert.equal(registry.getGameType(pfRoom.data.room.code), 'pen-fight');

    // Trying to join a Pen Fight room via Ludo must be rejected cleanly
    const crossJoin = ludoManager.joinRoom('ludo-sock-x', pfRoom.data.room.code, 'করিম');
    assert.equal(crossJoin.ok, false);

    // Create Ludo room
    const created = ludoManager.createRoom('s1', 'আলিফ');
    assert.equal(created.ok, true);
    if (!created.ok) throw new Error('expected ok');
    const code = created.data.room.code;
    assert.equal(code.length, 6);
    assert.equal(created.data.room.gameType, 'ludo');
    assert.equal(registry.getGameType(code), 'ludo');
    assert.ok(created.data.reconnectToken.length >= 16);

    // Join 3 more players (total 4)
    const j2 = ludoManager.joinRoom('s2', code, 'বশির');
    const j3 = ludoManager.joinRoom('s3', code, 'চম্পা');
    const j4 = ludoManager.joinRoom('s4', code, 'দিশা');
    assert.equal(j2.ok, true);
    assert.equal(j3.ok, true);
    assert.equal(j4.ok, true);

    // 5th player rejected (max 4)
    const j5 = ludoManager.joinRoom('s5', code, 'ইমন');
    assert.equal(j5.ok, false);

    // Non-host cannot update settings or start
    const badSettings = ludoManager.updateSettings('s2', code, { fillWithAi: true });
    assert.equal(badSettings.ok, false);

    const badStart = ludoManager.startMatch('s2', code);
    assert.equal(badStart.ok, false);

    // Host cannot start until all players are ready
    const notReadyStart = ludoManager.startMatch('s1', code);
    assert.equal(notReadyStart.ok, false);

    // All 4 toggle ready -> start succeeds
    assert.equal(ludoManager.toggleReady('s1', code).ok, true);
    assert.equal(ludoManager.toggleReady('s2', code).ok, true);
    assert.equal(ludoManager.toggleReady('s3', code).ok, true);
    assert.equal(ludoManager.toggleReady('s4', code).ok, true);

    const started = ludoManager.startMatch('s1', code, 12345);
    assert.equal(started.ok, true);
    if (!started.ok) throw new Error('expected ok');
    assert.equal(started.data.state.players.length, 4);
    assert.deepEqual(
      started.data.state.players.map((p) => p.color),
      ['red', 'green', 'yellow', 'blue'],
      'Active seats must be ordered clockwise',
    );

    ludoManager.dispose();
  }

  // =========================================================================
  // 2. Authoritative Server Move Validation (out-of-turn, illegal, dice-only-from-server)
  // =========================================================================
  {
    const manager = new LudoRoomManager({ turnTimeoutMs: 60_000, reconnectWindowMs: 60_000 });
    const c = manager.createRoom('host', 'সাকিব');
    assert.equal(c.ok, true);
    if (!c.ok) throw new Error('expected ok');
    const code = c.data.room.code;

    const j = manager.joinRoom('guest', code, 'তামিম');
    assert.equal(j.ok, true);

    manager.toggleReady('host', code);
    manager.toggleReady('guest', code);

    const started = manager.startMatch('host', code, 4242);
    assert.equal(started.ok, true);
    if (!started.ok) throw new Error('expected ok');

    // Seat 0 is host (red), Seat 1 is guest (yellow)
    // Out-of-turn roll rejected
    const outOfTurnRoll = manager.rollDiceForSocket('guest', code);
    assert.equal(outOfTurnRoll.ok, false, 'Out-of-turn player must not be allowed to roll');

    // Moving before rolling rejected
    const earlyMove = manager.moveTokenForSocket('host', code, 0);
    assert.equal(earlyMove.ok, false, 'Cannot move before rolling dice');

    // Roll a 6 authoritatively (server owns the roll)
    const rollSix = manager.rollDiceForSocket('host', code, 6);
    assert.equal(rollSix.ok, true);
    if (!rollSix.ok) throw new Error('expected ok');
    assert.equal(rollSix.data.roll.value, 6);
    assert.equal(rollSix.data.state.turnPhase, 'awaiting_move');

    // Rolling again while awaiting_move must be rejected
    const doubleRoll = manager.rollDiceForSocket('host', code);
    assert.equal(doubleRoll.ok, false, 'Cannot roll twice before moving');

    // Out-of-turn move rejected
    const outOfTurnMove = manager.moveTokenForSocket('guest', code, 0);
    assert.equal(outOfTurnMove.ok, false, 'Out-of-turn player must not be allowed to move');

    // Invalid token IDs rejected
    assert.equal(manager.moveTokenForSocket('host', code, -1).ok, false);
    assert.equal(manager.moveTokenForSocket('host', code, 4).ok, false);
    assert.equal(manager.moveTokenForSocket('host', code, 1.5).ok, false);

    // Valid move token 0 out of base (extra turn on 6!)
    const moved0 = manager.moveTokenForSocket('host', code, 0);
    assert.equal(moved0.ok, true);
    if (!moved0.ok) throw new Error('expected ok');
    assert.equal(moved0.data.state.players[0].tokens[0].progress, 0);
    assert.equal(moved0.data.state.turnIndex, 0, 'Rolling 6 grants extra turn');

    // Roll a 3: token 0 (at 0) is legal, token 1 (in base -1) is ILLEGAL
    const rollThree = manager.rollDiceForSocket('host', code, 3);
    assert.equal(rollThree.ok, true);
    const illegalBaseMove = manager.moveTokenForSocket('host', code, 1);
    assert.equal(
      illegalBaseMove.ok,
      false,
      'Moving a base token on a non-6 roll must be rejected by server',
    );

    // Legal move on token 0 succeeds and passes turn to guest
    const movedAgain = manager.moveTokenForSocket('host', code, 0);
    assert.equal(movedAgain.ok, true);
    if (!movedAgain.ok) throw new Error('expected ok');
    assert.equal(movedAgain.data.state.players[0].tokens[0].progress, 3);
    assert.equal(movedAgain.data.state.turnIndex, 1);

    // Quick chat allowlist: valid preset passes, free text rejected
    const goodChat = manager.validateQuickChat('host', code, 'good_move');
    assert.equal(goodChat.ok, true);
    const freeTextChat = manager.validateQuickChat('host', code, 'Hello arbitrary text!');
    assert.equal(freeTextChat.ok, false, 'Free text chat must be rejected');

    manager.dispose();
  }

  // =========================================================================
  // 3. Reconnect restores exact state & AI takeover after reconnect expiry
  // =========================================================================
  {
    const syncEvents: LudoStateSyncPayload[] = [];
    const manager = new LudoRoomManager({
      turnTimeoutMs: 60_000,
      reconnectWindowMs: 120,
      aiActionDelayMs: 30,
      callbacks: {
        onStateSync: (_code, payload) => syncEvents.push(payload),
      },
    });

    const c = manager.createRoom('p1-sock', 'নাদিয়া');
    if (!c.ok) throw new Error('expected ok');
    const code = c.data.room.code;
    const j = manager.joinRoom('p2-sock', code, 'ফারহান');
    if (!j.ok) throw new Error('expected ok');
    const p2Token = j.data.credentials.reconnectToken;
    const p1Token = c.data.reconnectToken;

    manager.toggleReady('p1-sock', code);
    manager.toggleReady('p2-sock', code);
    const started = manager.startMatch('p1-sock', code, 999);
    assert.equal(started.ok, true);

    // Player 2 disconnects and reconnects BEFORE expiry -> restores exact seat
    const disc = manager.handleSocketDisconnect('p2-sock');
    assert.ok(disc !== null);
    assert.equal(disc.room.players[1].connected, false);

    // Wrong token rejected
    assert.equal(manager.reconnectPlayer('p2-new', code, 'wrong-token-0000000000').ok, false);

    const recon = manager.reconnectPlayer('p2-new', code, p2Token);
    assert.equal(recon.ok, true);
    if (!recon.ok) throw new Error('expected ok');
    assert.equal(recon.data.credentials.room.players[1].connected, true);
    assert.equal(recon.data.credentials.room.players[1].aiTakeover, false);
    assert.equal(recon.data.credentials.selfPlayerId, j.data.credentials.selfPlayerId);

    // Now Player 1 disconnects and DOES NOT return within reconnectWindowMs (120ms) -> AI takes over!
    manager.handleSocketDisconnect('p1-sock');
    await sleep(220);

    const snap = manager.getRoomSnapshot(code);
    assert.ok(snap !== null);
    assert.equal(snap.room.players[0].isAi, true, 'AI must take over after reconnect window expires');
    assert.equal(snap.room.players[0].aiTakeover, true);
    assert.ok(
      syncEvents.some((ev) => ev.noticeBn?.includes('এআই')),
      'Room must be notified in Bangla when AI takes over',
    );

    // Even after AI takeover, original player can still reclaim seat cleanly if they return
    const reclaim = manager.reconnectPlayer('p1-back', code, p1Token);
    assert.equal(reclaim.ok, true);
    if (!reclaim.ok) throw new Error('expected ok');
    assert.equal(reclaim.data.credentials.room.players[0].isAi, false);

    manager.dispose();
  }

  // =========================================================================
  // 4. Turn Timeout (auto-roll + auto-move on idle human player)
  // =========================================================================
  {
    const autoRolls: LudoRolledEventPayload[] = [];
    const autoMoves: LudoMovedEventPayload[] = [];
    const manager = new LudoRoomManager({
      turnTimeoutMs: 80,
      timeoutAutoMoveDelayMs: 30,
      reconnectWindowMs: 60_000,
      callbacks: {
        onRolled: (_code, payload) => autoRolls.push(payload),
        onMoved: (_code, payload) => autoMoves.push(payload),
      },
    });

    const c = manager.createRoom('idle-1', 'রিফাত');
    if (!c.ok) throw new Error('expected ok');
    const code = c.data.room.code;
    manager.joinRoom('idle-2', code, 'তানিয়া');
    manager.toggleReady('idle-1', code);
    manager.toggleReady('idle-2', code);
    manager.startMatch('idle-1', code, 101);

    // Wait for at least one timeout cycle
    await sleep(220);
    assert.ok(autoRolls.length >= 1, 'Idle player turn must auto-roll on timeout');
    assert.equal(autoRolls[0].auto, true);
    assert.ok(autoRolls[0].noticeBn?.includes('সময় শেষ'));

    // Also test fillWithAi option in a 2-human room -> creates 4 total seats with 2 AI bots
    const c2 = manager.createRoom('ai-host', 'মিনা');
    if (!c2.ok) throw new Error('expected ok');
    const code2 = c2.data.room.code;
    manager.joinRoom('ai-guest', code2, 'রাজু');
    assert.equal(manager.updateSettings('ai-host', code2, { fillWithAi: true, aiDifficulty: 'hard' }).ok, true);
    manager.toggleReady('ai-host', code2);
    manager.toggleReady('ai-guest', code2);
    const s2 = manager.startMatch('ai-host', code2, 555);
    assert.equal(s2.ok, true);
    if (!s2.ok) throw new Error('expected ok');
    assert.equal(s2.data.state.players.length, 4, 'fillWithAi must pad 2 humans to 4 seats');
    assert.equal(s2.data.state.players.filter((p) => p.isAi).length, 2);

    manager.dispose();
  }

  console.log(
    'LUDO_SERVER_TESTS_PASSED (4/4 suites: registry+lobby, authoritative validation, reconnect+AI takeover, turn timeout+fillWithAi)',
  );
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
