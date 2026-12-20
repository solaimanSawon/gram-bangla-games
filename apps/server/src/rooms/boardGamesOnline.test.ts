import assert from 'node:assert/strict';
import type {
  BaghChalActionBroadcast,
  SholoGutiActionBroadcast,
} from '@gram-bangla/shared';
import {
  createInitialState as createBcState,
  getPointIdByCoord as bcPt,
  type BaghChalState,
} from '@gram-bangla/shared/bagh-chal';
import {
  createInitialState as createSgState,
  getPointIdByCoord as sgPt,
  type CellValue as SgCell,
  type SholoGutiState,
} from '@gram-bangla/shared/sholo-guti';
import { BaghChalRoomManager } from './baghChalRoomManager.js';
import { RoomRegistry } from './roomRegistry.js';
import { SholoGutiRoomManager } from './sholoGutiRoomManager.js';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runTests() {
  const registry = new RoomRegistry();

  // =========================================================================
  // 1. Sholo Guti: authoritative validation, step-by-step chain capture, end_turn, resign & rematch swap
  // =========================================================================
  {
    const manager = new SholoGutiRoomManager({
      registry,
      turnTimeoutMs: 60_000,
      reconnectWindowMs: 60_000,
    });

    const c = manager.createRoom('sg-h', 'কামাল');
    assert.equal(c.ok, true);
    if (!c.ok) throw new Error('expected ok');
    const code = c.data.room.code;
    assert.equal(registry.getGameType(code), 'sholo-guti');

    const j = manager.joinRoom('sg-g', code, 'জামাল');
    assert.equal(j.ok, true);

    // 3rd player rejected
    assert.equal(manager.joinRoom('sg-3', code, 'তৃতীয়').ok, false);

    // Host chooses 'bottom', both ready, start with custom chain-capture board
    assert.equal(manager.updateSettings('sg-h', code, { hostSide: 'bottom' }).ok, true);
    manager.toggleReady('sg-h', code);
    manager.toggleReady('sg-g', code);

    // Build custom board where bottom at (2,6) can jump top at (2,5) -> land (2,4), then jump top at (2,3) -> land (2,2), plus extra top piece at (0,0)
    const customSg: SholoGutiState = {
      ...createSgState(101),
      board: new Array<SgCell>(37).fill(null),
    };
    const p26 = sgPt(2, 6)!;
    const p25 = sgPt(2, 5)!;
    const p24 = sgPt(2, 4)!;
    const p23 = sgPt(2, 3)!;
    const p22 = sgPt(2, 2)!;
    const p00 = sgPt(0, 0)!;
    const p08 = sgPt(0, 8)!;
    customSg.board[p26] = 'bottom';
    customSg.board[p08] = 'bottom';
    customSg.board[p25] = 'top';
    customSg.board[p23] = 'top';
    customSg.board[p00] = 'top';

    const started = manager.startMatch('sg-h', code, 101, customSg);
    assert.equal(started.ok, true);
    if (!started.ok) throw new Error('expected ok');

    // Out-of-turn move rejected
    assert.equal(manager.stepMove('sg-g', code, p00, sgPt(1, 1)!).ok, false);

    // Illegal step rejected (jumping over occupied or non-adjacent)
    assert.equal(manager.stepMove('sg-h', code, p26, p24).ok, false);
    assert.equal(manager.stepMove('sg-h', code, p26, p25).ok, false);

    // Calling end_turn when not in chain rejected
    assert.equal(manager.endTurn('sg-h', code).ok, false);

    // Step 1 of chain capture: jump (2,6) -> (2,4) capturing (2,5)
    const jump1 = manager.jumpMove('sg-h', code, p26, p24);
    assert.equal(jump1.ok, true);
    if (!jump1.ok) throw new Error('expected ok');
    assert.ok(jump1.data.state.activeChain !== null, 'Chain must stay open for continuation jump');
    assert.equal(jump1.data.state.turn, 'bottom', 'Turn stays on bottom during active chain');
    assert.equal(jump1.data.state.board[p25], null, 'Jumped enemy piece removed immediately');

    // Trying to step or jump with another piece mid-chain must be rejected
    assert.equal(manager.stepMove('sg-h', code, p08, sgPt(1, 7)!).ok, false);
    assert.equal(manager.jumpMove('sg-h', code, p08, sgPt(2, 6)!).ok, false);

    // Step 2 of chain capture: jump (2,4) -> (2,2) capturing (2,3) -> auto-finalizes turn
    const jump2 = manager.jumpMove('sg-h', code, p24, p22);
    assert.equal(jump2.ok, true);
    if (!jump2.ok) throw new Error('expected ok');
    assert.equal(jump2.data.state.activeChain, null);
    assert.equal(jump2.data.state.turn, 'top');
    assert.equal(jump2.data.state.capturedBy.bottom, 2);

    // Quick chat preset vs arbitrary free text
    assert.equal(manager.validateQuickChat('sg-h', code, 'good_move').ok, true);
    assert.equal(manager.validateQuickChat('sg-h', code, 'free text!').ok, false);

    // Resign ends match
    const resigned = manager.resign('sg-g', code);
    assert.equal(resigned.ok, true);
    if (!resigned.ok) throw new Error('expected ok');
    assert.equal(resigned.data.state.status, 'won');
    assert.equal(resigned.data.state.winner, 'bottom');
    assert.equal(resigned.data.state.winReason, 'resignation');

    // Rematch requires both players and SWAPS sides (bottom <-> top)
    const rm1 = manager.requestRematch('sg-h', code);
    assert.equal(rm1.ok, true);
    if (!rm1.ok) throw new Error('expected ok');
    assert.equal(rm1.data.started, false);

    const rm2 = manager.requestRematch('sg-g', code);
    assert.equal(rm2.ok, true);
    if (!rm2.ok) throw new Error('expected ok');
    assert.equal(rm2.data.started, true);
    const hostAfter = rm2.data.room.players.find((p) => p.isHost)!;
    const guestAfter = rm2.data.room.players.find((p) => !p.isHost)!;
    assert.equal(hostAfter.side, 'top', 'Host side must swap bottom -> top on rematch');
    assert.equal(guestAfter.side, 'bottom', 'Guest side must swap top -> bottom on rematch');

    manager.dispose();
  }

  // =========================================================================
  // 2. Sholo Guti: Reconnect + 1st timeout warning -> 2nd consecutive timeout AI move + AI takeover
  // =========================================================================
  {
    const warnings: string[] = [];
    const autoMoves: SholoGutiActionBroadcast[] = [];
    const manager = new SholoGutiRoomManager({
      registry,
      turnTimeoutMs: 70,
      reconnectWindowMs: 120,
      aiActionDelayMs: 30,
      callbacks: {
        onTimeoutWarning: (_code, payload) => warnings.push(payload.noticeBn),
        onMoved: (_code, payload) => autoMoves.push(payload),
      },
    });

    const c = manager.createRoom('t1', 'রাফি');
    if (!c.ok) throw new Error('expected ok');
    const code = c.data.room.code;
    const j = manager.joinRoom('t2', code, 'সুমাইয়া');
    if (!j.ok) throw new Error('expected ok');
    const t2Token = j.data.credentials.reconnectToken;

    manager.toggleReady('t1', code);
    manager.toggleReady('t2', code);
    manager.startMatch('t1', code, 202);

    // Wait for 1st timeout -> warning only (no move yet!)
    await sleep(95);
    assert.equal(warnings.length, 1, 'First timeout must emit a Bangla warning');
    assert.equal(autoMoves.length, 0, 'First timeout must NOT auto-move yet');

    // Wait for 2nd consecutive timeout -> AI makes a legal move!
    await sleep(95);
    assert.ok(autoMoves.length >= 1, 'Second consecutive timeout must trigger AI legal move');
    assert.equal(autoMoves[0].actionKind, 'ai_move');
    assert.equal(autoMoves[0].auto, true);

    // Disconnect t2 and reconnect immediately -> restores exact state
    manager.handleSocketDisconnect('t2');
    const recon = manager.reconnectPlayer('t2-new', code, t2Token);
    assert.equal(recon.ok, true);
    if (!recon.ok) throw new Error('expected ok');
    assert.equal(recon.data.credentials.state?.moveCount, autoMoves[0].state.moveCount);

    // Disconnect t1 and wait past reconnectWindowMs -> AI takes over seat
    manager.handleSocketDisconnect('t1');
    await sleep(170);
    const snap = manager.getRoomSnapshot(code);
    assert.equal(snap?.room.players[0].isAi, true);
    assert.equal(snap?.room.players[0].aiTakeover, true);

    manager.dispose();
  }

  // =========================================================================
  // 3. Bagh-Chal: side choice, placement/movement validation, capture, reconnect, timeout & rematch swap
  // =========================================================================
  {
    const warnings: string[] = [];
    const autoMoves: BaghChalActionBroadcast[] = [];
    const manager = new BaghChalRoomManager({
      registry,
      turnTimeoutMs: 60_000,
      reconnectWindowMs: 60_000,
      callbacks: {
        onTimeoutWarning: (_code, p) => warnings.push(p.noticeBn),
        onMoved: (_code, p) => autoMoves.push(p),
      },
    });

    const c = manager.createRoom('bc-h', 'নাবিল');
    if (!c.ok) throw new Error('expected ok');
    const code = c.data.room.code;
    assert.equal(registry.getGameType(code), 'bagh-chal');

    const j = manager.joinRoom('bc-g', code, 'তাসনিম');
    if (!j.ok) throw new Error('expected ok');
    const guestToken = j.data.credentials.reconnectToken;

    // Host picks tiger -> guest gets goat (moves first!)
    assert.equal(manager.updateSettings('bc-h', code, { hostSide: 'tiger' }).ok, true);
    manager.toggleReady('bc-h', code);
    manager.toggleReady('bc-g', code);

    const started = manager.startMatch('bc-h', code, 303);
    assert.equal(started.ok, true);
    if (!started.ok) throw new Error('expected ok');
    assert.equal(started.data.room.players[0].side, 'tiger');
    assert.equal(started.data.room.players[1].side, 'goat');

    // Out-of-turn: tiger cannot move on turn 1
    assert.equal(
      manager.makeMove('bc-h', code, { kind: 'step', side: 'tiger', from: bcPt(0, 0)!, to: bcPt(1, 0)! }).ok,
      false,
    );

    // Illegal placement on occupied tiger corner (0,0) rejected
    assert.equal(
      manager.makeMove('bc-g', code, { kind: 'place', side: 'goat', to: bcPt(0, 0)! }).ok,
      false,
    );

    // Illegal goat step during placement phase rejected
    assert.equal(
      manager.makeMove('bc-g', code, { kind: 'step', side: 'goat', from: bcPt(1, 0)!, to: bcPt(2, 0)! }).ok,
      false,
    );

    // Valid goat placement at (1,0) — right next to corner tiger at (0,0) so tiger can jump (0,0)->(2,0)!
    const place1 = manager.makeMove('bc-g', code, { kind: 'place', side: 'goat', to: bcPt(1, 0)! });
    assert.equal(place1.ok, true);
    if (!place1.ok) throw new Error('expected ok');
    assert.equal(place1.data.state.goatsPlaced, 1);
    assert.equal(place1.data.state.turn, 'tiger');

    // Illegal tiger capture over empty square rejected
    assert.equal(
      manager.makeMove('bc-h', code, {
        kind: 'capture',
        side: 'tiger',
        from: bcPt(0, 0)!,
        over: bcPt(0, 1)!,
        to: bcPt(0, 2)!,
      }).ok,
      false,
    );

    // Valid tiger capture (0,0) over (1,0) to (2,0)
    const cap1 = manager.makeMove('bc-h', code, {
      kind: 'capture',
      side: 'tiger',
      from: bcPt(0, 0)!,
      over: bcPt(1, 0)!,
      to: bcPt(2, 0)!,
    });
    assert.equal(cap1.ok, true);
    if (!cap1.ok) throw new Error('expected ok');
    assert.equal(cap1.data.state.goatsCaptured, 1);
    assert.equal(cap1.data.state.board[bcPt(1, 0)!], null);
    assert.equal(cap1.data.state.board[bcPt(2, 0)!], 'tiger');

    // Reconnect restores exact state
    manager.handleSocketDisconnect('bc-g');
    const recon = manager.reconnectPlayer('bc-g-2', code, guestToken);
    assert.equal(recon.ok, true);
    if (!recon.ok) throw new Error('expected ok');
    assert.equal(recon.data.credentials.state?.goatsCaptured, 1);

    // Resign + Rematch swaps sides (tiger <-> goat)
    assert.equal(manager.resign('bc-g-2', code).ok, true);
    assert.equal(manager.requestRematch('bc-h', code).ok, true);
    const rm = manager.requestRematch('bc-g-2', code);
    assert.equal(rm.ok, true);
    if (!rm.ok) throw new Error('expected ok');
    assert.equal(rm.data.started, true);
    assert.equal(rm.data.room.players[0].side, 'goat', 'Host must swap tiger -> goat on rematch');
    assert.equal(rm.data.room.players[1].side, 'tiger', 'Guest must swap goat -> tiger on rematch');

    manager.dispose();
  }

  // =========================================================================
  // 4. Bagh-Chal: movement phase validation + 1st timeout warning -> 2nd timeout AI move
  // =========================================================================
  {
    const warnings: string[] = [];
    const autoMoves: BaghChalActionBroadcast[] = [];
    const manager = new BaghChalRoomManager({
      registry,
      turnTimeoutMs: 70,
      reconnectWindowMs: 60_000,
      callbacks: {
        onTimeoutWarning: (_code, p) => warnings.push(p.noticeBn),
        onMoved: (_code, p) => autoMoves.push(p),
      },
    });

    const c = manager.createRoom('bm-1', 'সাদিয়া');
    if (!c.ok) throw new Error('expected ok');
    const code = c.data.room.code;
    manager.joinRoom('bm-2', code, 'আরিফ');
    manager.toggleReady('bm-1', code);
    manager.toggleReady('bm-2', code);

    // Custom movement-phase state (goatsPlaced = 20)
    const movState: BaghChalState = {
      ...createBcState(404),
      phase: 'movement',
      goatsPlaced: 20,
    };
    movState.board[bcPt(2, 2)!] = 'goat';
    manager.startMatch('bm-1', code, 404, movState);

    // Placement must be rejected during movement phase
    assert.equal(
      manager.makeMove('bm-1', code, { kind: 'place', side: 'goat', to: bcPt(2, 1)! }).ok,
      false,
    );

    // Wait for 1st timeout (warn) + 2nd timeout (AI moves)
    await sleep(95);
    assert.equal(warnings.length, 1);
    assert.equal(autoMoves.length, 0);

    await sleep(95);
    assert.ok(autoMoves.length >= 1, 'Second consecutive timeout in Bagh-Chal must trigger AI move');
    assert.equal(autoMoves[0].actionKind, 'ai_move');

    manager.dispose();
  }

  console.log(
    'BOARD_GAMES_SERVER_TESTS_PASSED (4/4 suites: Sholo Guti chain+validation+rematch, SG timeout+reconnect, Bagh-Chal placement/capture+rematch, BC movement+timeout)',
  );
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
