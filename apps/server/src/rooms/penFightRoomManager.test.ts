import assert from 'node:assert/strict';
import type {
  PenFightShotResultPayload,
  PenFightTurnTimeoutPayload,
} from '@gram-bangla/shared';
import {
  computeMatchStateHash,
  createMatchState,
  simulateShotToSettle,
  type ShotInput,
} from '@gram-bangla/shared/pen-fight';
import { PenFightRoomManager } from './penFightRoomManager.js';
import { RoomRegistry } from './roomRegistry.js';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runTests() {
  const registry = new RoomRegistry();

  // =========================================================================
  // 1. Settings change resets ready state + server rejects out-of-turn & out-of-range shots
  // =========================================================================
  {
    const manager = new PenFightRoomManager({
      registry,
      shotTimeoutMs: 45_000,
      reconnectWindowMs: 60_000,
    });

    const created = manager.createRoom('h1', 'রাহাত');
    assert.equal(created.ok, true);
    if (!created.ok) throw new Error('expected ok');
    const code = created.data.room.code;

    const joined = manager.joinRoom('g1', code, 'নাফিস');
    assert.equal(joined.ok, true);
    if (!joined.ok) throw new Error('expected ok');

    // Both toggle ready -> then host changes settings -> BOTH ready flags must reset!
    assert.equal(manager.toggleReady('h1', code).ok, true);
    assert.equal(manager.toggleReady('g1', code).ok, true);

    const upd = manager.updateSettings('h1', code, { arena: 'quick', eraserEnabled: false, winScore: 2 });
    assert.equal(upd.ok, true);
    if (!upd.ok) throw new Error('expected ok');
    assert.equal(upd.data.readyReset, true);
    assert.equal(upd.data.room.players[0].ready, false, 'Settings change must reset host ready');
    assert.equal(upd.data.room.players[1].ready, false, 'Settings change must reset guest ready');

    // Start must fail until both ready again
    assert.equal(manager.startMatch('h1', code).ok, false);

    manager.toggleReady('h1', code);
    manager.toggleReady('g1', code);

    const seed = 777123;
    const started = manager.startMatch('h1', code, seed, 0);
    assert.equal(started.ok, true);
    if (!started.ok) throw new Error('expected ok');

    // Out-of-turn shot rejected (guest cannot shoot on turn 0)
    const outOfTurn = manager.submitShot('g1', code, {
      grabLocalOffset: 0,
      angle: Math.PI,
      power: 0.8,
    });
    assert.equal(outOfTurn.ok, false, 'Out-of-turn shot must be rejected');

    // Out-of-range shots rejected
    assert.equal(
      manager.submitShot('h1', code, { grabLocalOffset: 0, angle: 0, power: 1.5 }).ok,
      false,
      'Power > 1 must be rejected',
    );
    assert.equal(
      manager.submitShot('h1', code, { grabLocalOffset: 0, angle: 0, power: 0.001 }).ok,
      false,
      'Tiny power below min must be rejected',
    );
    assert.equal(
      manager.submitShot('h1', code, { grabLocalOffset: 120, angle: 0, power: 0.5 }).ok,
      false,
      'grabLocalOffset outside [-70, 70] must be rejected',
    );
    assert.equal(
      manager.submitShot('h1', code, { grabLocalOffset: 0, angle: Number.NaN, power: 0.5 }).ok,
      false,
      'NaN angle must be rejected',
    );

    // Same seed + shots produce IDENTICAL hash on server and independent client core!
    const clientState = createMatchState(
      {
        seed,
        mode: 'pvp',
        arena: 'quick',
        difficulty: 'medium',
        penStyle: 'balanced',
        eraserEnabled: false,
        winScore: 2,
        firstTurn: 0,
      },
      false,
    );
    assert.equal(
      computeMatchStateHash(clientState),
      started.data.matchStart.stateHash,
      'Initial match hash must match identically between server and client',
    );

    const shot1: ShotInput = { turn: 0, grabLocalOffset: -12, angle: 0.35, power: 0.38 };
    const serverRes1 = manager.submitShot('h1', code, shot1);
    assert.equal(serverRes1.ok, true);
    if (!serverRes1.ok) throw new Error('expected ok');
    const clientSim1 = simulateShotToSettle(clientState, shot1);
    assert.equal(
      serverRes1.data.stateHash,
      clientSim1.hash,
      'Post-shot server and client hashes must match bit-for-bit',
    );
    assert.equal(serverRes1.data.finalState.round, 1, 'Gentle shot stays in Round 1');

    // Quick chat allowlist: valid preset passes, arbitrary free text rejected
    assert.equal(manager.validateQuickChat('h1', code, 'great_shot').ok, true);
    assert.equal(manager.validateQuickChat('h1', code, 'custom message').ok, false);

    // Knockout shot by active turn (turn 1 shoots right off edge -> P1 scores & round increments)
    const koShot: ShotInput = { turn: 1, grabLocalOffset: 0, angle: 0, power: 1.0 };
    const koRes = manager.submitShot('g1', code, koShot);
    assert.equal(koRes.ok, true);
    if (!koRes.ok) throw new Error('expected ok');
    const clientKo = simulateShotToSettle(clientState, koShot);
    assert.equal(koRes.data.stateHash, clientKo.hash);
    assert.equal(koRes.data.finalState.scores[0], 1, 'Knockout must score point for Player 1');
    assert.equal(koRes.data.finalState.round, 2, 'Round must increment after knockout');

    // Resign & Rematch swaps firstTurn (0 -> 1)
    const resigned = manager.resign('g1', code);
    assert.equal(resigned.ok, true);
    if (!resigned.ok) throw new Error('expected ok');
    assert.equal(resigned.data.room.status, 'finished');
    assert.equal(resigned.data.room.winnerIndex, 0);

    const rm1 = manager.requestRematch('h1', code);
    assert.equal(rm1.ok, true);
    if (!rm1.ok) throw new Error('expected ok');
    assert.equal(rm1.data.started, false);

    const rm2 = manager.requestRematch('g1', code);
    assert.equal(rm2.ok, true);
    if (!rm2.ok) throw new Error('expected ok');
    assert.equal(rm2.data.started, true);
    assert.equal(
      rm2.data.matchStart?.firstPlayerNumber,
      2,
      'Rematch must swap who shoots first (1 -> 2)',
    );

    manager.dispose();
  }

  // =========================================================================
  // 2. Shot timer warning + timeout passes turn (NO auto shot)
  // =========================================================================
  {
    const warnings: string[] = [];
    const timeouts: PenFightTurnTimeoutPayload[] = [];
    const manager = new PenFightRoomManager({
      registry,
      shotTimeoutMs: 120,
      shotWarningRemainingMs: 50,
      reconnectWindowMs: 60_000,
      callbacks: {
        onTimerWarning: (_code, p) => warnings.push(p.noticeBn),
        onTurnTimeout: (_code, p) => timeouts.push(p),
      },
    });

    const c = manager.createRoom('tm-h', 'সাকিব');
    if (!c.ok) throw new Error('expected ok');
    const code = c.data.room.code;
    manager.joinRoom('tm-g', code, 'তামিম');
    manager.toggleReady('tm-h', code);
    manager.toggleReady('tm-g', code);
    manager.startMatch('tm-h', code, 555, 0);

    await sleep(160);
    assert.ok(warnings.length >= 1, 'Shot timer must emit warning before timeout');
    assert.ok(timeouts.length >= 1, 'Shot timeout must pass turn');
    assert.equal(timeouts[0].state.turn, 1, 'Turn must pass from 0 -> 1 on timeout');
    assert.equal(
      timeouts[0].state.shotHistory.length,
      0,
      'Timeout must NOT auto-shoot; only pass turn with penalty note',
    );
    assert.ok(timeouts[0].noticeBn.includes('পেনাল্টি'));

    manager.dispose();
  }

  // =========================================================================
  // 3. Reconnect restores exact state; expiry offers Forfeit Win OR AI Takeover
  // =========================================================================
  {
    const expiredNotices: string[] = [];
    const aiShots: PenFightShotResultPayload[] = [];
    const manager = new PenFightRoomManager({
      registry,
      shotTimeoutMs: 60_000,
      reconnectWindowMs: 110,
      aiActionDelayMs: 35,
      callbacks: {
        onDisconnectExpired: (_code, p) => expiredNotices.push(p.noticeBn),
        onShotResult: (_code, p) => aiShots.push(p),
      },
    });

    const c = manager.createRoom('rc-h', 'মাহি');
    if (!c.ok) throw new Error('expected ok');
    const code = c.data.room.code;
    const j = manager.joinRoom('rc-g', code, 'তানিয়া');
    if (!j.ok) throw new Error('expected ok');
    const guestToken = j.data.credentials.reconnectToken;

    manager.toggleReady('rc-h', code);
    manager.toggleReady('rc-g', code);
    manager.startMatch('rc-h', code, 888, 0);

    // Take 1 shot so state is non-initial
    const s1 = manager.submitShot('rc-h', code, { grabLocalOffset: 0, angle: 0.05, power: 0.5 });
    assert.equal(s1.ok, true);
    if (!s1.ok) throw new Error('expected ok');
    const hashAfterShot = s1.data.stateHash;

    // Guest disconnects and reconnects BEFORE expiry -> exact state & hash restored!
    manager.leaveOrDisconnect('rc-g', code, false);
    const recon = manager.reconnectPlayer('rc-g-2', code, guestToken);
    assert.equal(recon.ok, true);
    if (!recon.ok) throw new Error('expected ok');
    assert.equal(recon.data.credentials.stateHash, hashAfterShot);
    assert.equal(recon.data.credentials.room.players[1].connected, true);

    // Guest disconnects again and DOES NOT return -> expiry offers forfeit or AI choice!
    manager.leaveOrDisconnect('rc-g-2', code, false);
    await sleep(160);
    assert.equal(expiredNotices.length, 1);
    const snap = manager.getRoomSnapshot(code);
    assert.equal(snap?.room.disconnectChoicePending, true);

    // Host chooses AI takeover -> AI takes turn 1 shot automatically!
    const aiChoice = manager.resolveDisconnectChoice('rc-h', code, 'ai_takeover');
    assert.equal(aiChoice.ok, true);
    await sleep(100);
    assert.ok(aiShots.length >= 1, 'AI takeover must automatically take disconnected player shot');
    assert.equal(aiShots[0].autoAi, true);

    manager.dispose();
  }

  console.log(
    'PEN_FIGHT_SERVER_TESTS_PASSED (3/3 suites: validation+hash+readyReset+rematch, 45s timeout pass-turn, reconnect+AI takeover)',
  );
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
